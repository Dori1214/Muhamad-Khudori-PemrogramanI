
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
    getCategories,
    createCategory,
    updateCategory,
    deleteCategory
} = require("../controllers/categoryController");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint kategori wajib login.
router.use(requireAuth);

// ==========================================
// CATEGORY ROUTES
// ==========================================

// Admin dan Kasir dapat melihat kategori.
router.get("/", getCategories);

// Hanya Admin yang dapat mengelola kategori.
router.post(
    "/",
    requireRole("admin"),
    createCategory
);

router.put(
    "/:id",
    requireRole("admin"),
    updateCategory
);

router.delete(
    "/:id",
    requireRole("admin"),
    deleteCategory
);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
