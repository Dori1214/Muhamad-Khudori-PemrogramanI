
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
    getRefunds,
    getRefundById,
    createRefund
} = require("../controllers/refundController");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint refund wajib login.
router.use(requireAuth);

// ==========================================
// REFUND ROUTES
// ==========================================

// Hanya Admin yang dapat melihat daftar refund.
router.get(
    "/",
    requireRole("admin"),
    getRefunds
);

// Hanya Admin yang dapat melihat detail refund.
router.get(
    "/:id",
    requireRole("admin"),
    getRefundById
);

// Hanya Admin yang dapat memproses refund.
router.post(
    "/",
    requireRole("admin"),
    createRefund
);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
