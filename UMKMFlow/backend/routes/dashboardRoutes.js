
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
    getDashboard
} = require("../controllers/dashboardController");

// ==========================================
// DASHBOARD ROUTES
// ==========================================

// Dashboard hanya dapat diakses setelah login.
router.get(
    "/",
    requireAuth,
    getDashboard
);

// ==========================================
// EXPORT
// ==========================================

module.exports = router;
