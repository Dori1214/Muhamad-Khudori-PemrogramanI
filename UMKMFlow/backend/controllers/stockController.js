
"use strict";

const db = require("../config/database");

// ==================================================
// KONSTANTA
// ==================================================

const MAX_BIGINT = 18446744073709551615n;
const MAX_STOCK_UNITS = 999999999999n;

// ==================================================
// HELPER
// ==================================================

function isValidId(value) {
    const id = String(value ?? "");

    if (!/^[1-9]\d*$/.test(id)) {
        return false;
    }

    try {
        return BigInt(id) <= MAX_BIGINT;
    } catch {
        return false;
    }
}

function parseQuantity(value, allowZero = true) {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    const input = String(value).trim();

    // Hanya menerima bilangan bulat.
    if (!/^\d+$/.test(input)) {
        return null;
    }

    try {
        // Tetap menggunakan satuan perseratus agar kompatibel
        // dengan kolom DECIMAL di database.
        const units = BigInt(input) * 100n;

        if (units > MAX_STOCK_UNITS) {
            return null;
        }

        if (!allowZero && units <= 0n) {
            return null;
        }

        return units;
    } catch {
        return null;
    }
}

function formatQuantity(units) {
    const whole = units / 100n;
    const decimal = units % 100n;

    return `${whole}.${String(decimal).padStart(2, "0")}`;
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

// ==================================================
// GET STOCK MOVEMENTS
// ==================================================

async function getStockMovements(req, res, next) {
    try {
        const storeId = req.session?.user?.storeId;
        const productId = req.query.productId;

        if (!isValidId(storeId)) {
            return res.status(401).json({
                success: false,
                message: "Informasi toko tidak valid."
            });
        }

        if (
            productId !== undefined &&
            productId !== "" &&
            !isValidId(productId)
        ) {
            return res.status(400).json({
                success: false,
                message: "ID produk tidak valid."
            });
        }

        let sql = `
            SELECT
                sm.id,
                sm.product_id,
                p.name AS product_name,
                p.sku,
                sm.type,
                sm.quantity,
                sm.stock_before,
                sm.stock_after,
                sm.notes,
                u.name AS user_name,
                sm.created_at
            FROM stock_movements sm
            INNER JOIN products p
                ON p.id = sm.product_id
                AND p.store_id = sm.store_id
            LEFT JOIN users u
                ON u.id = sm.user_id
                AND u.store_id = sm.store_id
            WHERE sm.store_id = ?
        `;

        const params = [storeId];

        if (productId !== undefined && productId !== "") {
            sql += " AND sm.product_id = ?";
            params.push(productId);
        }

        sql += `
            ORDER BY sm.created_at DESC, sm.id DESC
            LIMIT 100
        `;

        const [movements] = await db.execute(sql, params);

        return res.status(200).json({
            success: true,
            total: movements.length,
            data: movements
        });
    } catch (error) {
        return next(error);
    }
}

// ==================================================
// UPDATE STOCK
// ==================================================

async function updateStock(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = req.session?.user?.storeId;
        const userId = req.session?.user?.id;
        const productId = req.body?.productId;

        const type = req.body?.type;
        const rawQuantity = req.body?.quantity;
        const notes = String(req.body?.notes ?? "").trim();

        // Validasi toko dan pengguna.
        if (!isValidId(storeId) || !isValidId(userId)) {
            return res.status(401).json({
                success: false,
                message: "Informasi pengguna atau toko tidak valid."
            });
        }

        // Validasi ID produk.
        if (!isValidId(productId)) {
            return res.status(400).json({
                success: false,
                message: "ID produk tidak valid."
            });
        }

        // Validasi jenis pergerakan stok.
        if (!["in", "out", "adjustment"].includes(type)) {
            return res.status(400).json({
                success: false,
                message: "Jenis pergerakan stok tidak valid."
            });
        }

        // Adjustment boleh bernilai nol.
        // Stok masuk dan keluar harus lebih dari nol.
        const quantityUnits = parseQuantity(
            rawQuantity,
            type === "adjustment"
        );

        if (quantityUnits === null) {
            return res.status(400).json({
                success: false,
                message: "Jumlah stok harus berupa bilangan bulat nonnegatif dan sesuai batas database."
            });
        }

        if (type !== "adjustment" && quantityUnits <= 0n) {
            return res.status(400).json({
                success: false,
                message: "Jumlah stok masuk atau keluar harus lebih dari nol."
            });
        }

        if (notes.length > 1000) {
            return res.status(400).json({
                success: false,
                message: "Catatan maksimal 1000 karakter."
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        // Kunci produk agar transaksi stok tidak bertabrakan.
        const [products] = await connection.execute(
            `
                SELECT id, stock
                FROM products
                WHERE id = ?
                  AND store_id = ?
                  AND is_active = 1
                LIMIT 1
                FOR UPDATE
            `,
            [productId, storeId]
        );

        if (!products.length) {
            await rollbackSafely(connection, transactionStarted);
            transactionStarted = false;

            return res.status(404).json({
                success: false,
                message: "Produk tidak ditemukan."
            });
        }

        const stockBeforeUnits = parseQuantity(
            products[0].stock,
            true
        );

        if (stockBeforeUnits === null) {
            throw new Error("Nilai stok produk di database tidak valid.");
        }

        let stockAfterUnits;
        let movementUnits;

        if (type === "in") {
            stockAfterUnits = stockBeforeUnits + quantityUnits;
            movementUnits = quantityUnits;

        } else if (type === "out") {
            if (quantityUnits > stockBeforeUnits) {
                await rollbackSafely(connection, transactionStarted);
                transactionStarted = false;

                return res.status(400).json({
                    success: false,
                    message: "Stok tidak mencukupi."
                });
            }

            stockAfterUnits = stockBeforeUnits - quantityUnits;
            movementUnits = quantityUnits;

        } else {
            // Adjustment berarti jumlah stok fisik terbaru.
            stockAfterUnits = quantityUnits;

            // Selisih dapat positif, negatif, atau nol.
            movementUnits = stockAfterUnits - stockBeforeUnits;
        }

        // Pastikan hasil akhir tidak melebihi kapasitas database.
        if (
            stockAfterUnits < 0n ||
            stockAfterUnits > MAX_STOCK_UNITS
        ) {
            await rollbackSafely(connection, transactionStarted);
            transactionStarted = false;

            return res.status(400).json({
                success: false,
                message: "Hasil perubahan stok melebihi batas yang diizinkan."
            });
        }

        const stockBefore = formatQuantity(stockBeforeUnits);
        const stockAfter = formatQuantity(stockAfterUnits);

        // Kuantitas adjustment dapat negatif.
        const movementQuantity = movementUnits < 0n
            ? `-${formatQuantity(-movementUnits)}`
            : formatQuantity(movementUnits);

        // Perbarui stok produk.
        await connection.execute(
            `
                UPDATE products
                SET stock = ?
                WHERE id = ?
                  AND store_id = ?
                  AND is_active = 1
            `,
            [stockAfter, productId, storeId]
        );

        // Simpan riwayat pergerakan stok.
        await connection.execute(
            `
                INSERT INTO stock_movements (
                    store_id,
                    product_id,
                    user_id,
                    type,
                    quantity,
                    stock_before,
                    stock_after,
                    notes
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `,
            [
                storeId,
                productId,
                userId,
                type,
                movementQuantity,
                stockBefore,
                stockAfter,
                notes || null
            ]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Stok berhasil diperbarui.",
            data: {
                productId,
                type,
                quantity: movementQuantity,
                stockBefore,
                stockAfter
            }
        });
    } catch (error) {
        await rollbackSafely(connection, transactionStarted);
        return next(error);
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
    getStockMovements,
    updateStock
};
