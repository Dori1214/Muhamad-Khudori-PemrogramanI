
"use strict";

const crypto = require("crypto");
const db = require("../config/database");

// ==========================================
// KONSTANTA
// ==========================================

const MAX_BIGINT = 18446744073709551615n;
const MAX_MONEY_CENTS = 999999999999999n;
const MAX_QUANTITY_UNITS = 999999999999n;
const MAX_TAX_BASIS_POINTS = 10000n;

// ==========================================
// VALIDASI DAN UTILITAS
// ==========================================

function createHttpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function isValidId(value) {
    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        return false;
    }

    const text = String(value);

    if (!/^[1-9]\d*$/.test(text)) {
        return false;
    }

    try {
        const id = BigInt(text);
        return id > 0n && id <= MAX_BIGINT;
    } catch {
        return false;
    }
}

// Mengubah nominal menjadi satuan sen.
function toCents(value) {
    const text = String(value ?? "");

    if (!/^\d{1,13}(\.\d{1,2})?$/.test(text)) {
        throw createHttpError(
            400,
            "Nominal uang tidak valid."
        );
    }

    const [whole, fraction = ""] = text.split(".");

    const cents =
        BigInt(whole) * 100n +
        BigInt(fraction.padEnd(2, "0"));

    if (cents > MAX_MONEY_CENTS) {
        throw createHttpError(
            400,
            "Nominal uang melebihi batas yang diizinkan."
        );
    }

    return cents;
}

// Mengubah satuan sen menjadi string DECIMAL.
function fromCents(cents) {
    const value = BigInt(cents);

    return (
        `${value / 100n}.` +
        String(value % 100n).padStart(2, "0")
    );
}

// Mengubah jumlah barang menjadi satuan 0,01.
function toQuantityUnits(value) {
    const text = String(value ?? "");

    if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [whole, fraction = ""] = text.split(".");

    const units =
        BigInt(whole) * 100n +
        BigInt(fraction.padEnd(2, "0"));

    if (
        units <= 0n ||
        units > MAX_QUANTITY_UNITS
    ) {
        return null;
    }

    return units;
}

// Mengubah satuan jumlah menjadi string DECIMAL.
function fromQuantityUnits(units) {
    const value = BigInt(units);

    return (
        `${value / 100n}.` +
        String(value % 100n).padStart(2, "0")
    );
}

// Membaca DECIMAL MySQL secara presisi.
function parseDecimalUnits(value, maxWholeDigits) {
    const text = String(value ?? "");

    const pattern = new RegExp(
        `^\\d{1,${maxWholeDigits}}(\\.\\d{1,2})?$`
    );

    if (!pattern.test(text)) {
        return null;
    }

    const [whole, fraction = ""] = text.split(".");

    return (
        BigInt(whole) * 100n +
        BigInt(fraction.padEnd(2, "0"))
    );
}

// Mengubah persentase DECIMAL(5,2) menjadi basis poin.
function toTaxBasisPoints(value) {
    const text = String(value ?? "");

    if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [whole, fraction = ""] = text.split(".");

    const basisPoints =
        BigInt(whole) * 100n +
        BigInt(fraction.padEnd(2, "0"));

    if (basisPoints > MAX_TAX_BASIS_POINTS) {
        return null;
    }

    return basisPoints;
}

// Pembulatan ke sen terdekat.
function roundRatio(numerator, denominator) {
    return (
        (numerator + denominator / 2n) /
        denominator
    );
}

function createInvoiceNumber() {
    return (
        `INV-${Date.now()}-` +
        crypto.randomBytes(4).toString("hex").toUpperCase()
    );
}

// ==========================================
// VALIDASI SESSION DAN ROLE
// ==========================================

function validateSession(req) {
    const user = req.session?.user;
    const role = String(user?.role || "").toLowerCase();

    if (
        !isValidId(user?.id) ||
        !isValidId(user?.storeId)
    ) {
        throw createHttpError(
            401,
            "Sesi pengguna tidak valid."
        );
    }

    if (!["admin", "kasir"].includes(role)) {
        throw createHttpError(
            403,
            "Kamu tidak memiliki akses ke transaksi."
        );
    }

    return {
        userId: String(user.id),
        storeId: String(user.storeId),
        role
    };
}

// ==========================================
// MEMBUAT TRANSAKSI PENJUALAN
// ==========================================

async function createSale(req, res, next) {
    let connection;
    let transactionStarted = false;

    try {
        const { userId, storeId } = validateSession(req);
        const body = req.body || {};

        const {
            customer_id,
            items,
            discount = 0,
            paid_amount,
            payment_method = "cash",
            notes
        } = body;

        if (!Array.isArray(items) || items.length === 0) {
            throw createHttpError(
                400,
                "Daftar produk tidak boleh kosong."
            );
        }

        if (items.length > 100) {
            throw createHttpError(
                400,
                "Maksimal 100 jenis produk dalam satu transaksi."
            );
        }

        // Validasi pelanggan.
        let customerId = null;

        if (
            customer_id !== undefined &&
            customer_id !== null &&
            customer_id !== ""
        ) {
            if (!isValidId(customer_id)) {
                throw createHttpError(
                    400,
                    "ID pelanggan tidak valid."
                );
            }

            customerId = String(customer_id);
        }

        // Validasi pembayaran.
        const validPaymentMethods = [
            "cash",
            "transfer",
            "qris",
            "other"
        ];

        if (
            typeof payment_method !== "string" ||
            !validPaymentMethods.includes(payment_method)
        ) {
            throw createHttpError(
                400,
                "Metode pembayaran tidak valid."
            );
        }

        const discountCents = toCents(discount);
        const paidCents = toCents(paid_amount);

        // Validasi catatan.
        const saleNotes =
            notes == null
                ? null
                : String(notes).trim();

        if (saleNotes && saleNotes.length > 2000) {
            throw createHttpError(
                400,
                "Catatan transaksi maksimal 2000 karakter."
            );
        }

        // Validasi daftar produk.
        const productIds = new Set();
        const normalizedItems = [];

        for (const item of items) {
            if (
                !item ||
                typeof item !== "object" ||
                Array.isArray(item)
            ) {
                throw createHttpError(
                    400,
                    "Format produk tidak valid."
                );
            }

            const productId = item.product_id;

            const quantityUnits = toQuantityUnits(
                item.quantity
            );

            if (
                !isValidId(productId) ||
                quantityUnits === null
            ) {
                throw createHttpError(
                    400,
                    "ID produk atau jumlah barang tidak valid."
                );
            }

            const normalizedId = String(productId);

            if (productIds.has(normalizedId)) {
                throw createHttpError(
                    400,
                    "Produk yang sama tidak boleh dimasukkan dua kali."
                );
            }

            productIds.add(normalizedId);

            normalizedItems.push({
                productId: normalizedId,
                quantityUnits
            });
        }

        // Urutkan ID untuk mengurangi risiko deadlock.
        normalizedItems.sort((a, b) => {
            const first = BigInt(a.productId);
            const second = BigInt(b.productId);

            return first < second ? -1 :
                first > second ? 1 : 0;
        });

        // Mulai transaksi.
        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        // Validasi pelanggan.
        if (customerId !== null) {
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
        }

        // Ambil pengaturan pajak.
        const [settings] = await connection.execute(
            `SELECT tax_percentage
             FROM store_settings
             WHERE store_id = ?
             LIMIT 1`,
            [storeId]
        );

        if (settings.length === 0) {
            throw createHttpError(
                500,
                "Pengaturan toko belum tersedia."
            );
        }

        const taxBasisPoints = toTaxBasisPoints(
            settings[0].tax_percentage
        );

        if (taxBasisPoints === null) {
            throw createHttpError(
                500,
                "Pengaturan pajak toko tidak valid."
            );
        }

        // Kunci produk dan hitung subtotal.
        const lockedProducts = [];

        for (const item of normalizedItems) {
            const [products] = await connection.execute(
                `SELECT
                    id,
                    sku,
                    name,
                    cost_price,
                    selling_price,
                    stock
                 FROM products
                 WHERE id = ?
                   AND store_id = ?
                   AND is_active = 1
                 LIMIT 1
                 FOR UPDATE`,
                [item.productId, storeId]
            );

            if (products.length === 0) {
                throw createHttpError(
                    404,
                    `Produk ID ${item.productId} tidak ditemukan.`
                );
            }

            const product = products[0];

            const stockUnits = parseDecimalUnits(
                product.stock,
                10
            );

            if (
                stockUnits === null ||
                stockUnits > MAX_QUANTITY_UNITS
            ) {
                throw createHttpError(
                    400,
                    `Stok ${product.name} tidak valid.`
                );
            }

            if (stockUnits < item.quantityUnits) {
                throw createHttpError(
                    400,
                    `Stok ${product.name} tidak mencukupi.`
                );
            }

            const costPriceCents = toCents(
                product.cost_price
            );

            const sellingPriceCents = toCents(
                product.selling_price
            );

            const lineSubtotalCents = roundRatio(
                sellingPriceCents * item.quantityUnits,
                100n
            );

            if (lineSubtotalCents > MAX_MONEY_CENTS) {
                throw createHttpError(
                    400,
                    `Subtotal produk ${product.name} melebihi batas.`
                );
            }

            lockedProducts.push({
                id: String(product.id),
                sku: product.sku,
                name: product.name,
                costPriceCents,
                sellingPriceCents,
                quantityUnits: item.quantityUnits,
                stockBeforeUnits: stockUnits,
                stockAfterUnits:
                    stockUnits - item.quantityUnits,
                lineSubtotalCents
            });
        }

        // Hitung subtotal.
        const subtotalCents = lockedProducts.reduce(
            (sum, item) => sum + item.lineSubtotalCents,
            0n
        );

        if (subtotalCents > MAX_MONEY_CENTS) {
            throw createHttpError(
                400,
                "Total subtotal transaksi melebihi batas."
            );
        }

        if (discountCents > subtotalCents) {
            throw createHttpError(
                400,
                "Diskon tidak boleh melebihi subtotal."
            );
        }

        // Hitung pajak.
        const taxableCents =
            subtotalCents - discountCents;

        const taxCents = roundRatio(
            taxableCents * taxBasisPoints,
            10000n
        );

        const totalCents = taxableCents + taxCents;

        if (totalCents > MAX_MONEY_CENTS) {
            throw createHttpError(
                400,
                "Total transaksi melebihi batas."
            );
        }

        if (paidCents < totalCents) {
            throw createHttpError(
                400,
                "Jumlah pembayaran masih kurang."
            );
        }

        const changeCents = paidCents - totalCents;

        // Buat invoice.
        const invoiceNumber = createInvoiceNumber();

        // Simpan transaksi utama.
        const [saleResult] = await connection.execute(
            `INSERT INTO sales (
                store_id,
                user_id,
                customer_id,
                invoice_number,
                subtotal,
                discount,
                tax,
                total,
                paid_amount,
                change_amount,
                status,
                notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)`,
            [
                storeId,
                userId,
                customerId,
                invoiceNumber,
                fromCents(subtotalCents),
                fromCents(discountCents),
                fromCents(taxCents),
                fromCents(totalCents),
                fromCents(paidCents),
                fromCents(changeCents),
                saleNotes
            ]
        );

        const saleId = String(saleResult.insertId);

        // Simpan detail dan kurangi stok.
        for (const item of lockedProducts) {
            const quantity = fromQuantityUnits(
                item.quantityUnits
            );

            const stockBefore = fromQuantityUnits(
                item.stockBeforeUnits
            );

            const stockAfter = fromQuantityUnits(
                item.stockAfterUnits
            );

            await connection.execute(
                `INSERT INTO sale_details (
                    sale_id,
                    product_id,
                    product_name,
                    sku,
                    quantity,
                    cost_price,
                    selling_price,
                    subtotal
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    saleId,
                    item.id,
                    item.name,
                    item.sku,
                    quantity,
                    fromCents(item.costPriceCents),
                    fromCents(item.sellingPriceCents),
                    fromCents(item.lineSubtotalCents)
                ]
            );

            const [updateResult] = await connection.execute(
                `UPDATE products
                 SET stock = ?
                 WHERE id = ?
                   AND store_id = ?
                   AND stock >= ?`,
                [
                    stockAfter,
                    item.id,
                    storeId,
                    quantity
                ]
            );

            if (updateResult.affectedRows !== 1) {
                throw createHttpError(
                    409,
                    `Stok produk ${item.name} berubah. Silakan ulangi transaksi.`
                );
            }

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
                ) VALUES (?, ?, ?, 'out', ?, ?, ?, 'sale', ?, ?)`,
                [
                    storeId,
                    item.id,
                    userId,
                    quantity,
                    stockBefore,
                    stockAfter,
                    saleId,
                    `Penjualan ${invoiceNumber}`
                ]
            );
        }

        // Simpan pembayaran.
        await connection.execute(
            `INSERT INTO payments (
                sale_id,
                method,
                amount,
                status
            ) VALUES (?, ?, ?, 'paid')`,
            [
                saleId,
                payment_method,
                fromCents(totalCents)
            ]
        );

        // Commit.
        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: "Transaksi penjualan berhasil.",
            data: {
                saleId,
                invoiceNumber,
                subtotal: fromCents(subtotalCents),
                discount: fromCents(discountCents),
                tax: fromCents(taxCents),
                total: fromCents(totalCents),
                paidAmount: fromCents(paidCents),
                changeAmount: fromCents(changeCents),
                paymentMethod: payment_method
            }
        });

    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    "Rollback transaksi gagal:",
                    rollbackError
                );
            }
        }

        if (error.status) {
            return res.status(error.status).json({
                success: false,
                message: error.message
            });
        }

        return next(error);

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==========================================
// MENAMPILKAN DAFTAR TRANSAKSI
// ==========================================

async function getSales(req, res, next) {
    try {
        const {
            userId,
            storeId,
            role
        } = validateSession(req);

        const ownerCondition =
            role === "kasir"
                ? "AND s.user_id = ?"
                : "";

        const params =
            role === "kasir"
                ? [storeId, userId]
                : [storeId];

        const [sales] = await db.execute(
            `SELECT
                s.id,
                s.invoice_number,
                s.subtotal,
                s.discount,
                s.tax,
                s.total,
                s.paid_amount,
                s.change_amount,
                s.status,
                s.created_at,
                u.name AS cashier_name,
                c.name AS customer_name
             FROM sales s
             INNER JOIN users u
                ON u.id = s.user_id
                AND u.store_id = s.store_id
             LEFT JOIN customers c
                ON c.id = s.customer_id
                AND c.store_id = s.store_id
             WHERE s.store_id = ?
             ${ownerCondition}
             ORDER BY s.created_at DESC`,
            params
        );

        return res.status(200).json({
            success: true,
            total: sales.length,
            data: sales
        });

    } catch (error) {
        return next(error);
    }
}

// ==========================================
// MELIHAT DETAIL TRANSAKSI BERDASARKAN ID
// ==========================================

async function getSaleDetail(req, res, next) {
    try {
        const {
            userId,
            storeId,
            role
        } = validateSession(req);

        const saleId = req.params.id;

        if (!isValidId(saleId)) {
            throw createHttpError(
                400,
                "ID transaksi tidak valid."
            );
        }

        const ownerCondition =
            role === "kasir"
                ? "AND s.user_id = ?"
                : "";

        const params =
            role === "kasir"
                ? [saleId, storeId, userId]
                : [saleId, storeId];

        const [sales] = await db.execute(
            `SELECT
                s.*,
                u.name AS cashier_name,
                c.name AS customer_name
             FROM sales s
             INNER JOIN users u
                ON u.id = s.user_id
                AND u.store_id = s.store_id
             LEFT JOIN customers c
                ON c.id = s.customer_id
                AND c.store_id = s.store_id
             WHERE s.id = ?
               AND s.store_id = ?
               ${ownerCondition}
             LIMIT 1`,
            params
        );

        if (sales.length === 0) {
            throw createHttpError(
                404,
                "Transaksi tidak ditemukan."
            );
        }

        const [details] = await db.execute(
            `SELECT *
             FROM sale_details
             WHERE sale_id = ?
             ORDER BY id ASC`,
            [saleId]
        );

        const [payments] = await db.execute(
            `SELECT
                id,
                method,
                amount,
                status,
                payment_reference,
                created_at
             FROM payments
             WHERE sale_id = ?
             ORDER BY id ASC`,
            [saleId]
        );

        return res.status(200).json({
            success: true,
            data: {
                ...sales[0],
                items: details,
                payments
            }
        });

    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                message: error.message
            });
        }

        return next(error);
    }
}

// ==========================================
// MELIHAT DETAIL TRANSAKSI BERDASARKAN INVOICE
// ==========================================

async function getSaleDetailByInvoice(req, res, next) {
    try {
        const {
            userId,
            storeId,
            role
        } = validateSession(req);

        const invoiceNumber = String(
            req.params.invoiceNumber || ""
        ).trim();

        if (
            !/^INV-\d{10,}-[A-F0-9]{8}$/i.test(invoiceNumber)
        ) {
            throw createHttpError(
                400,
                "Format nomor invoice tidak valid."
            );
        }

        const ownerCondition =
            role === "kasir"
                ? "AND s.user_id = ?"
                : "";

        const params =
            role === "kasir"
                ? [invoiceNumber, storeId, userId]
                : [invoiceNumber, storeId];

        const [sales] = await db.execute(
            `SELECT
                s.*,
                u.name AS cashier_name,
                c.name AS customer_name
             FROM sales s
             INNER JOIN users u
                ON u.id = s.user_id
                AND u.store_id = s.store_id
             LEFT JOIN customers c
                ON c.id = s.customer_id
                AND c.store_id = s.store_id
             WHERE s.invoice_number = ?
               AND s.store_id = ?
               ${ownerCondition}
             LIMIT 1`,
            params
        );

        if (sales.length === 0) {
            throw createHttpError(
                404,
                "Transaksi dengan nomor invoice tersebut tidak ditemukan."
            );
        }

        const saleId = String(sales[0].id);

        const [details] = await db.execute(
            `SELECT *
             FROM sale_details
             WHERE sale_id = ?
             ORDER BY id ASC`,
            [saleId]
        );

        const [payments] = await db.execute(
            `SELECT
                id,
                method,
                amount,
                status,
                payment_reference,
                created_at
             FROM payments
             WHERE sale_id = ?
             ORDER BY id ASC`,
            [saleId]
        );

        return res.status(200).json({
            success: true,
            data: {
                ...sales[0],
                items: details,
                payments
            }
        });

    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                message: error.message
            });
        }

        return next(error);
    }
}

// ==========================================
// EXPORT
// ==========================================

module.exports = {
    createSale,
    getSales,
    getSaleDetail,
    getSaleDetailByInvoice
};
