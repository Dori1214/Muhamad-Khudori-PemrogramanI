"use strict";

const express = require("express");
const router = express.Router();

const {
    requireAuth,
    requireRole
} = require("../middleware/auth");

const {
    getStoreSettings,
    updateStoreSettings,
    getReceiptSettings
} = require("../controllers/settingsController");

// Informasi khusus struk: Admin dan Kasir.
router.get(
    "/receipt",
    requireAuth,
    getReceiptSettings
);

// Pengaturan lengkap: hanya Admin.
router.get(
    "/",
    requireAuth,
    requireRole("admin"),
    getStoreSettings
);

// Mengubah pengaturan: hanya Admin.
router.put(
    "/",
    requireAuth,
    requireRole("admin"),
    updateStoreSettings
);

module.exports = router;