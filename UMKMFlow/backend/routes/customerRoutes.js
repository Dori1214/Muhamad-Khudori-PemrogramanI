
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
    getCustomers,
    createCustomer,
    updateCustomer,
    deleteCustomer
} = require("../controllers/customerController");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint pelanggan wajib login.
router.use(requireAuth);

// ==========================================
// CUSTOMER ROUTES
// ==========================================

// Admin dan Kasir dapat melihat pelanggan.
router.get("/", getCustomers);

// Admin dan Kasir dapat menambahkan pelanggan.
router.post("/", createCustomer);

// Admin dan Kasir dapat mengedit pelanggan.
router.put("/:id", updateCustomer);

// Hanya Admin yang dapat menghapus pelanggan.
router.delete(
    "/:id",
    requireRole("admin"),
    deleteCustomer
);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
