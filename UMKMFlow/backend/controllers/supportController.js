
"use strict";

const db = require("../config/database");

// ==================================================
// KONSTANTA
// ==================================================

const MAX_BIGINT = 18446744073709551615n;

const ALLOWED_CATEGORIES = [
    "Bug / Error",
    "Masalah Transaksi",
    "Masalah Stok",
    "Akun dan Pengguna",
    "Permintaan Fitur",
    "Lainnya"
];

const ALLOWED_PRIORITIES = [
    "Rendah",
    "Normal",
    "Tinggi",
    "Mendesak"
];

const ALLOWED_STATUSES = [
    "Menunggu",
    "Diproses",
    "Menunggu Balasan Pelapor",
    "Selesai",
    "Ditolak"
];

// ==================================================
// HELPER
// ==================================================

function createHttpError(status, message) {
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

function isValidId(value) {
    if (value === undefined || value === null) {
        return false;
    }

    const id = String(value).trim();

    if (!/^[1-9]\d*$/.test(id)) {
        return false;
    }

    try {
        return BigInt(id) <= MAX_BIGINT;
    } catch {
        return false;
    }
}

function getUserContext(req) {
    const user = req.user;

    if (
        !user ||
        !isValidId(user.id) ||
        !isValidId(user.storeId) ||
        !["admin", "kasir"].includes(
        String(user.role || "").toLowerCase()
    )) {
        throw createHttpError(
            401,
            "Sesi pengguna tidak valid."
        );
    }

    return {
        userId: String(user.id),
        storeId: String(user.storeId),
        role: String(user.role).toLowerCase()
    };
}

function validateTicketId(value) {
    return isValidId(value)
        ? String(value).trim()
        : null;
}

function handleControllerError(error, res, next) {
    if (error.status) {
        return res.status(error.status).json({
            success: false,
            message: error.message
        });
    }

    return next(error);
}

// ==================================================
// VALIDASI LAPORAN
// ==================================================

function validateTicket(body = {}) {
    if (!isValidBody(body)) {
        return {
            valid: false,
            message: "Format data laporan tidak valid."
        };
    }
    
    const fields = [
        "subject",
        "category",
        "priority",
        "message"
    ];

    for (const field of fields) {
        if (
            body[field] !== undefined &&
            body[field] !== null &&
            typeof body[field] !== "string"
        ) {
            return {
                valid: false,
                message: `Format ${field} tidak valid.`
            };
        }
    }

    const subject = String(body.subject ?? "").trim();
    const category = String(
        body.category ?? "Lainnya"
    ).trim();

    const priority = String(
        body.priority ?? "Normal"
    ).trim();

    const message = String(body.message ?? "").trim();

    if (!subject) {
        return {
            valid: false,
            message: "Judul laporan wajib diisi."
        };
    }

    if (subject.length > 200) {
        return {
            valid: false,
            message: "Judul laporan maksimal 200 karakter."
        };
    }

    if (!ALLOWED_CATEGORIES.includes(category)) {
        return {
            valid: false,
            message: "Kategori laporan tidak valid."
        };
    }

    if (!ALLOWED_PRIORITIES.includes(priority)) {
        return {
            valid: false,
            message: "Prioritas laporan tidak valid."
        };
    }

    if (!message) {
        return {
            valid: false,
            message: "Deskripsi laporan wajib diisi."
        };
    }

    if (message.length > 5000) {
        return {
            valid: false,
            message: "Deskripsi laporan maksimal 5000 karakter."
        };
    }

    return {
        valid: true,
        data: {
            subject,
            category,
            priority,
            message
        }
    };
}

// ==================================================
// VALIDASI BALASAN ADMIN
// ==================================================

function validateAdminResponse(body = {}) {
    if (
        body.response === undefined ||
        typeof body.response !== "string"
    ) {
        return {
            valid: false,
            message: "Balasan Admin wajib diisi."
        };
    }

    const response = body.response.trim();

    if (!response) {
        return {
            valid: false,
            message: "Balasan Admin tidak boleh kosong."
        };
    }

    if (response.length > 5000) {
        return {
            valid: false,
            message: "Balasan maksimal 5000 karakter."
        };
    }

    return {
        valid: true,
        data: response
    };
}

// ==================================================
// VALIDASI STATUS
// ==================================================

function validateStatus(body = {}) {
    if (
        body.status === undefined ||
        typeof body.status !== "string"
    ) {
        return {
            valid: false,
            message: "Status laporan wajib diisi."
        };
    }

    const status = body.status.trim();

    if (!ALLOWED_STATUSES.includes(status)) {
        return {
            valid: false,
            message: "Status laporan tidak valid."
        };
    }

    return {
        valid: true,
        data: status
    };
}

// ==================================================
// HELPER AKSES LAPORAN
// ==================================================

function buildTicketAccess(role, userId) {
    if (role === "admin") {
        return {
            condition: "",
            params: []
        };
    }

    return {
        condition: " AND user_id = ?",
        params: [userId]
    };
}

// ==================================================
// GET ALL TICKETS
// ==================================================

async function getTickets(req, res, next) {
    try {
        const {
            userId,
            storeId,
            role
        } = getUserContext(req);

        const search = String(
            req.query.search ?? ""
        ).trim();

        const status = String(
            req.query.status ?? ""
        ).trim();

        if (search.length > 100) {
            throw createHttpError(
                400,
                "Kata pencarian maksimal 100 karakter."
            );
        }

        if (
            status &&
            !ALLOWED_STATUSES.includes(status)
        ) {
            throw createHttpError(
                400,
                "Filter status tidak valid."
            );
        }

        const conditions = [
            "t.store_id = ?"
        ];

        const params = [storeId];

        if (role === "kasir") {
            conditions.push("t.user_id = ?");
            params.push(userId);
        }

        if (status) {
            conditions.push("t.status = ?");
            params.push(status);
        }

        if (search) {
            conditions.push(`(
                t.subject LIKE ?
                OR t.message LIKE ?
                OR t.category LIKE ?
            )`);

            const keyword = `%${search}%`;

            params.push(
                keyword,
                keyword,
                keyword
            );
        }

        const [tickets] = await db.execute(
            `SELECT
                t.id,
                t.user_id,
                t.subject,
                t.category,
                t.priority,
                t.message,
                t.status,
                t.admin_response,
                t.responded_by,
                t.responded_at,
                t.created_at,
                t.updated_at,
                u.name AS reporter_name,
                u.role AS reporter_role,
                responder.name AS responder_name
             FROM support_tickets t
             INNER JOIN users u
                ON u.id = t.user_id
             LEFT JOIN users responder
                ON responder.id = t.responded_by
             WHERE ${conditions.join(" AND ")}
             ORDER BY
                t.created_at DESC,
                t.id DESC`,
            params
        );

        return res.status(200).json({
            success: true,
            message: "Data laporan bantuan berhasil diambil.",
            total: tickets.length,
            data: tickets
        });

    } catch (error) {
        return handleControllerError(error, res, next);
    }
}

// ==================================================
// GET TICKET DETAIL
// ==================================================

async function getTicketById(req, res, next) {
    try {
        const {
            userId,
            storeId,
            role
        } = getUserContext(req);

        const ticketId = validateTicketId(
            req.params.id
        );

        if (!ticketId) {
            throw createHttpError(
                400,
                "ID laporan tidak valid."
            );
        }

        const access = buildTicketAccess(
            role,
            userId
        );

        const [tickets] = await db.execute(
            `SELECT
                t.id,
                t.user_id,
                t.subject,
                t.category,
                t.priority,
                t.message,
                t.status,
                t.admin_response,
                t.responded_by,
                t.responded_at,
                t.created_at,
                t.updated_at,
                u.name AS reporter_name,
                u.role AS reporter_role,
                responder.name AS responder_name
             FROM support_tickets t
             INNER JOIN users u
                ON u.id = t.user_id
             LEFT JOIN users responder
                ON responder.id = t.responded_by
             WHERE t.id = ?
               AND t.store_id = ?
               ${access.condition}
             LIMIT 1`,
            [
                ticketId,
                storeId,
                ...access.params
            ]
        );

        if (tickets.length === 0) {
            throw createHttpError(
                404,
                "Laporan bantuan tidak ditemukan."
            );
        }

        return res.status(200).json({
            success: true,
            message: "Detail laporan berhasil diambil.",
            data: tickets[0]
        });

    } catch (error) {
        return handleControllerError(error, res, next);
    }
}

// ==================================================
// CREATE TICKET
// ==================================================

async function createTicket(req, res, next) {
    try {
        const {
            userId,
            storeId
        } = getUserContext(req);

        const validation = validateTicket(req.body);

        if (!validation.valid) {
            throw createHttpError(
                400,
                validation.message
            );
        }

        const {
            subject,
            category,
            priority,
            message
        } = validation.data;

        const [result] = await db.execute(
            `INSERT INTO support_tickets (
                store_id,
                user_id,
                subject,
                category,
                priority,
                message
             ) VALUES (?, ?, ?, ?, ?, ?)`,
            [
                storeId,
                userId,
                subject,
                category,
                priority,
                message
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Laporan bantuan berhasil dikirim.",
            data: {
                id: String(result.insertId),
                subject,
                category,
                priority,
                message,
                status: "Menunggu"
            }
        });

    } catch (error) {
        return handleControllerError(error, res, next);
    }
}

// ==================================================
// REPLY TICKET
// ==================================================

async function replyTicket(req, res, next) {
    try {
        const {
            userId,
            storeId
        } = getUserContext(req);

        const ticketId = validateTicketId(
            req.params.id
        );

        if (!ticketId) {
            throw createHttpError(
                400,
                "ID laporan tidak valid."
            );
        }

        const validation = validateAdminResponse(
            req.body
        );

        if (!validation.valid) {
            throw createHttpError(
                400,
                validation.message
            );
        }

        const response = validation.data;

        const [result] = await db.execute(
            `UPDATE support_tickets
             SET
                admin_response = ?,
                responded_by = ?,
                responded_at = CURRENT_TIMESTAMP,
                status = 'Menunggu Balasan Pelapor'
             WHERE id = ?
               AND store_id = ?
             LIMIT 1`,
            [
                response,
                userId,
                ticketId,
                storeId
            ]
        );

        if (result.affectedRows === 0) {
            const [tickets] = await db.execute(
                `SELECT id
                 FROM support_tickets
                 WHERE id = ?
                   AND store_id = ?
                 LIMIT 1`,
                [ticketId, storeId]
            );

            if (tickets.length === 0) {
                throw createHttpError(
                    404,
                    "Laporan bantuan tidak ditemukan."
                );
            }
        }

        return res.status(200).json({
            success: true,
            message: "Balasan Admin berhasil disimpan."
        });

    } catch (error) {
        return handleControllerError(error, res, next);
    }
}

// ==================================================
// UPDATE TICKET STATUS
// ==================================================

async function updateTicketStatus(req, res, next) {
    try {
        const {
            storeId
        } = getUserContext(req);

        const ticketId = validateTicketId(
            req.params.id
        );

        if (!ticketId) {
            throw createHttpError(
                400,
                "ID laporan tidak valid."
            );
        }

        const validation = validateStatus(req.body);

        if (!validation.valid) {
            throw createHttpError(
                400,
                validation.message
            );
        }

        const status = validation.data;

        const [result] = await db.execute(
            `UPDATE support_tickets
             SET status = ?
             WHERE id = ?
               AND store_id = ?
             LIMIT 1`,
            [
                status,
                ticketId,
                storeId
            ]
        );

        if (result.affectedRows === 0) {
            const [tickets] = await db.execute(
                `SELECT id, status
                 FROM support_tickets
                 WHERE id = ?
                   AND store_id = ?
                 LIMIT 1`,
                [ticketId, storeId]
            );

            if (tickets.length === 0) {
                throw createHttpError(
                    404,
                    "Laporan bantuan tidak ditemukan."
                );
            }

            if (tickets[0].status !== status) {
                throw createHttpError(
                    409,
                    "Status laporan gagal diperbarui."
                );
            }
        }

        return res.status(200).json({
            success: true,
            message: "Status laporan berhasil diperbarui.",
            data: {
                id: ticketId,
                status
            }
        });

    } catch (error) {
        return handleControllerError(error, res, next);
    }
}

// ==================================================
// EXPORT
// ==================================================

module.exports = {
    getTickets,
    getTicketById,
    createTicket,
    replyTicket,
    updateTicketStatus
};
