
"use strict";

const bcrypt = require("bcrypt");
const db = require("../config/database");

// ==========================================
// HELPER
// ==========================================

function sendError(res, statusCode, message) {
    return res.status(statusCode).json({
        success: false,
        message
    });
}

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function isValidBody(body) {
    return (
        body !== null &&
        typeof body === "object" &&
        !Array.isArray(body)
    );
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Validasi BIGINT UNSIGNED tanpa konversi Number.
function isValidId(id) {
    if (
        typeof id !== "string" ||
        !/^[1-9]\d*$/.test(id) ||
        id.length > 20
    ) {
        return false;
    }

    try {
        return (
            BigInt(id) > 0n &&
            BigInt(id) <= 18446744073709551615n
        );
    } catch {
        return false;
    }
}

function parseActiveStatus(value) {
    return (
        value === true ||
        value === 1 ||
        value === "1" ||
        value === "true"
    );
}

// Password minimal 12 karakter dan maksimal 72 byte untuk bcrypt.
function isValidPassword(password) {
    return (
        typeof password === "string" &&
        password.length >= 12 &&
        Buffer.byteLength(password, "utf8") <= 72
    );
}

function getSessionUser(req) {
    const id = String(req.session?.user?.id ?? "");
    const storeId = String(req.session?.user?.storeId ?? "");

    if (!isValidId(id) || !isValidId(storeId)) {
        throw httpError(
            401,
            "Sesi pengguna tidak valid. Silakan login kembali."
        );
    }

    return { id, storeId };
}

async function lockStore(connection, storeId) {
    const [rows] = await connection.execute(
        `SELECT id
         FROM stores
         WHERE id = ?
         FOR UPDATE`,
        [storeId]
    );

    if (rows.length === 0) {
        throw httpError(404, "Toko tidak ditemukan.");
    }
}

async function hasOtherActiveAdmin(
    connection,
    storeId,
    excludedUserId
) {
    const [rows] = await connection.execute(
        `SELECT COUNT(*) AS total
         FROM users
         WHERE store_id = ?
           AND role = 'admin'
           AND is_active = 1
           AND id != ?`,
        [storeId, excludedUserId]
    );

    return Number(rows[0]?.total || 0) > 0;
}

// Menghapus seluruh sesi milik pengguna.
async function deleteUserSessions(connection, userId) {
    await connection.execute(
        `DELETE FROM sessions
         WHERE JSON_UNQUOTE(
             JSON_EXTRACT(
                 CASE
                     WHEN JSON_VALID(data) THEN data
                     ELSE '{}'
                 END,
                 '$.user.id'
             )
         ) = ?`,
        [String(userId)]
    );
}

async function rollbackQuietly(connection, started) {
    if (!started || !connection) return;

    try {
        await connection.rollback();
    } catch (error) {
        console.error("Rollback error:", error);
    }
}

// ==========================================
// GET USERS
// ==========================================

async function getUsers(req, res) {
    try {
        const { storeId } = getSessionUser(req);

        const [users] = await db.execute(
            `SELECT
                id,
                name,
                email,
                role,
                is_active,
                created_at,
                updated_at
             FROM users
             WHERE store_id = ?
             ORDER BY created_at DESC`,
            [storeId]
        );

        return res.status(200).json({
            success: true,
            data: users
        });

    } catch (error) {
        console.error("Get users error:", error);

        return sendError(
            res,
            error.status || 500,
            error.status
                ? error.message
                : "Gagal mengambil data pengguna."
        );
    }
}

// ==========================================
// CREATE USER
// ==========================================

async function createUser(req, res) {
    try {
        const { storeId } = getSessionUser(req);

        if (!isValidBody(req.body)) {
            return sendError(
                res,
                400,
                "Format data pengguna tidak valid."
            );
        }

        const {
            name,
            email,
            password,
            role
        } = req.body;

        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string" ||
            typeof role !== "string"
        ) {
            return sendError(
                res,
                400,
                "Nama, email, password, dan role wajib diisi."
            );
        }

        const cleanName = name.trim();
        const cleanEmail = email.trim().toLowerCase();

        if (
            cleanName.length < 2 ||
            cleanName.length > 150
        ) {
            return sendError(
                res,
                400,
                "Nama harus terdiri dari 2 sampai 150 karakter."
            );
        }

        if (
            cleanEmail.length > 150 ||
            !isValidEmail(cleanEmail)
        ) {
            return sendError(
                res,
                400,
                "Format email tidak valid."
            );
        }

        if (!isValidPassword(password)) {
            return sendError(
                res,
                400,
                "Password minimal 12 karakter dan maksimal 72 byte."
            );
        }

        if (!["admin", "kasir"].includes(role)) {
            return sendError(
                res,
                400,
                "Role tidak valid."
            );
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const [result] = await db.execute(
            `INSERT INTO users
                (store_id, name, email, password, role, is_active)
             VALUES (?, ?, ?, ?, ?, 1)`,
            [
                storeId,
                cleanName,
                cleanEmail,
                hashedPassword,
                role
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Pengguna berhasil ditambahkan.",
            data: {
                id: String(result.insertId),
                name: cleanName,
                email: cleanEmail,
                role,
                is_active: 1
            }
        });

    } catch (error) {
        console.error("Create user error:", error);

        if (error.code === "ER_DUP_ENTRY") {
            return sendError(
                res,
                409,
                "Email sudah digunakan."
            );
        }

        return sendError(
            res,
            error.status || 500,
            error.status
                ? error.message
                : "Gagal menambahkan pengguna."
        );
    }
}

// ==========================================
// UPDATE USER
// ==========================================

async function updateUser(req, res) {
    let connection;
    let transactionStarted = false;

    try {
        const {
            id: currentUserId,
            storeId
        } = getSessionUser(req);

        const userId = req.params.id;

        if (!isValidId(userId)) {
            return sendError(
                res,
                400,
                "ID pengguna tidak valid."
            );
        }

        if (!isValidBody(req.body)) {
            return sendError(
                res,
                400,
                "Format data pengguna tidak valid."
            );
        }

        const {
            name,
            email,
            role,
            isActive
        } = req.body;

        if (
            name === undefined &&
            email === undefined &&
            role === undefined &&
            isActive === undefined
        ) {
            return sendError(
                res,
                400,
                "Tidak ada data yang diperbarui."
            );
        }

        if (
            name !== undefined &&
            (
                typeof name !== "string" ||
                name.trim().length < 2 ||
                name.trim().length > 150
            )
        ) {
            return sendError(
                res,
                400,
                "Nama harus terdiri dari 2 sampai 150 karakter."
            );
        }

        let cleanEmail;

        if (email !== undefined) {
            if (typeof email !== "string") {
                return sendError(
                    res,
                    400,
                    "Email tidak valid."
                );
            }

            cleanEmail = email.trim().toLowerCase();

            if (
                cleanEmail.length > 150 ||
                !isValidEmail(cleanEmail)
            ) {
                return sendError(
                    res,
                    400,
                    "Format email tidak valid."
                );
            }
        }

        if (
            role !== undefined &&
            (
                typeof role !== "string" ||
                !["admin", "kasir"].includes(role)
            )
        ) {
            return sendError(
                res,
                400,
                "Role tidak valid."
            );
        }

        if (
            isActive !== undefined &&
            ![
                true,
                false,
                1,
                0,
                "1",
                "0",
                "true",
                "false"
            ].includes(isActive)
        ) {
            return sendError(
                res,
                400,
                "Status pengguna tidak valid."
            );
        }

        const newIsActive = isActive === undefined
            ? undefined
            : (parseActiveStatus(isActive) ? 1 : 0);

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        // Mengunci toko agar perubahan administrator berjalan berurutan.
        await lockStore(connection, storeId);

        const [users] = await connection.execute(
            `SELECT
                id,
                role,
                is_active
             FROM users
             WHERE id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [userId, storeId]
        );

        if (users.length === 0) {
            await rollbackQuietly(
                connection,
                transactionStarted
            );
            transactionStarted = false;

            return sendError(
                res,
                404,
                "Pengguna tidak ditemukan."
            );
        }

        const target = users[0];

        // Email harus unik secara global.
        if (cleanEmail !== undefined) {
            const [existing] = await connection.execute(
                `SELECT id
                 FROM users
                 WHERE email = ?
                   AND id != ?
                 LIMIT 1`,
                [cleanEmail, userId]
            );

            if (existing.length > 0) {
                await rollbackQuietly(
                    connection,
                    transactionStarted
                );
                transactionStarted = false;

                return sendError(
                    res,
                    409,
                    "Email sudah digunakan pengguna lain."
                );
            }
        }

        const newRole = role === undefined
            ? target.role
            : role;

        const finalActive = newIsActive === undefined
            ? Number(target.is_active)
            : newIsActive;

        // Pengguna tidak boleh mengubah role atau status akunnya sendiri.
        if (
            userId === currentUserId &&
            (
                newRole !== target.role ||
                finalActive !== Number(target.is_active)
            )
        ) {
            await rollbackQuietly(
                connection,
                transactionStarted
            );
            transactionStarted = false;

            return sendError(
                res,
                403,
                "Anda tidak dapat mengubah role atau status akun sendiri."
            );
        }

        // Lindungi administrator terakhir.
        if (
            target.role === "admin" &&
            Number(target.is_active) === 1 &&
            (
                newRole !== "admin" ||
                finalActive === 0
            )
        ) {
            const anotherAdmin = await hasOtherActiveAdmin(
                connection,
                storeId,
                userId
            );

            if (!anotherAdmin) {
                await rollbackQuietly(
                    connection,
                    transactionStarted
                );
                transactionStarted = false;

                return sendError(
                    res,
                    400,
                    "Administrator terakhir tidak dapat dinonaktifkan atau diubah menjadi Kasir."
                );
            }
        }

        const fields = [];
        const values = [];

        if (name !== undefined) {
            fields.push("name = ?");
            values.push(name.trim());
        }

        if (cleanEmail !== undefined) {
            fields.push("email = ?");
            values.push(cleanEmail);
        }

        if (role !== undefined) {
            fields.push("role = ?");
            values.push(role);
        }

        if (newIsActive !== undefined) {
            fields.push("is_active = ?");
            values.push(newIsActive);
        }

        values.push(userId, storeId);

        await connection.execute(
            `UPDATE users
             SET ${fields.join(", ")},
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?
               AND store_id = ?`,
            values
        );

        const roleChanged = newRole !== target.role;

        const statusChanged =
            finalActive !== Number(target.is_active);

        // Cabut sesi jika role atau status pengguna berubah.
        if (roleChanged || statusChanged) {
            await deleteUserSessions(
                connection,
                userId
            );
        }

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Data pengguna berhasil diperbarui."
        });

    } catch (error) {
        await rollbackQuietly(
            connection,
            transactionStarted
        );

        console.error("Update user error:", error);

        if (error.code === "ER_DUP_ENTRY") {
            return sendError(
                res,
                409,
                "Email sudah digunakan."
            );
        }

        return sendError(
            res,
            error.status || 500,
            error.status
                ? error.message
                : "Gagal memperbarui data pengguna."
        );

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==========================================
// RESET USER PASSWORD
// ==========================================

async function resetUserPassword(req, res) {
    let connection;
    let transactionStarted = false;

    try {
        const { storeId } = getSessionUser(req);

        const userId = req.params.id;

        if (!isValidId(userId)) {
            return sendError(
                res,
                400,
                "ID pengguna tidak valid."
            );
        }

        if (!isValidBody(req.body)) {
            return sendError(
                res,
                400,
                "Format data password tidak valid."
            );
        }

        const { password } = req.body;

        if (!isValidPassword(password)) {
            return sendError(
                res,
                400,
                "Password baru minimal 12 karakter dan maksimal 72 byte."
            );
        }

        const hashedPassword = await bcrypt.hash(
            password,
            12
        );

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        const [users] = await connection.execute(
            `SELECT id
             FROM users
             WHERE id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [userId, storeId]
        );

        if (users.length === 0) {
            await rollbackQuietly(
                connection,
                transactionStarted
            );
            transactionStarted = false;

            return sendError(
                res,
                404,
                "Pengguna tidak ditemukan."
            );
        }

        await connection.execute(
            `UPDATE users
             SET password = ?,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?
               AND store_id = ?`,
            [hashedPassword, userId, storeId]
        );

        // Paksa pengguna login kembali di seluruh perangkat/sesi.
        await deleteUserSessions(
            connection,
            userId
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Password berhasil diubah. Pengguna harus login kembali."
        });

    } catch (error) {
        await rollbackQuietly(
            connection,
            transactionStarted
        );

        console.error("Reset password error:", error);

        return sendError(
            res,
            error.status || 500,
            error.status
                ? error.message
                : "Gagal mengubah password pengguna."
        );

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==========================================
// DEACTIVATE USER
// ==========================================

async function deactivateUser(req, res) {
    let connection;
    let transactionStarted = false;

    try {
        const {
            id: currentUserId,
            storeId
        } = getSessionUser(req);

        const userId = req.params.id;

        if (!isValidId(userId)) {
            return sendError(
                res,
                400,
                "ID pengguna tidak valid."
            );
        }

        if (userId === currentUserId) {
            return sendError(
                res,
                403,
                "Anda tidak dapat menonaktifkan akun sendiri."
            );
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        // Mengunci toko untuk mencegah perubahan admin yang bersamaan.
        await lockStore(connection, storeId);

        const [users] = await connection.execute(
            `SELECT
                id,
                role,
                is_active
             FROM users
             WHERE id = ?
               AND store_id = ?
             LIMIT 1
             FOR UPDATE`,
            [userId, storeId]
        );

        if (users.length === 0) {
            await rollbackQuietly(
                connection,
                transactionStarted
            );
            transactionStarted = false;

            return sendError(
                res,
                404,
                "Pengguna tidak ditemukan."
            );
        }

        const target = users[0];

        // Lindungi administrator terakhir.
        if (
            target.role === "admin" &&
            Number(target.is_active) === 1
        ) {
            const anotherAdmin = await hasOtherActiveAdmin(
                connection,
                storeId,
                userId
            );

            if (!anotherAdmin) {
                await rollbackQuietly(
                    connection,
                    transactionStarted
                );
                transactionStarted = false;

                return sendError(
                    res,
                    400,
                    "Administrator terakhir tidak dapat dinonaktifkan."
                );
            }
        }

        await connection.execute(
            `UPDATE users
             SET is_active = 0,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?
               AND store_id = ?`,
            [userId, storeId]
        );

        // Hapus seluruh sesi pengguna yang dinonaktifkan.
        await deleteUserSessions(
            connection,
            userId
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            success: true,
            message: "Pengguna berhasil dinonaktifkan."
        });

    } catch (error) {
        await rollbackQuietly(
            connection,
            transactionStarted
        );

        console.error("Deactivate user error:", error);

        return sendError(
            res,
            error.status || 500,
            error.status
                ? error.message
                : "Gagal menonaktifkan pengguna."
        );

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// ==========================================
// EXPORT
// ==========================================

module.exports = {
    getUsers,
    createUser,
    updateUser,
    resetUserPassword,
    deactivateUser
};
