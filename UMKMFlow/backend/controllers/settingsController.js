
"use strict";

const db = require("../config/database");

// ==========================================
// KONSTANTA DAN VALIDASI
// ==========================================

const MAX_BIGINT = 18446744073709551615n;

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function isValidId(value) {
    if (value === undefined || value === null) {
        return false;
    }

    if (
        typeof value === "number" &&
        !Number.isSafeInteger(value)
    ) {
        return false;
    }

    const text = String(value).trim();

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

function isValidBody(body) {
    return (
        body !== null &&
        typeof body === "object" &&
        !Array.isArray(body)
    );
}

function getStoreId(req) {
    const storeId = req.session?.user?.storeId;

    if (!isValidId(storeId)) {
        throw httpError(401, "Sesi pengguna tidak valid.");
    }

    return String(storeId);
}

// ==========================================
// VALIDASI LOGO
// ==========================================

function validateLogo(value) {
    if (
        typeof value !== "string" ||
        value.length > 255
    ) {
        throw httpError(400, "Alamat logo tidak valid.");
    }

    const logo = value.trim();

    if (!logo) {
        return null;
    }

    // Path lokal hanya boleh berada di dalam /uploads/.
    const isLocalPath =
        /^\/uploads\/[a-zA-Z0-9._/-]+$/.test(logo);

    if (isLocalPath) {
        const segments = logo.split("/");

        const hasInvalidSegment = segments.some(
            (segment, index) =>
                index > 1 &&
                (
                    !segment ||
                    segment === "." ||
                    segment === ".."
                )
        );

        if (!hasInvalidSegment) {
            return logo;
        }
    }

    // URL eksternal hanya HTTP atau HTTPS.
    try {
        const parsedUrl = new URL(logo);

        if (
            ["http:", "https:"].includes(parsedUrl.protocol) &&
            parsedUrl.hostname &&
            !parsedUrl.username &&
            !parsedUrl.password
        ) {
            return logo;
        }
    } catch {
        // URL tidak valid.
    }

    throw httpError(
        400,
        "Logo harus berupa path /uploads atau URL HTTP/HTTPS."
    );
}

// ==========================================
// MENGAMBIL PENGATURAN TOKO
// ==========================================

async function getStoreSettings(req, res) {
    try {
        const storeId = getStoreId(req);

        const [rows] = await db.execute(
            `SELECT
                ss.store_id,
                s.name AS store_name,
                ss.store_address,
                ss.store_description,
                ss.logo,
                ss.currency,
                ss.tax_percentage,
                ss.low_stock_notification,
                ss.created_at,
                ss.updated_at
             FROM store_settings ss
             INNER JOIN stores s
                ON s.id = ss.store_id
             WHERE ss.store_id = ?
             LIMIT 1`,
            [storeId]
        );

        if (rows.length === 0) {
            throw httpError(
                404,
                "Pengaturan toko tidak ditemukan."
            );
        }

        return res.status(200).json({
            success: true,
            message: "Pengaturan toko berhasil diambil.",
            data: rows[0]
        });
    } catch (error) {
        console.error("Get Settings Error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Gagal mengambil pengaturan toko."
        });
    }
}

// ==========================================
// MEMPERBARUI PENGATURAN TOKO
// ==========================================

async function updateStoreSettings(req, res) {
    try {
        const storeId = getStoreId(req);

        if (!isValidBody(req.body)) {
            throw httpError(
                400,
                "Format data pengaturan tidak valid."
            );
        }

        const body = req.body;
        const updates = [];
        const values = [];

        // ======================================
        // ALAMAT TOKO
        // ======================================

        const address =
            body.store_address ?? body.address;

        if (address !== undefined) {
            if (
                typeof address !== "string" ||
                address.length > 1000
            ) {
                throw httpError(
                    400,
                    "Alamat toko maksimal 1000 karakter."
                );
            }

            updates.push("store_address = ?");
            values.push(address.trim() || null);
        }

        // ======================================
        // DESKRIPSI TOKO
        // ======================================

        const description =
            body.description ?? body.store_description;

        if (description !== undefined) {
            if (
                typeof description !== "string" ||
                description.length > 5000
            ) {
                throw httpError(
                    400,
                    "Deskripsi toko maksimal 5000 karakter."
                );
            }

            updates.push("store_description = ?");
            values.push(description.trim() || null);
        }

        // ======================================
        // LOGO TOKO
        // ======================================

        if (body.logo !== undefined) {
            updates.push("logo = ?");
            values.push(validateLogo(body.logo));
        }

        // ======================================
        // MATA UANG
        // ======================================

        if (body.currency !== undefined) {
            if (typeof body.currency !== "string") {
                throw httpError(
                    400,
                    "Kode mata uang tidak valid."
                );
            }

            const currency =
                body.currency.trim().toUpperCase();

            if (!/^[A-Z]{3,10}$/.test(currency)) {
                throw httpError(
                    400,
                    "Kode mata uang harus terdiri dari 3 sampai 10 huruf."
                );
            }

            updates.push("currency = ?");
            values.push(currency);
        }

        // ======================================
        // PERSENTASE PAJAK
        // DECIMAL(5,2)
        // ======================================

        if (body.tax_percentage !== undefined) {
            const taxValue = body.tax_percentage;

            if (
                typeof taxValue !== "string" &&
                typeof taxValue !== "number"
            ) {
                throw httpError(
                    400,
                    "Persentase pajak tidak valid."
                );
            }

            const taxText = String(taxValue).trim();

            if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(taxText)) {
                throw httpError(
                    400,
                    "Persentase pajak maksimal dua angka desimal."
                );
            }

            const tax = Number(taxText);

            if (
                !Number.isFinite(tax) ||
                tax < 0 ||
                tax > 100
            ) {
                throw httpError(
                    400,
                    "Persentase pajak harus antara 0 sampai 100."
                );
            }

            updates.push("tax_percentage = ?");
            values.push(tax.toFixed(2));
        }

        // ======================================
        // NOTIFIKASI STOK RENDAH
        // ======================================

        if (body.low_stock_notification !== undefined) {
            const notification =
                body.low_stock_notification;

            if (
                notification !== true &&
                notification !== false &&
                notification !== 1 &&
                notification !== 0
            ) {
                throw httpError(
                    400,
                    "Pengaturan notifikasi stok tidak valid."
                );
            }

            updates.push("low_stock_notification = ?");

            values.push(
                notification === true ||
                notification === 1
                    ? 1
                    : 0
            );
        }

        // ======================================
        // VALIDASI PEMBARUAN
        // ======================================

        if (updates.length === 0) {
            throw httpError(
                400,
                "Tidak ada pengaturan yang dikirim."
            );
        }

        // ======================================
        // PERIKSA PENGATURAN TOKO
        // ======================================

        const [existing] = await db.execute(
            `SELECT store_id
             FROM store_settings
             WHERE store_id = ?
             LIMIT 1`,
            [storeId]
        );

        if (existing.length === 0) {
            throw httpError(
                404,
                "Pengaturan toko tidak ditemukan."
            );
        }

        // ======================================
        // UPDATE DATABASE
        // ======================================

        values.push(storeId);

        await db.execute(
            `UPDATE store_settings
             SET ${updates.join(", ")}
             WHERE store_id = ?`,
            values
        );

        // ======================================
        // AMBIL DATA TERBARU
        // ======================================

        const [updated] = await db.execute(
            `SELECT
                ss.store_id,
                s.name AS store_name,
                ss.store_address,
                ss.store_description,
                ss.logo,
                ss.currency,
                ss.tax_percentage,
                ss.low_stock_notification,
                ss.created_at,
                ss.updated_at
             FROM store_settings ss
             INNER JOIN stores s
                ON s.id = ss.store_id
             WHERE ss.store_id = ?
             LIMIT 1`,
            [storeId]
        );

        if (updated.length === 0) {
            throw httpError(
                404,
                "Pengaturan toko tidak ditemukan setelah diperbarui."
            );
        }

        return res.status(200).json({
            success: true,
            message: "Pengaturan toko berhasil diperbarui.",
            data: updated[0]
        });
    } catch (error) {
        console.error("Update Settings Error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Gagal memperbarui pengaturan toko."
        });
    }
}

// ==========================================
// MENGAMBIL INFORMASI TOKO UNTUK STRUK
// ==========================================

async function getReceiptSettings(req, res) {
    try {
        const storeId = getStoreId(req);

        const [rows] = await db.execute(
            `SELECT
                s.name AS store_name,
                ss.store_address,
                ss.store_description,
                ss.currency
             FROM store_settings ss
             INNER JOIN stores s
                ON s.id = ss.store_id
             WHERE ss.store_id = ?
             LIMIT 1`,
            [storeId]
        );

        if (rows.length === 0) {
            throw httpError(
                404,
                "Informasi toko tidak ditemukan."
            );
        }

        return res.status(200).json({
            success: true,
            message: "Informasi struk berhasil diambil.",
            data: rows[0]
        });
    } catch (error) {
        console.error("Get Receipt Settings Error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Gagal mengambil informasi struk."
        });
    }
}

// ==========================================
// EXPORT
// ==========================================

module.exports = {
    getStoreSettings,
    updateStoreSettings,
    getReceiptSettings
};
