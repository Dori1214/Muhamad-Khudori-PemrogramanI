
"use strict";

const express = require("express");
const router = express.Router();

// ==========================================
// CONTROLLERS
// ==========================================

const {
    getUsers,
    createUser,
    updateUser,
    resetUserPassword,
    deactivateUser
} = require("../controllers/userController");

// ==========================================
// MIDDLEWARE
// ==========================================

const {
    requireAuth,
    requireRole
} = require("../middleware/auth");

// ==========================================
// ACCESS CONTROL
// ==========================================

// Semua endpoint hanya dapat diakses Admin
// yang sudah memiliki sesi login valid.
router.use(requireAuth);
router.use(requireRole("admin"));

// ==========================================
// USER ROUTES
// ==========================================

// Mengambil seluruh pengguna dalam toko.
router.get("/", getUsers);

// Menambahkan pengguna baru.
router.post("/", createUser);

// Memperbarui data pengguna.
router.put("/:id", updateUser);

// Mengatur ulang password pengguna.
router.patch("/:id/password", resetUserPassword);

// Menonaktifkan akun pengguna.
router.patch("/:id/deactivate", deactivateUser);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
