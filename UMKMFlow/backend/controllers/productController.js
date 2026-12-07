
"use strict";

const db = require("../config/database");
const fs = require("fs");
const path = require("path");

// ==================================================
// KONSTANTA DATABASE
// ==================================================

const MAX_BIGINT = 18446744073709551615n;

const MAX_MONEY_CENTS = 999999999999999n;
const MAX_STOCK_UNITS = 999999999999n;

const UPLOAD_DIRECTORY = path.resolve(
    __dirname,
    "../uploads/products"
);

// ==================================================
// HELPER
// ==================================================

function getValue(body, camelCase, snakeCase) {
    if (body[camelCase] !== undefined) {
        return body[camelCase];
    }

    return body[snakeCase];
}

function getStoreId(req) {
    return req.session?.user?.storeId;
}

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

function getUploadedImagePath(req) {
    if (!req.file) {
        return null;
    }

    return `/uploads/products/${req.file.filename}`;
}

async function removeFile(filePath) {
    if (!filePath) {
        return;
    }

    try {
        await fs.promises.unlink(filePath);
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("Gagal menghapus file:", error.message);
        }
    }
}

async function removeUploadedFile(req) {
    if (req.file?.path) {
        await removeFile(req.file.path);
    }
}

async function removeStoredProductImage(image) {
    if (
        typeof image !== "string" ||
        !image.startsWith("/uploads/products/")
    ) {
        return;
    }

    const filename = path.basename(image);

    if (!/^product-[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/i.test(filename)) {
        return;
    }

    const filePath = path.resolve(UPLOAD_DIRECTORY, filename);

    if (!filePath.startsWith(UPLOAD_DIRECTORY + path.sep)) {
        return;
    }

    await removeFile(filePath);
}

// Mengubah angka desimal menjadi string 2 angka di belakang koma.
function parseDecimal(
    value,
    defaultValue = "0",
    maxUnits = MAX_MONEY_CENTS
) {
    if (value === undefined || value === null || value === "") {
        value = defaultValue;
    }

    const input = String(value).trim();

    if (!/^\d+(?:\.\d{1,2})?$/.test(input)) {
        return null;
    }

    const [wholePart, decimalPart = ""] = input.split(".");

    try {
        const cents =
            BigInt(wholePart) * 100n +
            BigInt(decimalPart.padEnd(2, "0"));

        if (cents > maxUnits) {
            return null;
        }

        return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
    } catch {
        return null;
    }
}

function isValidDecimal(value) {
    return value !== null;
}

function handleDatabaseError(error, res, next) {
    if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({
            success: false,
            message: "SKU atau barcode sudah digunakan."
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

async function validateCategory(connection, categoryId, storeId) {
    if (categoryId === null) {
        return true;
    }

    const [categories] = await connection.execute(
        `SELECT id
         FROM categories
         WHERE id = ?
           AND store_id = ?
         LIMIT 1
         FOR UPDATE`,
        [categoryId, storeId]
    );

    return categories.length > 0;
}

// ==================================================
// VALIDASI PRODUK
// ==================================================

function validateProduct(body = {}, isUpdate = false) {
    const sku = String(body.sku ?? "").trim();
    const name = String(body.name ?? "").trim();

    const barcodeValue = body.barcode;

    const barcode =
        barcodeValue !== undefined &&
        barcodeValue !== null &&
        String(barcodeValue).trim() !== ""
            ? String(barcodeValue).trim()
            : null;

    const categoryValue = getValue(
        body,
        "categoryId",
        "category_id"
    );

    const categoryText = String(categoryValue ?? "").trim();

    const categoryId = categoryText ? categoryText : null;

    const costPrice = parseDecimal(
        getValue(body, "costPrice", "cost_price"),
        "0",
        MAX_MONEY_CENTS
    );

    const sellingPrice = parseDecimal(
        getValue(body, "sellingPrice", "selling_price"),
        "",
        MAX_MONEY_CENTS
    );

    const minStock = parseDecimal(
        getValue(body, "minStock", "min_stock"),
        "5",
        MAX_STOCK_UNITS
    );

    const stock = isUpdate
        ? undefined
        : parseDecimal(body.stock, "0", MAX_STOCK_UNITS);

    const unit = String(body.unit ?? "pcs").trim();

    const description =
        body.description !== undefined &&
        body.description !== null &&
        String(body.description).trim() !== ""
            ? String(body.description).trim()
            : null;

    if (!sku || !name) {
        return {
            error: "SKU dan nama produk wajib diisi."
        };
    }

    if (sku.length > 100 || name.length > 180) {
        return {
            error: "SKU maksimal 100 karakter dan nama produk maksimal 180 karakter."
        };
    }

    if (barcode && barcode.length > 100) {
        return {
            error: "Barcode maksimal 100 karakter."
        };
    }

    if (categoryId !== null && !isValidId(categoryId)) {
        return {
            error: "Kategori produk tidak valid."
        };
    }

    if (
        !isValidDecimal(costPrice) ||
        !isValidDecimal(sellingPrice) ||
        !isValidDecimal(minStock)
    ) {
        return {
            error: "Harga dan stok minimum harus berupa angka nonnegatif dengan maksimal 2 angka desimal dan tidak melebihi kapasitas database."
        };
    }

    if (!isUpdate && !isValidDecimal(stock)) {
        return {
            error: "Stok awal harus berupa angka nonnegatif dengan maksimal 2 angka desimal dan tidak melebihi kapasitas database."
        };
    }

    if (!unit || unit.length > 30) {
        return {
            error: "Satuan wajib diisi dan maksimal 30 karakter."
        };
    }

    if (description && description.length > 5000) {
        return {
            error: "Deskripsi maksimal 5000 karakter."
        };
    }

    return {
        data: {
            sku,
            barcode,
            name,
            categoryId,
            costPrice,
            sellingPrice,
            stock,
            minStock,
            unit,
            image: null,
            description
        }
    };
}

// ==================================================
// GET ALL PRODUCTS
// ==================================================

async function getProducts(req, res, next) {
    try {
        const storeId = getStoreId(req);

        if (!isValidId(storeId)) {
            return res.status(401).json({
                success: false,
                message: "Informasi toko tidak valid."
            });
        }

        const search = String(req.query.search ?? "").trim();

        if (search.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Pencarian maksimal 100 karakter."
            });
        }

        const categoryValue =
            req.query.categoryId ?? req.query.category_id;

        const categoryId = String(categoryValue ?? "").trim();

        let sql = `
            SELECT
                p.id,
                p.store_id,
                p.category_id,
                p.sku,
                p.barcode,
                p.name,
                p.description,
                p.cost_price,
                p.selling_price,
                p.stock,
                p.min_stock,
                p.unit,
                p.image,
                p.is_active,
                p.created_at,
                p.updated_at,
                c.name AS category_name,
                CASE
                    WHEN p.stock <= 0 THEN 'empty'
                    WHEN p.stock <= p.min_stock THEN 'low'
                    ELSE 'available'
                END AS stock_status
            FROM products p
            LEFT JOIN categories c
                ON c.id = p.category_id
                AND c.store_id = p.store_id
            WHERE p.store_id = ?
              AND p.is_active = 1
        `;

        const params = [storeId];

        if (search) {
            sql += `
                AND (
                    p.name LIKE ?
                    OR p.sku LIKE ?
                    OR p.barcode LIKE ?
                )
            `;

            const keyword = `%${search}%`;

            params.push(keyword, keyword, keyword);
        }

        if (categoryId) {
            if (!isValidId(categoryId)) {
                return res.status(400).json({
                    success: false,
                    message: "Filter kategori tidak valid."
                });
            }

            sql += " AND p.category_id = ?";
            params.push(categoryId);
        }

        sql += " ORDER BY p.created_at DESC, p.id DESC";

        const [products] = await db.execute(sql, params);

        return res.status(200).json({
            success: true,
            total: products.length,
            data: products
        });
    } catch (error) {
        return next(error);
    }
}

// ==================================================
// CREATE PRODUCT
// ==================================================

async function createProduct(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = getStoreId(req);
        const userId = req.session?.user?.id;

        if (!isValidId(storeId)) {
            await removeUploadedFile(req);

            return res.status(401).json({
                success: false,
                message: "Informasi toko tidak valid."
            });
        }

        const validation = validateProduct(req.body);

        if (validation.error) {
            await removeUploadedFile(req);

            return res.status(400).json({
                success: false,
                message: validation.error
            });
        }

        const product = validation.data;
        product.image = getUploadedImagePath(req);

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const categoryValid = await validateCategory(
            connection,
            product.categoryId,
            storeId
        );

        if (!categoryValid) {
            await rollbackSafely(connection, transactionStarted);
            transactionStarted = false;

            await removeUploadedFile(req);

            return res.status(400).json({
                success: false,
                message: "Kategori tidak ditemukan pada toko ini."
            });
        }

        const [result] = await connection.execute(
            `INSERT INTO products (
                store_id,
                category_id,
                sku,
                barcode,
                name,
                description,
                cost_price,
                selling_price,
                stock,
                min_stock,
                unit,
                image,
                is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
            [
                storeId,
                product.categoryId,
                product.sku,
                product.barcode,
                product.name,
                product.description,
                product.costPrice,
                product.sellingPrice,
                product.stock,
                product.minStock,
                product.unit,
                product.image
            ]
        );

        const productId = result.insertId;

        if (BigInt(product.stock.replace(".", "")) > 0n) {
            await connection.execute(
                `INSERT INTO stock_movements (
                    store_id,
                    product_id,
                    user_id,
                    type,
                    quantity,
                    stock_before,
                    stock_after,
                    reference_type,
                    reference_id,
                    notes
                ) VALUES (?, ?, ?, 'in', ?, 0, ?, 'product_creation', ?, ?)`,
                [
                    storeId,
                    productId,
                    isValidId(userId) ? userId : null,
                    product.stock,
                    product.stock,
                    productId,
                    "Stok awal saat produk dibuat."
                ]
            );
        }

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: "Produk berhasil ditambahkan.",
            data: {
                id: productId,
                ...product
            }
        });
    } catch (error) {
        await rollbackSafely(connection, transactionStarted);
        await removeUploadedFile(req);

        return handleDatabaseError(error, res, next);
    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==================================================
// UPDATE PRODUCT
// ==================================================

async function updateProduct(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = getStoreId(req);
        const productId = req.params.id;

        if (!isValidId(storeId)) {
            await removeUploadedFile(req);

            return res.status(401).json({
                success: false,
                message: "Informasi toko tidak valid."
            });
        }

        if (!isValidId(productId)) {
            await removeUploadedFile(req);

            return res.status(400).json({
                success: false,
                message: "ID produk tidak valid."
            });
        }

        const validation = validateProduct(req.body, true);

        if (validation.error) {
            await removeUploadedFile(req);

            return res.status(400).json({
                success: false,
                message: validation.error
            });
        }

        const product = validation.data;

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const [existingProducts] = await connection.execute(
            `SELECT id, image
             FROM products
             WHERE id = ?
               AND store_id = ?
               AND is_active = 1
             LIMIT 1
             FOR UPDATE`,
            [productId, storeId]
        );

        if (!existingProducts.length) {
            await rollbackSafely(connection, transactionStarted);
            transactionStarted = false;

            await removeUploadedFile(req);

            return res.status(404).json({
                success: false,
                message: "Produk tidak ditemukan."
            });
        }

        const existingImage = existingProducts[0].image;

        product.image = req.file
            ? getUploadedImagePath(req)
            : existingImage;

        const categoryValid = await validateCategory(
            connection,
            product.categoryId,
            storeId
        );

        if (!categoryValid) {
            await rollbackSafely(connection, transactionStarted);
            transactionStarted = false;

            await removeUploadedFile(req);

            return res.status(400).json({
                success: false,
                message: "Kategori tidak ditemukan pada toko ini."
            });
        }

        await connection.execute(
            `UPDATE products
             SET
                category_id = ?,
                sku = ?,
                barcode = ?,
                name = ?,
                description = ?,
                cost_price = ?,
                selling_price = ?,
                min_stock = ?,
                unit = ?,
                image = ?
             WHERE id = ?
               AND store_id = ?
               AND is_active = 1`,
            [
                product.categoryId,
                product.sku,
                product.barcode,
                product.name,
                product.description,
                product.costPrice,
                product.sellingPrice,
                product.minStock,
                product.unit,
                product.image,
                productId,
                storeId
            ]
        );

        await connection.commit();
        transactionStarted = false;

        // Hapus gambar lama hanya setelah perubahan database berhasil.
        if (req.file && existingImage !== product.image) {
            await removeStoredProductImage(existingImage);
        }

        return res.status(200).json({
            success: true,
            message: "Produk berhasil diperbarui."
        });
    } catch (error) {
        await rollbackSafely(connection, transactionStarted);
        await removeUploadedFile(req);

        return handleDatabaseError(error, res, next);
    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==================================================
// DELETE PRODUCT (SOFT DELETE)
// ==================================================

async function deleteProduct(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = getStoreId(req);
        const productId = req.params.id;

        if (!isValidId(storeId)) {
            return res.status(401).json({
                success: false,
                message: "Informasi toko tidak valid."
            });
        }

        if (!isValidId(productId)) {
            return res.status(400).json({
                success: false,
                message: "ID produk tidak valid."
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const [products] = await connection.execute(
            `SELECT id
             FROM products
             WHERE id = ?
               AND store_id = ?
               AND is_active = 1
             LIMIT 1
             FOR UPDATE`,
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

        await connection.execute(
            `UPDATE products
             SET is_active = 0
             WHERE id = ?
               AND store_id = ?
               AND is_active = 1`,
            [productId, storeId]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Produk berhasil dinonaktifkan."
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
    getProducts,
    createProduct,
    updateProduct,
    deleteProduct
};
