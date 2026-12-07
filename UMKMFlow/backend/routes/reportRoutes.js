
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
    getSalesReport,
    getRefundReport,
    exportSalesExcel,
    exportSalesPDF
} = require("../controllers/reportController");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint laporan wajib login dan hanya Admin.
router.use(
    requireAuth,
    requireRole("admin")
);

// ==========================================
// SALES REPORT ROUTES
// ==========================================

// Melihat laporan penjualan.
router.get("/sales", getSalesReport);

// Mengunduh laporan Excel.
router.get("/sales/excel", exportSalesExcel);

// Mengunduh laporan PDF.
router.get("/sales/pdf", exportSalesPDF);

// ==========================================
// REFUND REPORT ROUTES
// ==========================================

// Melihat laporan refund berdasarkan tanggal refund.
router.get("/refunds", getRefundReport);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
