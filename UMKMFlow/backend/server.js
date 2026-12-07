
"use strict";

require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const path = require("path");

const sessionMiddleware = require("./config/session");
const { requireAuth } = require("./middleware/auth");

// ==========================================
// ROUTES
// ==========================================

const authRoutes = require("./routes/auth");
const productRoutes = require("./routes/productRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const stockRoutes = require("./routes/stockRoutes");
const salesRoutes = require("./routes/salesRoutes");
const customerRoutes = require("./routes/customerRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const reportRoutes = require("./routes/reportRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const refundRoutes = require("./routes/refundRoutes");
const userRoutes = require("./routes/userRoutes");
const supportRoutes = require("./routes/supportRoutes");

// ==========================================
// KONFIGURASI SERVER
// ==========================================

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const frontendPath = path.resolve(
    __dirname,
    "../frontend"
);

const uploadsPath = path.join(__dirname, "uploads", "products");

app.use(
    "/uploads/products",
    express.static(uploadsPath, {
        index: false,
        dotfiles: "deny"
    })
);

const isProduction = process.env.NODE_ENV === "production";

// Aktifkan hanya jika aplikasi berada di belakang proxy tepercaya.
// Isi TRUST_PROXY_HOPS sesuai jumlah proxy pada infrastruktur.
if (process.env.TRUST_PROXY_HOPS !== undefined) {
    const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS);

    if (
        !Number.isInteger(trustProxyHops) ||
        trustProxyHops < 0
    ) {
        throw new Error(
            "TRUST_PROXY_HOPS harus berupa bilangan bulat >= 0."
        );
    }

    app.set("trust proxy", trustProxyHops);
}

// ==========================================
// SECURITY
// ==========================================

app.disable("x-powered-by");

app.use(
    helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: [
                    "'self'",
                    "https://cdn.jsdelivr.net"
                ],
                styleSrc: [
                    "'self'",
                    "'unsafe-inline'",
                    "https://fonts.googleapis.com",
                    "https://cdn.jsdelivr.net"
                ],
                fontSrc: [
                    "'self'",
                    "https://fonts.gstatic.com",
                    "https://cdn.jsdelivr.net",
                    "data:"
                ],
                imgSrc: [
                    "'self'",
                    "data:",
                    "https:"
                ],
                connectSrc: ["'self'"],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"]
            }
        }
    })
);

// ==========================================
// REQUEST PARSER
// ==========================================

app.use(express.json({
    limit: "1mb"
}));

app.use(express.urlencoded({
    extended: true,
    limit: "1mb"
}));

// ==========================================
// SESSION
// ==========================================

app.use(sessionMiddleware);

// ==========================================
// HALAMAN LOGIN
// ==========================================

app.get("/login.html", (req, res) => {
    if (req.session?.user) {
        return res.redirect("/");
    }

    return res.sendFile(
        path.join(frontendPath, "login.html")
    );
});

// ==========================================
// HALAMAN DASHBOARD
// ==========================================

app.get("/", requireAuth, (req, res) => {
    return res.sendFile(
        path.join(frontendPath, "index.html")
    );
});

// ==========================================
// PERLINDUNGAN HALAMAN HTML
// ==========================================

app.use((req, res, next) => {
    const requestedPath = req.path.toLowerCase();

    if (
        requestedPath.endsWith(".html") &&
        requestedPath !== "/login.html"
    ) {
        return requireAuth(req, res, next);
    }

    return next();
});

// ==========================================
// API AUTENTIKASI
// ==========================================

app.use("/api/auth", authRoutes);

// ==========================================
// API APLIKASI
// ==========================================

app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/stock", stockRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/refunds", refundRoutes);
app.use("/api/users", userRoutes);
app.use("/api/support", supportRoutes);

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {
    const response = {
        success: true,
        message: "UMKMFlow API berjalan dengan baik."
    };

    if (!isProduction) {
        response.application = process.env.APP_NAME || "UMKMFlow";
        response.environment = process.env.NODE_ENV || "development";
        response.timestamp = new Date().toISOString();
    }

    return res.status(200).json(response);
});

// ==========================================
// STATIC FILES
// ==========================================

app.use(express.static(frontendPath, {
    index: false,
    dotfiles: "deny"
}));

// ==========================================
// 404 HANDLER
// ==========================================

app.use((req, res) => {
    return res.status(404).json({
        success: false,
        message: "Halaman atau endpoint tidak ditemukan."
    });
});

// ==========================================
// ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    console.error("Server Error:", err);

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Format JSON tidak valid."
        });
    }

    if (err.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "Ukuran request terlalu besar."
        });
    }

    const status = Number(err.status);

    if (
        Number.isInteger(status) &&
        status >= 400 &&
        status < 500
    ) {
        return res.status(status).json({
            success: false,
            message: "Request tidak dapat diproses."
        });
    }

    return res.status(500).json({
        success: false,
        message: "Terjadi kesalahan pada server."
    });
});

// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
    console.log("------------------------------------");
    console.log("          UMKMFLOW SERVER");
    console.log("------------------------------------");
    console.log(`Server berjalan di: http://localhost:${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
    console.log("------------------------------------");
});
