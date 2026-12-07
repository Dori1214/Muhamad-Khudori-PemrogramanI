
"use strict";

require("dotenv").config();

const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session);

// ==========================================
// VALIDASI KONFIGURASI
// ==========================================

const sessionSecret = process.env.SESSION_SECRET || "";

if (Buffer.byteLength(sessionSecret, "utf8") < 32) {
    throw new Error(
        "SESSION_SECRET wajib memiliki minimal 32 byte."
    );
}

const requiredConfig = [
    "DB_HOST",
    "DB_USER",
    "DB_NAME"
];

for (const key of requiredConfig) {
    if (!process.env[key]) {
        throw new Error(
            `Konfigurasi ${key} belum diisi.`
        );
    }
}

const isProduction = process.env.NODE_ENV === "production";
const sessionDuration = 2 * 60 * 60 * 1000;

// ==========================================
// MYSQL SESSION STORE
// ==========================================

const sessionStore = new MySQLStore({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME,

    clearExpired: true,
    checkExpirationInterval: 15 * 60 * 1000,
    expiration: sessionDuration,

    createDatabaseTable: true,

    schema: {
        tableName: "sessions"
    }
});

// ==========================================
// SESSION MIDDLEWARE
// ==========================================

const sessionMiddleware = session({
    name: "umkmflow.sid",

    secret: sessionSecret,

    store: sessionStore,

    resave: false,
    saveUninitialized: false,
    rolling: true,

    cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        maxAge: sessionDuration,
        path: "/"
    }
});

module.exports = sessionMiddleware;
