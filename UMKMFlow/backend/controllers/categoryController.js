
"use strict";

const db = require("../config/database");

// ==================================================
// KONSTANTA DAN HELPER
// ==================================================

const MAX_BIGINT = 18446744073709551615n;

function isValidId(value) {
    const id = String(value ?? "").trim();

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
    return req.session?.user?.storeId;
}

function isDuplicateError(error) {
    return error?.code === "ER_DUP_ENTRY";
}

function handleDatabaseError(error, res, next) {
    if (isDuplicateError(error)) {
        return res.status(409).json({
            success: false,
            message: "Nama kategori sudah digunakan."
        });
    }

    return next(error);
}

async function rollbackSafely(connection, transactionStarted) {
    if (!connection || !transactionStarted) {
        return;
    }

    try {
        await connection.rollback();
    } catch (error) {
        console.error("Gagal melakukan rollback:", error.message);
    }
}

function validateCategory(body = {}) {
    const name = String(body.name ?? "").trim();

    const descriptionValue =
        body.description === undefined ||
        body.description === null
            ? ""
            : String(body.description).trim();

    const description = descriptionValue || null;

    if (!name) {
        return {
            error: "Nama kategori wajib diisi."
        };
    }

    if (name.length > 100) {
        return {
            error: "Nama kategori maksimal 100 karakter."
        };
    }

    if (description && description.length > 5000) {
        return {
            error: "Deskripsi kategori maksimal 5000 karakter."
        };
    }

    return {
        data: {
            name,
            description
        }
    };
}

function validateStoreId(res, storeId) {
    if (!isValidId(storeId)) {
        res.status(401).json({
            success: false,
            message: "Informasi toko tidak valid."
        });

        return false;
    }

    return true;
}

// ==================================================
// GET ALL CATEGORIES
// ==================================================

async function getCategories(req, res, next) {
    try {
        const storeId = getStoreId(req);

        if (!validateStoreId(res, storeId)) {
            return;
        }

        const [categories] = await db.execute(
            `SELECT
                c.id,
                c.name,
                c.description,
                c.created_at,
                COUNT(p.id) AS total_products
             FROM categories c
             LEFT JOIN products p
                ON p.category_id = c.id
                AND p.store_id = c.store_id
                AND p.is_active = 1
             WHERE c.store_id = ?
             GROUP BY
                c.id,
                c.name,
                c.description,
                c.created_at
             ORDER BY c.name ASC`,
            [storeId]
        );

        return res.status(200).json({
            success: true,
            total: categories.length,
            data: categories
        });
    } catch (error) {
        return next(error);
    }
}

// ==================================================
// CREATE CATEGORY
// ==================================================

async function createCategory(req, res, next) {
    try {
        const storeId = getStoreId(req);

        if (!validateStoreId(res, storeId)) {
            return;
        }

        const validation = validateCategory(req.body);

        if (validation.error) {
            return res.status(400).json({
                success: false,
                message: validation.error
            });
        }

        const { name, description } = validation.data;

        const [result] = await db.execute(
            `INSERT INTO categories (
                store_id,
                name,
                description
             ) VALUES (?, ?, ?)`,
            [storeId, name, description]
        );

        return res.status(201).json({
            success: true,
            message: "Kategori berhasil ditambahkan.",
            categoryId: String(result.insertId)
        });
    } catch (error) {
        return handleDatabaseError(error, res, next);
    }
}

// ==================================================
// UPDATE CATEGORY
// ==================================================

async function updateCategory(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = getStoreId(req);
        const categoryId = req.params.id;

        if (!validateStoreId(res, storeId)) {
            return;
        }

        if (!isValidId(categoryId)) {
            return res.status(400).json({
                success: false,
                message: "ID kategori tidak valid."
            });
        }

        const validation = validateCategory(req.body);

        if (validation.error) {
            return res.status(400).json({
                success: false,
                message: validation.error
            });
        }

        const { name, description } = validation.data;

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const [existing] = await connection.execute(
            `SELECT id
             FROM categories
             WHERE id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [categoryId, storeId]
        );

        if (!existing.length) {
            await rollbackSafely(connection, transactionStarted);
            transactionStarted = false;

            return res.status(404).json({
                success: false,
                message: "Kategori tidak ditemukan."
            });
        }

        await connection.execute(
            `UPDATE categories
             SET name = ?, description = ?
             WHERE id = ?
               AND store_id = ?`,
            [name, description, categoryId, storeId]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Kategori berhasil diperbarui."
        });
    } catch (error) {
        await rollbackSafely(connection, transactionStarted);
        return handleDatabaseError(error, res, next);
    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==================================================
// DELETE CATEGORY
// ==================================================

async function deleteCategory(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = getStoreId(req);
        const categoryId = req.params.id;

        if (!validateStoreId(res, storeId)) {
            return;
        }

        if (!isValidId(categoryId)) {
            return res.status(400).json({
                success: false,
                message: "ID kategori tidak valid."
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const [existing] = await connection.execute(
            `SELECT id
             FROM categories
             WHERE id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [categoryId, storeId]
        );

        if (!existing.length) {
            await rollbackSafely(connection, transactionStarted);
            transactionStarted = false;

            return res.status(404).json({
                success: false,
                message: "Kategori tidak ditemukan."
            });
        }

        await connection.execute(
            `DELETE FROM categories
             WHERE id = ?
               AND store_id = ?`,
            [categoryId, storeId]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Kategori berhasil dihapus. Data produk tetap tersimpan."
        });
    } catch (error) {
        await rollbackSafely(connection, transactionStarted);
        return handleDatabaseError(error, res, next);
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
    getCategories,
    createCategory,
    updateCategory,
    deleteCategory
};
