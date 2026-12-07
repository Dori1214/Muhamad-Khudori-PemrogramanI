
"use strict";

const express = require("express");
const router = express.Router();

// ==========================================
// MIDDLEWARE
// ==========================================

const {
    requireAuth,
    requireRole
} = require("../middleware/auth");

// ==========================================
// CONTROLLERS
// ==========================================

const {
    getTickets,
    getTicketById,
    createTicket,
    replyTicket,
    updateTicketStatus
} = require("../controllers/supportController");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint wajib login.
router.use(requireAuth);

// ==========================================
// SUPPORT TICKET ROUTES
// ==========================================

// Admin dan Kasir.
router.get("/", getTickets);
router.get("/:id", getTicketById);
router.post("/", createTicket);

// Khusus Admin.
router.post(
    "/:id/reply",
    requireRole("admin"),
    replyTicket
);

router.patch(
    "/:id/status",
    requireRole("admin"),
    updateTicketStatus
);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
