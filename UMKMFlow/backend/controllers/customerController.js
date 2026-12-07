
"use strict";

const db = require("../config/database");

// ==================================================
// KONSTANTA DAN HELPER
// ==================================================

const MAX_BIGINT = 18446744073709551615n;

function createHttpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function isValidId(value) {
    if (value === undefined || value === null) {
        return false;
    }

    const id = String(value).trim();

    if (!/^[1-9]\d*$/.test(id)) {
        return false;
    }

    try {
        return BigInt(id) <= MAX_BIGINT;
    } catch {
        return false;
    }
}

function getStoreId(req) {
    const storeId = req.session?.user?.storeId;

    if (!isValidId(storeId)) {
        throw createHttpError(
            401,
            "Sesi pengguna tidak valid."
        );
    }

    return String(storeId);
}

function validateCustomer(body = {}) {
    const fields = ["name", "phone", "email", "address"];

    for (const field of fields) {
        if (
            body[field] !== undefined &&
            body[field] !== null &&
            typeof body[field] !== "string"
        ) {
            return {
                valid: false,
                message: `Format ${field} tidak valid.`
            };
        }
    }

    const name = String(body.name ?? "").trim();
    const phone = String(body.phone ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const address = String(body.address ?? "").trim();

    if (!name) {
        return {
            valid: false,
            message: "Nama pelanggan wajib diisi."
        };
    }

    if (name.length > 150) {
        return {
            valid: false,
            message: "Nama pelanggan maksimal 150 karakter."
        };
    }

    if (phone.length > 30) {
        return {
            valid: false,
            message: "Nomor telepon maksimal 30 karakter."
        };
    }

    if (phone && !/^[0-9+()\-\s]+$/.test(phone)) {
        return {
            valid: false,
            message: "Format nomor telepon tidak valid."
        };
    }

    if (email.length > 150) {
        return {
            valid: false,
            message: "Email maksimal 150 karakter."
        };
    }

    if (
        email &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        return {
            valid: false,
            message: "Format email tidak valid."
        };
    }

    if (address.length > 500) {
        return {
            valid: false,
            message: "Alamat maksimal 500 karakter."
        };
    }

    return {
        valid: true,
        data: {
            name,
            phone: phone || null,
            email: email || null,
            address: address || null
        }
    };
}

function validateCustomerId(value) {
    return isValidId(value) ? String(value).trim() : null;
}

async function rollbackSafely(connection, transactionStarted) {
    if (!connection || !transactionStarted) {
        return;
    }

    try {
        await connection.rollback();
    } catch (error) {
        console.error("Rollback Customer Error:", error.message);
    }
}

function handleControllerError(error, res, next) {
    if (error.status) {
        return res.status(error.status).json({
            success: false,
            message: error.message
        });
    }

    if (error.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(409).json({
            success: false,
            message: "Pelanggan masih digunakan oleh data transaksi."
        });
    }

    return next(error);
}

// ==================================================
// GET CUSTOMERS
// ==================================================

async function getCustomers(req, res, next) {
    try {
        const storeId = getStoreId(req);
        const search = String(req.query.search ?? "").trim();

        if (search.length > 100) {
            throw createHttpError(
                400,
                "Kata pencarian maksimal 100 karakter."
            );
        }

        const keyword = `%${search}%`;

        const [customers] = await db.execute(
            `SELECT
                id,
                name,
                phone,
                email,
                address,
                created_at,
                updated_at
             FROM customers
             WHERE store_id = ?
               AND (
                    name LIKE ?
                    OR phone LIKE ?
                    OR email LIKE ?
                    OR address LIKE ?
               )
             ORDER BY created_at DESC, id DESC`,
            [
                storeId,
                keyword,
                keyword,
                keyword,
                keyword
            ]
        );

        return res.status(200).json({
            success: true,
            message: "Data pelanggan berhasil diambil.",
            total: customers.length,
            data: customers
        });
    } catch (error) {
        return handleControllerError(error, res, next);
    }
}

// ==================================================
// CREATE CUSTOMER
// ==================================================

async function createCustomer(req, res, next) {
    try {
        const storeId = getStoreId(req);
        const validation = validateCustomer(req.body);

        if (!validation.valid) {
            throw createHttpError(
                400,
                validation.message
            );
        }

        const {
            name,
            phone,
            email,
            address
        } = validation.data;

        const [result] = await db.execute(
            `INSERT INTO customers (
                store_id,
                name,
                phone,
                email,
                address
            ) VALUES (?, ?, ?, ?, ?)`,
            [
                storeId,
                name,
                phone,
                email,
                address
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Pelanggan berhasil ditambahkan.",
            data: {
                id: String(result.insertId),
                name,
                phone,
                email,
                address
            }
        });
    } catch (error) {
        return handleControllerError(error, res, next);
    }
}

// ==================================================
// UPDATE CUSTOMER
// ==================================================

async function updateCustomer(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = getStoreId(req);
        const customerId = validateCustomerId(req.params.id);

        if (!customerId) {
            throw createHttpError(
                400,
                "ID pelanggan tidak valid."
            );
        }

        const validation = validateCustomer(req.body);

        if (!validation.valid) {
            throw createHttpError(
                400,
                validation.message
            );
        }

        const {
            name,
            phone,
            email,
            address
        } = validation.data;

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const [customers] = await connection.execute(
            `SELECT id
             FROM customers
             WHERE id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [customerId, storeId]
        );

        if (customers.length === 0) {
            throw createHttpError(
                404,
                "Pelanggan tidak ditemukan."
            );
        }

        await connection.execute(
            `UPDATE customers
             SET
                name = ?,
                phone = ?,
                email = ?,
                address = ?
             WHERE id = ?
               AND store_id = ?`,
            [
                name,
                phone,
                email,
                address,
                customerId,
                storeId
            ]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Data pelanggan berhasil diperbarui."
        });
    } catch (error) {
        await rollbackSafely(connection, transactionStarted);
        return handleControllerError(error, res, next);
    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==================================================
// DELETE CUSTOMER
// ==================================================

async function deleteCustomer(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = getStoreId(req);
        const customerId = validateCustomerId(req.params.id);

        if (!customerId) {
            throw createHttpError(
                400,
                "ID pelanggan tidak valid."
            );
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const [customers] = await connection.execute(
            `SELECT id
             FROM customers
             WHERE id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [customerId, storeId]
        );

        if (customers.length === 0) {
            throw createHttpError(
                404,
                "Pelanggan tidak ditemukan."
            );
        }

        const [sales] = await connection.execute(
            `SELECT id
             FROM sales
             WHERE customer_id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [customerId, storeId]
        );

        if (sales.length > 0) {
            throw createHttpError(
                409,
                "Pelanggan memiliki riwayat transaksi dan tidak dapat dihapus."
            );
        }

        await connection.execute(
            `DELETE FROM customers
             WHERE id = ?
               AND store_id = ?`,
            [customerId, storeId]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Pelanggan berhasil dihapus."
        });
    } catch (error) {
        await rollbackSafely(connection, transactionStarted);
        return handleControllerError(error, res, next);
    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==================================================
// EXPORT
// ==================================================

module.exports = {
    getCustomers,
    createCustomer,
    updateCustomer,
    deleteCustomer
};
