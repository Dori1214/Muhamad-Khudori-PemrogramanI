
"use strict";

const db = require("../config/database");

// ==========================================
// KONSTANTA
// ==========================================

const SESSION_COOKIE_NAME = "umkmflow.sid";
const MAX_BIGINT = 18446744073709551615n;

const ALLOWED_ROLES = ["admin", "kasir"];

// ==========================================
// HELPER
// ==========================================

function isValidId(value) {
    if (typeof value === "string") {
        if (!/^\d+$/.test(value)) {
            return false;
        }

        try {
            const id = BigInt(value);

            return id > 0n && id <= MAX_BIGINT;
        } catch {
            return false;
        }
    }

    return (
        typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value > 0
    );
}

function sendUnauthorized(res, message) {
    return res.status(401).json({
        success: false,
        message
    });
}

function destroyInvalidSession(req, res) {
    const clearCookie = () => {
        res.clearCookie(SESSION_COOKIE_NAME, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });
    };

    if (!req.session) {
        clearCookie();

        return sendUnauthorized(
            res,
            "Sesi tidak valid. Silakan login kembali."
        );
    }

    return req.session.destroy((error) => {
        if (error) {
            console.error("Session destroy error:", error);
        }

        clearCookie();

        return sendUnauthorized(
            res,
            "Akun tidak aktif atau tidak ditemukan. Silakan login kembali."
        );
    });
}

// ==========================================
// AUTENTIKASI PENGGUNA
// ==========================================

async function requireAuth(req, res, next) {
    try {
        if (!req.session || !req.session.user) {
            return sendUnauthorized(
                res,
                "Silakan login terlebih dahulu."
            );
        }

        const sessionUser = req.session.user;

        if (
            !isValidId(sessionUser.id) ||
            !isValidId(sessionUser.storeId)
        ) {
            return destroyInvalidSession(req, res);
        }

        const [users] = await db.execute(
            `SELECT
                id,
                store_id,
                name,
                email,
                role,
                is_active
             FROM users
             WHERE id = ?
               AND store_id = ?
             LIMIT 1`,
            [
                String(sessionUser.id),
                String(sessionUser.storeId)
            ]
        );

        if (
            users.length === 0 ||
            Number(users[0].is_active) !== 1 ||
            !ALLOWED_ROLES.includes(users[0].role)
        ) {
            return destroyInvalidSession(req, res);
        }

        const user = users[0];

        // Perbarui data session berdasarkan database.
        req.session.user = {
            id: String(user.id),
            storeId: String(user.store_id),
            name: user.name,
            email: user.email,
            role: user.role
        };

        // Data pengguna untuk middleware berikutnya.
        req.user = req.session.user;

        return next();

    } catch (error) {
        console.error("Authentication middleware error:", error);

        return res.status(500).json({
            success: false,
            message: "Gagal memverifikasi sesi pengguna."
        });
    }
}

// ==========================================
// PEMERIKSAAN HAK AKSES
// ==========================================

function requireRole(...allowedRoles) {
    return (req, res, next) => {

        // Pastikan requireAuth sudah dijalankan.
        if (!req.user || !req.session?.user) {
            return sendUnauthorized(
                res,
                "Silakan login terlebih dahulu."
            );
        }

        // Pastikan role yang diminta valid.
        if (
            allowedRoles.length === 0 ||
            !allowedRoles.every(role =>
                ALLOWED_ROLES.includes(role)
            )
        ) {
            return res.status(403).json({
                success: false,
                message: "Konfigurasi hak akses tidak valid."
            });
        }

        // Periksa hak akses pengguna.
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Anda tidak memiliki hak akses."
            });
        }

        return next();
    };
}

// ==========================================
// EXPORT
// ==========================================

module.exports = {
    requireAuth,
    requireRole
};
