
"use strict";

const express = require("express");
const bcrypt = require("bcrypt");
const rateLimit = require("express-rate-limit");

const db = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// ==========================================
// KONSTANTA
// ==========================================

const SESSION_COOKIE_NAME = "umkmflow.sid";
const MAX_PASSWORD_BYTES = 72;
const MAX_EMAIL_LENGTH = 150;
const ALLOWED_ROLES = ["admin", "kasir"];

// ==========================================
// HELPER
// ==========================================

function clearSessionCookie(res) {
    res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/"
    });
}

function isValidBody(body) {
    return (
        body !== null &&
        typeof body === "object" &&
        !Array.isArray(body)
    );
}

function isValidEmail(email) {
    return (
        typeof email === "string" &&
        email.length <= MAX_EMAIL_LENGTH &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    );
}

// ==========================================
// PEMBATASAN PERCOBAAN LOGIN
// ==========================================

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Terlalu banyak percobaan login. Silakan coba lagi nanti."
    }
});

// ==========================================
// POST /api/auth/login
// ==========================================

router.post("/login", loginLimiter, async (req, res) => {
    try {
        if (!isValidBody(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Format data login tidak valid."
            });
        }

        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            !email.trim() ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message: "Email dan password wajib diisi."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        if (
            !isValidEmail(normalizedEmail) ||
            Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
        ) {
            return res.status(400).json({
                success: false,
                message: "Email atau password tidak valid."
            });
        }

        // ======================================
        // CARI PENGGUNA
        // ======================================

        const [users] = await db.execute(
            `SELECT
                id,
                store_id,
                name,
                email,
                password,
                role,
                is_active
             FROM users
             WHERE email = ?
             LIMIT 1`,
            [normalizedEmail]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Email atau password salah."
            });
        }

        const user = users[0];

        // ======================================
        // VERIFIKASI PASSWORD DAN STATUS
        // ======================================

        const passwordMatch = await bcrypt.compare(
            password,
            user.password
        );

        if (
            !passwordMatch ||
            Number(user.is_active) !== 1
        ) {
            return res.status(401).json({
                success: false,
                message: "Email atau password salah, atau akun tidak aktif."
            });
        }

        // ======================================
        // VALIDASI ROLE
        // ======================================

        const normalizedRole =
            String(user.role || "").trim().toLowerCase();

        if (!ALLOWED_ROLES.includes(normalizedRole)) {
            return res.status(401).json({
                success: false,
                message: "Email atau password salah, atau akun tidak aktif."
            });
        }

        // ======================================
        // VALIDASI SESSION
        // ======================================

        if (!req.session) {
            return res.status(500).json({
                success: false,
                message: "Layanan session tidak tersedia."
            });
        }

        // ======================================
        // REGENERASI SESSION
        // MENCEGAH SESSION FIXATION
        // ======================================

        req.session.regenerate((error) => {
            if (error) {
                console.error("Session regenerate error:", error);

                clearSessionCookie(res);

                return res.status(500).json({
                    success: false,
                    message: "Gagal membuat sesi login."
                });
            }

            req.session.user = {
                id: String(user.id),
                storeId: String(user.store_id),
                name: user.name,
                email: user.email,
                role: normalizedRole
            };

            // ==================================
            // SIMPAN SESSION
            // ==================================

            req.session.save((saveError) => {
                if (saveError) {
                    console.error("Session save error:", saveError);

                    return req.session.destroy((destroyError) => {
                        if (destroyError) {
                            console.error(
                                "Session cleanup error:",
                                destroyError
                            );
                        }

                        clearSessionCookie(res);

                        return res.status(500).json({
                            success: false,
                            message: "Gagal menyimpan sesi login."
                        });
                    });
                }

                return res.status(200).json({
                    success: true,
                    message: "Login berhasil.",
                    user: {
                        id: String(user.id),
                        name: user.name,
                        email: user.email,
                        role: normalizedRole
                    }
                });
            });
        });
    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "Terjadi kesalahan saat login."
        });
    }
});

// ==========================================
// GET /api/auth/me
// ==========================================

router.get("/me", requireAuth, (req, res) => {
    const user = req.session?.user;

    if (!user) {
        return res.status(401).json({
            success: false,
            message: "Sesi pengguna tidak valid."
        });
    }

    return res.status(200).json({
        success: true,
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role
        }
    });
});

// ==========================================
// POST /api/auth/logout
// ==========================================

router.post("/logout", (req, res) => {
    if (!req.session) {
        clearSessionCookie(res);

        return res.status(200).json({
            success: true,
            message: "Logout berhasil."
        });
    }

    req.session.destroy((error) => {
        if (error) {
            console.error("Logout error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal logout."
            });
        }

        clearSessionCookie(res);

        return res.status(200).json({
            success: true,
            message: "Logout berhasil."
        });
    });
});

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
