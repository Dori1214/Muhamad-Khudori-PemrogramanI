
"use strict";

const crypto = require("crypto");
const db = require("../config/database");

const ALLOWED_REFUND_METHODS = ["cash", "transfer", "qris", "other"];

const MAX_BIGINT = 18446744073709551615n;
const MAX_MONEY_CENTS = 999999999999999;
const MAX_STOCK_UNITS = 999999999999;

function createRefundNumber() {
    const date = new Date();

    const datePart = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("");

    return `RF-${datePart}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

// ==========================================
// VALIDASI ID BIGINT UNSIGNED
// ==========================================

function normalizeId(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "bigint"
    ) {
        return null;
    }

    if (
        typeof value === "number" &&
        !Number.isSafeInteger(value)
    ) {
        return null;
    }

    const text = String(value);

    if (!/^[1-9]\d*$/.test(text)) {
        return null;
    }

    try {
        const id = BigInt(text);

        if (id <= 0n || id > MAX_BIGINT) {
            return null;
        }

        return id.toString();
    } catch {
        return null;
    }
}

// ==========================================
// KONVERSI NOMINAL UANG
// ==========================================

function toCents(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number"
    ) {
        throw httpError(400, "Nominal transaksi tidak valid.");
    }

    const text = String(value).trim();

    if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(text)) {
        throw httpError(400, "Nominal transaksi tidak valid.");
    }

    const [integerPart, decimalPart = ""] = text.split(".");

    const centsBigInt =
        BigInt(integerPart) * 100n +
        BigInt(decimalPart.padEnd(2, "0"));

    if (
        centsBigInt > BigInt(MAX_MONEY_CENTS) ||
        centsBigInt > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        throw httpError(
            400,
            "Nominal transaksi melebihi batas sistem."
        );
    }

    return Number(centsBigInt);
}

function fromCents(value) {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw httpError(
            400,
            "Hasil perhitungan nominal tidak valid."
        );
    }

    const cents = BigInt(value);

    return (
        `${cents / 100n}.` +
        String(cents % 100n).padStart(2, "0")
    );
}

function toQuantityUnits(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number"
    ) {
        return null;
    }

    const text = String(value).trim();

    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [integerPart, decimalPart = ""] = text.split(".");

    const units =
        BigInt(integerPart) * 100n +
        BigInt(decimalPart.padEnd(2, "0"));

    if (
        units <= 0n ||
        units > 999999999999n ||
        units > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        return null;
    }

    return Number(units);
}

function fromQuantityUnits(units) {
    if (
        !Number.isSafeInteger(units) ||
        units < 0 ||
        units > 999999999999
    ) {
        return "0";
    }

    const quantity = BigInt(units);
    const integerPart = quantity / 100n;
    const decimalPart = String(quantity % 100n).padStart(2, "0");

    return `${integerPart}.${decimalPart}`;
}

// ==========================================
// PEMBULATAN RASIO
// ==========================================

function roundProductRatio(a, b, denominator) {
    if (
        !Number.isSafeInteger(a) ||
        !Number.isSafeInteger(b) ||
        !Number.isSafeInteger(denominator) ||
        a < 0 ||
        b < 0 ||
        denominator < 0
    ) {
        throw httpError(
            400,
            "Data perhitungan refund tidak valid."
        );
    }

    if (denominator === 0) {
        return 0;
    }

    const numerator = BigInt(a) * BigInt(b);
    const divisor = BigInt(denominator);

    const rounded = (numerator + divisor / 2n) / divisor;

    if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw httpError(
            400,
            "Hasil perhitungan refund terlalu besar."
        );
    }

    return Number(rounded);
}

// ==========================================
// NORMALISASI ITEM REFUND
// ==========================================

function normalizeRefundItems(items) {
    if (!Array.isArray(items) || items.length === 0) {
        throw httpError(
            400,
            "Pilih minimal satu barang untuk direfund."
        );
    }

    if (items.length > 100) {
        throw httpError(
            400,
            "Maksimal 100 item dapat diproses dalam satu refund."
        );
    }

    const normalized = [];
    const usedIds = new Set();

    for (const item of items) {
        if (
            !item ||
            typeof item !== "object" ||
            Array.isArray(item)
        ) {
            throw httpError(
                400,
                "Format item refund tidak valid."
            );
        }

        const saleDetailId = normalizeId(
            item.saleDetailId ?? item.sale_detail_id
        );

        if (!saleDetailId) {
            throw httpError(
                400,
                "ID detail transaksi tidak valid."
            );
        }

        const quantityUnits = toQuantityUnits(item.quantity);

        if (quantityUnits <= 0) {
            throw httpError(
                400,
                "Jumlah barang yang direfund harus lebih dari nol."
            );
        }

        if (usedIds.has(saleDetailId)) {
            throw httpError(
                400,
                "Barang yang sama tidak boleh dimasukkan lebih dari satu kali."
            );
        }

        usedIds.add(saleDetailId);

        normalized.push({
            saleDetailId,
            quantityUnits,
            quantity: fromQuantityUnits(quantityUnits)
        });
    }

    return normalized;
}

// ==========================================
// ALOKASI DISKON DAN PAJAK PER BARANG
// ==========================================

function calculateRefundableLines(saleDetails, sale) {
    const saleSubtotalCents = toCents(sale.subtotal);
    const saleDiscountCents = toCents(sale.discount);
    const saleTaxCents = toCents(sale.tax);
    const saleTotalCents = toCents(sale.total);

    if (
        saleSubtotalCents <= 0 ||
        saleDiscountCents < 0 ||
        saleTaxCents < 0 ||
        saleTotalCents < 0 ||
        saleDiscountCents > saleSubtotalCents
    ) {
        throw httpError(
            400,
            "Perhitungan nominal transaksi tidak valid."
        );
    }

    const details = [...saleDetails];

    const lineSubtotals = details.map(detail => {
        const subtotalCents = toCents(detail.subtotal);

        if (subtotalCents < 0) {
            throw httpError(
                400,
                "Subtotal barang tidak valid."
            );
        }

        return subtotalCents;
    });

    const detailsSubtotalCents = lineSubtotals.reduce(
        (sum, value) => sum + value,
        0
    );

    if (
        !Number.isSafeInteger(detailsSubtotalCents) ||
        detailsSubtotalCents !== saleSubtotalCents
    ) {
        throw httpError(
            400,
            "Subtotal detail barang tidak sama dengan subtotal transaksi."
        );
    }

    const totalAfterDiscountCents =
        saleSubtotalCents - saleDiscountCents;

    const expectedTotalCents =
        totalAfterDiscountCents + saleTaxCents;

    if (
        !Number.isSafeInteger(expectedTotalCents) ||
        expectedTotalCents !== saleTotalCents
    ) {
        throw httpError(
            400,
            "Total transaksi tidak konsisten dengan subtotal, diskon, dan pajak."
        );
    }

    if (totalAfterDiscountCents === 0 && saleTaxCents > 0) {
        throw httpError(
            400,
            "Alokasi pajak transaksi tidak valid."
        );
    }

    const refundableMap = new Map();

    let cumulativeSubtotal = 0;
    let cumulativeDiscount = 0;
    let cumulativeDiscounted = 0;
    let cumulativeTax = 0;

    for (let index = 0; index < details.length; index++) {
        const detail = details[index];
        const detailId = String(detail.id);
        const lineSubtotal = lineSubtotals[index];

        cumulativeSubtotal += lineSubtotal;

        const newCumulativeDiscount = roundProductRatio(
            saleDiscountCents,
            cumulativeSubtotal,
            saleSubtotalCents
        );

        const lineDiscount =
            newCumulativeDiscount - cumulativeDiscount;

        cumulativeDiscount = newCumulativeDiscount;

        const discountedLine = lineSubtotal - lineDiscount;

        cumulativeDiscounted += discountedLine;

        const newCumulativeTax = roundProductRatio(
            saleTaxCents,
            cumulativeDiscounted,
            totalAfterDiscountCents
        );

        const lineTax = newCumulativeTax - cumulativeTax;

        cumulativeTax = newCumulativeTax;

        const originalUnits = toQuantityUnits(detail.quantity);

        if (originalUnits <= 0) {
            throw httpError(
                400,
                `Jumlah barang ${detail.product_name} tidak valid.`
            );
        }

        refundableMap.set(detailId, {
            lineSubtotalCents: lineSubtotal,
            lineDiscountCents: lineDiscount,
            lineTaxCents: lineTax,
            refundableCents: discountedLine + lineTax,
            originalUnits
        });
    }

    const allocatedTotal = [...refundableMap.values()].reduce(
        (sum, line) => sum + line.refundableCents,
        0
    );

    if (allocatedTotal !== saleTotalCents) {
        throw httpError(
            400,
            "Alokasi nominal refund tidak sesuai dengan total transaksi."
        );
    }

    return {
        refundableMap,
        saleTotalCents
    };
}

// ==========================================
// DAFTAR REFUND
// ==========================================

async function getRefunds(req, res) {
    try {
        const storeId = normalizeId(req.session?.user?.storeId);

        if (!storeId) {
            throw httpError(401, "Sesi pengguna tidak valid.");
        }

        const [refunds] = await db.execute(
            `SELECT
                r.id,
                r.sale_id,
                r.user_id,
                r.refund_number,
                r.total_amount,
                r.reason,
                r.refund_method,
                r.status,
                r.created_at,
                s.invoice_number,
                u.name AS user_name
             FROM refunds r
             INNER JOIN sales s
                ON s.id = r.sale_id
                AND s.store_id = r.store_id
             LEFT JOIN users u
                ON u.id = r.user_id
                AND u.store_id = r.store_id
             WHERE r.store_id = ?
             ORDER BY r.created_at DESC, r.id DESC
             LIMIT 200`,
            [storeId]
        );

        return res.json({
            success: true,
            total: refunds.length,
            data: refunds
        });
    } catch (error) {
        console.error("Get refunds error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Gagal mengambil daftar refund."
        });
    }
}

// ==========================================
// DETAIL REFUND
// ==========================================

async function getRefundById(req, res) {
    try {
        const storeId = normalizeId(req.session?.user?.storeId);
        const refundId = normalizeId(req.params.id);

        if (!storeId || !refundId) {
            return res.status(400).json({
                success: false,
                message: "ID refund atau toko tidak valid."
            });
        }

        const [refunds] = await db.execute(
            `SELECT
                r.*,
                s.invoice_number,
                u.name AS user_name
             FROM refunds r
             INNER JOIN sales s
                ON s.id = r.sale_id
                AND s.store_id = r.store_id
             LEFT JOIN users u
                ON u.id = r.user_id
                AND u.store_id = r.store_id
             WHERE r.id = ?
                AND r.store_id = ?
             LIMIT 1`,
            [refundId, storeId]
        );

        if (refunds.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Data refund tidak ditemukan."
            });
        }

        const [details] = await db.execute(
            `SELECT
                rd.id,
                rd.sale_detail_id,
                rd.product_id,
                rd.product_name,
                rd.quantity,
                rd.unit_price,
                rd.discount_amount,
                rd.tax_amount,
                rd.subtotal
             FROM refund_details rd
             INNER JOIN refunds r
                ON r.id = rd.refund_id
             WHERE rd.refund_id = ?
                AND r.store_id = ?
             ORDER BY rd.id ASC`,
            [refundId, storeId]
        );

        return res.json({
            success: true,
            data: {
                ...refunds[0],
                items: details
            }
        });
    } catch (error) {
        console.error("Get refund detail error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Gagal mengambil detail refund."
        });
    }
}

// ==========================================
// MEMBUAT REFUND
// ==========================================

async function createRefund(req, res) {
    let connection;
    let transactionStarted = false;

    try {
        const storeId = normalizeId(req.session?.user?.storeId);
        const userId = normalizeId(req.session?.user?.id);

        if (!storeId || !userId) {
            throw httpError(
                401,
                "Sesi pengguna tidak valid. Silakan login kembali."
            );
        }

        const body = req.body || {};

        const saleId = normalizeId(
            body.saleId ?? body.sale_id
        );

        const items = normalizeRefundItems(body.items);
        const reason = String(body.reason || "").trim();

        const refundMethod = String(
            body.refundMethod ??
            body.refund_method ??
            "cash"
        ).toLowerCase();

        if (!saleId) {
            throw httpError(
                400,
                "ID transaksi tidak valid."
            );
        }

        if (reason.length > 2000) {
            throw httpError(
                400,
                "Alasan refund maksimal 2000 karakter."
            );
        }

        if (!ALLOWED_REFUND_METHODS.includes(refundMethod)) {
            throw httpError(
                400,
                "Metode refund tidak valid."
            );
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        // Kunci transaksi agar refund bersamaan tidak
        // menggunakan sisa kuantitas yang sama.
        const [sales] = await connection.execute(
            `SELECT
                id,
                store_id,
                invoice_number,
                subtotal,
                discount,
                tax,
                total,
                status
             FROM sales
             WHERE id = ?
                AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [saleId, storeId]
        );

        if (sales.length === 0) {
            throw httpError(
                404,
                "Transaksi tidak ditemukan."
            );
        }

        const sale = sales[0];

        if (sale.status !== "completed") {
            throw httpError(
                400,
                "Hanya transaksi selesai yang dapat direfund."
            );
        }

        const [saleDetails] = await connection.execute(
            `SELECT
                id,
                product_id,
                product_name,
                sku,
                quantity,
                selling_price,
                subtotal
             FROM sale_details
             WHERE sale_id = ?
             ORDER BY id ASC
             FOR UPDATE`,
            [saleId]
        );

        if (saleDetails.length === 0) {
            throw httpError(
                400,
                "Transaksi tidak memiliki detail barang."
            );
        }

        const detailMap = new Map(
            saleDetails.map(detail => [
                String(detail.id),
                detail
            ])
        );

        const {
            refundableMap,
            saleTotalCents
        } = calculateRefundableLines(saleDetails, sale);

        // Mengambil seluruh refund terdahulu yang berhasil.
        const [previousRefunds] = await connection.execute(
            `SELECT
                rd.sale_detail_id,
                COALESCE(SUM(rd.quantity), 0) AS refunded_quantity,
                COALESCE(SUM(rd.discount_amount), 0) AS refunded_discount,
                COALESCE(SUM(rd.tax_amount), 0) AS refunded_tax,
                COALESCE(SUM(rd.subtotal), 0) AS refunded_amount
             FROM refund_details rd
             INNER JOIN refunds r
                ON r.id = rd.refund_id
             WHERE r.sale_id = ?
                AND r.store_id = ?
                AND r.status = 'completed'
             GROUP BY rd.sale_detail_id`,
            [saleId, storeId]
        );

        const previousMap = new Map();
        let previousTotalRefundCents = 0;

        for (const previous of previousRefunds) {
            const detailId = String(previous.sale_detail_id);
            const detail = detailMap.get(detailId);
            const allocation = refundableMap.get(detailId);

            if (!detail || !allocation) {
                throw httpError(
                    400,
                    "Data refund sebelumnya tidak konsisten."
                );
            }

            const refundedUnits = toQuantityUnits(
                previous.refunded_quantity
            );

            const refundedDiscountCents = toCents(
                previous.refunded_discount
            );

            const refundedTaxCents = toCents(
                previous.refunded_tax
            );

            const refundedAmountCents = toCents(
                previous.refunded_amount
            );

            const originalUnits = allocation.originalUnits;

            if (
                refundedUnits <= 0 ||
                refundedUnits > originalUnits
            ) {
                throw httpError(
                    400,
                    "Jumlah refund sebelumnya melebihi batas transaksi."
                );
            }

            const expectedGrossCents = roundProductRatio(
                allocation.lineSubtotalCents,
                refundedUnits,
                originalUnits
            );

            const expectedDiscountCents = roundProductRatio(
                allocation.lineDiscountCents,
                refundedUnits,
                originalUnits
            );

            const expectedTaxCents = roundProductRatio(
                allocation.lineTaxCents,
                refundedUnits,
                originalUnits
            );

            const expectedRefundCents =
                expectedGrossCents -
                expectedDiscountCents +
                expectedTaxCents;

            if (
                refundedDiscountCents !== expectedDiscountCents ||
                refundedTaxCents !== expectedTaxCents ||
                refundedAmountCents !== expectedRefundCents
            ) {
                throw httpError(
                    400,
                    "Rincian refund sebelumnya tidak konsisten. Periksa data refund sebelum melanjutkan."
                );
            }

            previousMap.set(detailId, {
                quantityUnits: refundedUnits,
                discountCents: refundedDiscountCents,
                taxCents: refundedTaxCents,
                amountCents: refundedAmountCents
            });

            previousTotalRefundCents += refundedAmountCents;

            if (!Number.isSafeInteger(previousTotalRefundCents)) {
                throw httpError(
                    400,
                    "Total refund sebelumnya melebihi batas sistem."
                );
            }
        }

        if (previousTotalRefundCents > saleTotalCents) {
            throw httpError(
                400,
                "Total refund sebelumnya melebihi nilai transaksi."
            );
        }

        // ======================================
        // HITUNG NOMINAL REFUND BARU
        // ======================================

        let totalRefundCents = 0;
        const refundLines = [];

        for (const requestedItem of items) {
            const detail = detailMap.get(
                requestedItem.saleDetailId
            );

            if (!detail) {
                throw httpError(
                    400,
                    "Barang tidak ditemukan dalam transaksi tersebut."
                );
            }

            const detailId = String(detail.id);
            const allocation = refundableMap.get(detailId);

            const previous = previousMap.get(detailId) || {
                quantityUnits: 0,
                discountCents: 0,
                taxCents: 0,
                amountCents: 0
            };

            const originalUnits = allocation.originalUnits;

            const remainingUnits =
                originalUnits - previous.quantityUnits;

            if (requestedItem.quantityUnits > remainingUnits) {
                throw httpError(
                    400,
                    `Jumlah refund ${detail.product_name} melebihi sisa barang yang dapat direfund (${fromQuantityUnits(remainingUnits)}).`
                );
            }

            const cumulativeUnits =
                previous.quantityUnits +
                requestedItem.quantityUnits;

            const cumulativeGrossCents = roundProductRatio(
                allocation.lineSubtotalCents,
                cumulativeUnits,
                originalUnits
            );

            const cumulativeDiscountCents = roundProductRatio(
                allocation.lineDiscountCents,
                cumulativeUnits,
                originalUnits
            );

            const cumulativeTaxCents = roundProductRatio(
                allocation.lineTaxCents,
                cumulativeUnits,
                originalUnits
            );

            const currentGrossCents =
                cumulativeGrossCents -
                roundProductRatio(
                    allocation.lineSubtotalCents,
                    previous.quantityUnits,
                    originalUnits
                );

            const currentDiscountCents =
                cumulativeDiscountCents -
                previous.discountCents;

            const currentTaxCents =
                cumulativeTaxCents -
                previous.taxCents;

            const currentRefundCents =
                currentGrossCents -
                currentDiscountCents +
                currentTaxCents;

            if (
                currentGrossCents < 0 ||
                currentDiscountCents < 0 ||
                currentTaxCents < 0 ||
                currentRefundCents < 0 ||
                !Number.isSafeInteger(currentRefundCents)
            ) {
                throw httpError(
                    400,
                    "Hasil perhitungan nominal refund tidak valid."
                );
            }

            refundLines.push({
                detail,
                quantity: requestedItem.quantity,
                quantityUnits: requestedItem.quantityUnits,
                grossCents: currentGrossCents,
                discountCents: currentDiscountCents,
                taxCents: currentTaxCents,
                amountCents: currentRefundCents
            });

            totalRefundCents += currentRefundCents;

            if (!Number.isSafeInteger(totalRefundCents)) {
                throw httpError(
                    400,
                    "Total nominal refund melebihi batas sistem."
                );
            }
        }

        if (totalRefundCents <= 0) {
            throw httpError(
                400,
                "Nominal refund harus lebih dari nol."
            );
        }

        if (
            previousTotalRefundCents + totalRefundCents >
            saleTotalCents
        ) {
            throw httpError(
                400,
                "Total refund akan melebihi nilai transaksi."
            );
        }

        // ======================================
        // SIMPAN DATA REFUND
        // ======================================

        const refundNumber = createRefundNumber();

        const [refundResult] = await connection.execute(
            `INSERT INTO refunds (
                store_id,
                sale_id,
                user_id,
                refund_number,
                total_amount,
                reason,
                refund_method,
                status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 'completed')`,
            [
                storeId,
                saleId,
                userId,
                refundNumber,
                fromCents(totalRefundCents),
                reason || null,
                refundMethod
            ]
        );

        const refundId = String(refundResult.insertId);

        if (!normalizeId(refundId)) {
            throw httpError(
                500,
                "ID refund yang dihasilkan database tidak valid."
            );
        }

        // ======================================
        // SIMPAN DETAIL DAN KEMBALIKAN STOK
        // ======================================

        for (const line of refundLines) {
            const detail = line.detail;

            const productId = detail.product_id
                ? normalizeId(detail.product_id)
                : null;

            const unitPrice = toCents(detail.selling_price);

            if (
                productId === null &&
                detail.product_id !== null
            ) {
                throw httpError(
                    400,
                    `ID produk ${detail.product_name} tidak valid.`
                );
            }

            await connection.execute(
                `INSERT INTO refund_details (
                    refund_id,
                    sale_detail_id,
                    product_id,
                    product_name,
                    quantity,
                    unit_price,
                    discount_amount,
                    tax_amount,
                    subtotal
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    refundId,
                    String(detail.id),
                    productId,
                    detail.product_name,
                    line.quantity,
                    fromCents(unitPrice),
                    fromCents(line.discountCents),
                    fromCents(line.taxCents),
                    fromCents(line.amountCents)
                ]
            );

            // Kembalikan stok hanya jika produk masih tersedia.
            if (productId !== null) {
                const [products] = await connection.execute(
                    `SELECT id, stock
                     FROM products
                     WHERE id = ?
                        AND store_id = ?
                     LIMIT 1
                     FOR UPDATE`,
                    [productId, storeId]
                );

                if (products.length === 0) {
                    throw httpError(
                        409,
                        `Produk ${detail.product_name} tidak ditemukan. Refund dibatalkan agar stok tetap konsisten.`
                    );
                }

                const stockBeforeUnits = toQuantityUnits(
                    products[0].stock
                );

                const stockAfterUnits =
                    stockBeforeUnits + line.quantityUnits;

                if (
                    !Number.isSafeInteger(stockAfterUnits) ||
                    stockAfterUnits > MAX_STOCK_UNITS
                ) {
                    throw httpError(
                        400,
                        "Jumlah stok melebihi batas maksimum database."
                    );
                }

                const stockBefore =
                    fromQuantityUnits(stockBeforeUnits);

                const stockAfter =
                    fromQuantityUnits(stockAfterUnits);

                await connection.execute(
                    `UPDATE products
                     SET stock = ?
                     WHERE id = ?
                        AND store_id = ?`,
                    [stockAfter, productId, storeId]
                );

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
                     ) VALUES (?, ?, ?, 'in', ?, ?, ?, 'refund', ?, ?)`,
                    [
                        storeId,
                        productId,
                        userId,
                        line.quantity,
                        stockBefore,
                        stockAfter,
                        refundId,
                        `Pengembalian stok dari refund ${refundNumber}`
                    ]
                );
            }
        }

        // ======================================
        // PERIKSA STATUS REFUND TRANSAKSI
        // ======================================

        const [refundStatusRows] = await connection.execute(
            `SELECT
                sd.id,
                sd.quantity,
                COALESCE(
                    SUM(
                        CASE
                            WHEN r.status = 'completed' THEN rd.quantity
                            ELSE 0
                        END
                    ),
                    0
                ) AS refunded_quantity
             FROM sale_details sd
             LEFT JOIN refund_details rd
                ON rd.sale_detail_id = sd.id
             LEFT JOIN refunds r
                ON r.id = rd.refund_id
                AND r.sale_id = sd.sale_id
                AND r.store_id = ?
             WHERE sd.sale_id = ?
             GROUP BY sd.id, sd.quantity`,
            [storeId, saleId]
        );

        const fullyRefunded =
            refundStatusRows.length > 0 &&
            refundStatusRows.every(row => {
                const refundedUnits = toQuantityUnits(
                    row.refunded_quantity
                );

                const originalUnits = toQuantityUnits(
                    row.quantity
                );

                if (refundedUnits > originalUnits) {
                    throw httpError(
                        400,
                        "Jumlah refund melebihi jumlah barang yang terjual."
                    );
                }

                return refundedUnits === originalUnits;
            });

        if (fullyRefunded) {
            await connection.execute(
                `UPDATE sales
                 SET status = 'refunded'
                 WHERE id = ?
                    AND store_id = ?`,
                [saleId, storeId]
            );

            await connection.execute(
                `UPDATE payments
                 SET status = 'refunded'
                 WHERE sale_id = ?
                    AND status = 'paid'`,
                [saleId]
            );
        }

        // ======================================
        // COMMIT TRANSAKSI
        // ======================================

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: fullyRefunded
                ? "Refund berhasil. Seluruh barang sudah direfund."
                : "Refund sebagian berhasil diproses.",
            data: {
                refundId,
                refundNumber,
                saleId,
                invoiceNumber: sale.invoice_number,
                totalAmount: fromCents(totalRefundCents),
                refundMethod,
                status: "completed",
                fullyRefunded
            }
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    "Refund rollback error:",
                    rollbackError
                );
            }
        }

        console.error("Create refund error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Terjadi kesalahan saat memproses refund."
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
}

module.exports = {
    getRefunds,
    getRefundById,
    createRefund
};
