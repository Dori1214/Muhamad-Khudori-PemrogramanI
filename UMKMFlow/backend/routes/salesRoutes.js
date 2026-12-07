
"use strict";

const express = require("express");
const router = express.Router();

// ==========================================
// MIDDLEWARE
// ==========================================

const {
    requireAuth
} = require("../middleware/auth");

// ==========================================
// CONTROLLERS
// ==========================================

const {
    createSale,
    getSales,
    getSaleDetail,
    getSaleDetailByInvoice
} = require("../controllers/salesController");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint transaksi wajib login.
router.use(requireAuth);

// ==========================================
// SALES ROUTES
// ==========================================

// Melihat daftar transaksi.
router.get("/", getSales);

// Mencari detail transaksi berdasarkan nomor invoice.
// Harus diletakkan sebelum route /:id.
router.get(
    "/by-invoice/:invoiceNumber",
    getSaleDetailByInvoice
);

// Melihat detail transaksi berdasarkan ID.
router.get("/:id", getSaleDetail);

// Membuat transaksi baru.
router.post("/", createSale);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
