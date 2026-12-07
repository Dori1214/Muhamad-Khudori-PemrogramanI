
"use strict";

require("dotenv").config();

const mysql = require("mysql2/promise");

const requiredConfig = [
    "DB_HOST",
    "DB_USER",
    "DB_NAME"
];

for (const key of requiredConfig) {
    if (!process.env[key]) {
        throw new Error(`Konfigurasi ${key} belum diisi.`);
    }
}

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME,

    waitForConnections: true,
    connectionLimit: 10,
    maxIdle: 10,
    idleTimeout: 60000,
    queueLimit: 0,

    enableKeepAlive: true,
    keepAliveInitialDelay: 0,

    // Penanganan BIGINT agar tidak kehilangan presisi
    supportBigNumbers: true,
    bigNumberStrings: true
});

module.exports = pool;
