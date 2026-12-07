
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
    getStockMovements,
    updateStock
} = require("../controllers/stockController");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint stok wajib login.
router.use(requireAuth);

// ==========================================
// STOCK ROUTES
// ==========================================

// Admin dan Kasir dapat melihat riwayat stok.
router.get(
    "/movements",
    getStockMovements
);

// Hanya Admin yang dapat melakukan penyesuaian stok.
router.post(
    "/adjustment",
    requireRole("admin"),
    updateStock
);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
