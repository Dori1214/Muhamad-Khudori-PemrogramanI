
"use strict";

require("dotenv").config();

const bcrypt = require("bcrypt");
const db = require("./config/database");

async function seedDatabase() {
    let connection;
    let transactionStarted = false;

    try {
        // 1. Validasi konfigurasi
        const requiredVariables = [
            "STORE_NAME",
            "STORE_SLUG",
            "ADMIN_NAME",
            "ADMIN_EMAIL",
            "ADMIN_PASSWORD"
        ];

        for (const variable of requiredVariables) {
            if (!process.env[variable]?.trim()) {
                throw new Error(
                    `Konfigurasi ${variable} belum tersedia di file .env`
                );
            }
        }

        const storeName = process.env.STORE_NAME.trim();
        const storeSlug = process.env.STORE_SLUG.trim();
        const adminName = process.env.ADMIN_NAME.trim();
        const adminEmail = process.env.ADMIN_EMAIL.trim().toLowerCase();
        const adminPassword = process.env.ADMIN_PASSWORD;

        if (storeName.length > 150 || storeSlug.length > 180) {
            throw new Error("Nama atau slug toko terlalu panjang.");
        }

        if (adminName.length > 150 || adminEmail.length > 150) {
            throw new Error("Nama atau email Admin terlalu panjang.");
        }

        if (adminPassword.length < 12) {
            throw new Error(
                "Password Admin minimal harus 12 karakter."
            );
        }

        if (Buffer.byteLength(adminPassword, "utf8") > 72) {
            throw new Error(
                "Password Admin tidak boleh melebihi 72 byte."
            );
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        // 2. Periksa atau buat toko
        const [stores] = await connection.execute(
            `SELECT id
             FROM stores
             WHERE slug = ?
             LIMIT 1
             FOR UPDATE`,
            [storeSlug]
        );

        let storeId;

        if (stores.length > 0) {
            storeId = String(stores[0].id);
            console.log("Toko sudah tersedia.");
        } else {
            const [storeResult] = await connection.execute(
                `INSERT INTO stores (name, slug)
                 VALUES (?, ?)`,
                [storeName, storeSlug]
            );

            storeId = String(storeResult.insertId);
            console.log("Toko berhasil dibuat.");
        }

        // 3. Periksa akun Admin
        const [users] = await connection.execute(
            `SELECT id, store_id
             FROM users
             WHERE email = ?
             LIMIT 1
             FOR UPDATE`,
            [adminEmail]
        );

        if (users.length > 0) {
            if (String(users[0].store_id) !== storeId) {
                throw new Error(
                    "Email Admin sudah digunakan oleh toko lain."
                );
            }

            console.log("Akun Admin sudah tersedia.");
        } else {
            const hashedPassword = await bcrypt.hash(
                adminPassword,
                12
            );

            await connection.execute(
                `INSERT INTO users
                    (store_id, name, email, password, role)
                 VALUES (?, ?, ?, ?, 'admin')`,
                [
                    storeId,
                    adminName,
                    adminEmail,
                    hashedPassword
                ]
            );

            console.log("Akun Admin berhasil dibuat.");
        }

        // 4. Buat pengaturan toko jika belum tersedia
        await connection.execute(
            `INSERT INTO store_settings (store_id)
             VALUES (?)
             ON DUPLICATE KEY UPDATE store_id = store_id`,
            [storeId]
        );

        // 5. Simpan seluruh perubahan
        await connection.commit();
        transactionStarted = false;

        console.log("--------------------------------");
        console.log("SEED DATABASE BERHASIL");
        console.log("--------------------------------");
        console.log("Nama toko:", storeName);
        console.log("Email Admin:", adminEmail);
        console.log("Role: admin");
        console.log("--------------------------------");

    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    "Rollback seed gagal:",
                    rollbackError.message
                );
            }
        }

        console.error("Seed database gagal:", error.message);
        process.exitCode = 1;

    } finally {
        if (connection) {
            connection.release();
        }

        try {
            await db.end();
        } catch (closeError) {
            console.error(
                "Gagal menutup koneksi database:",
                closeError.message
            );

            process.exitCode = 1;
        }
    }
}

seedDatabase();
