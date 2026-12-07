
"use strict";

const express = require("express");
const multer = require("multer");

const router = express.Router();

const { requireAuth, requireRole } = require("../middleware/auth");
const uploadProduct = require("../middleware/uploadProduct");

const {
    getProducts,
    createProduct,
    updateProduct,
    deleteProduct
} = require("../controllers/productController");

// ==========================================
// HANDLE PRODUCT IMAGE UPLOAD
// ==========================================

function handleProductUpload(req, res, next) {
    uploadProduct.single("image")(req, res, error => {
        if (!error) {
            return next();
        }

        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(400).json({
                    success: false,
                    message: "Ukuran gambar maksimal 5 MB."
                });
            }

            if (error.code === "LIMIT_FILE_COUNT") {
                return res.status(400).json({
                    success: false,
                    message: "Hanya satu gambar yang dapat diunggah."
                });
            }

            return res.status(400).json({
                success: false,
                message: "Upload gambar tidak dapat diproses."
            });
        }

        return res.status(400).json({
            success: false,
            message: error.message || "Gagal mengunggah gambar."
        });
    });
}

// ==========================================
// AUTHENTICATION
// ==========================================

router.use(requireAuth);

// ==========================================
// PRODUCT ROUTES
// ==========================================

// Get all products
router.get("/", getProducts);

// Create product
router.post(
    "/",
    requireRole("admin"),
    handleProductUpload,
    createProduct
);

// Update product
router.put(
    "/:id",
    requireRole("admin"),
    handleProductUpload,
    updateProduct
);

// Delete product
router.delete(
    "/:id",
    requireRole("admin"),
    deleteProduct
);

module.exports = router;
