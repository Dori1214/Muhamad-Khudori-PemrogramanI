
"use strict";

const multer = require("multer");
const path = require("path");
const fs = require("fs");

const uploadDirectory = path.join(
    __dirname,
    "../uploads/products"
);

// Pastikan folder upload tersedia.
fs.mkdirSync(uploadDirectory, { recursive: true });

const storage = multer.diskStorage({
    destination: (req, file, callback) => {
        callback(null, uploadDirectory);
    },

    filename: (req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        const filename = `product-${Date.now()}-${require("crypto").randomBytes(8).toString("hex")}${extension}`;

        callback(null, filename);
    }
});

const fileFilter = (req, file, callback) => {
    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
        return callback(
            new Error("Format gambar harus JPG, PNG, atau WEBP.")
        );
    }

    callback(null, true);
};

const uploadProduct = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    }
});

module.exports = uploadProduct;
