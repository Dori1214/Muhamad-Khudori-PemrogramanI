require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const db = require("./db");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const uploadsDir = path.join(__dirname, "uploads");

fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (req, file, callback) => {
        callback(null, uploadsDir);
    },
    filename: (req, file, callback) => {
        const extension = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp"
        }[file.mimetype];

        callback(null, `${crypto.randomUUID()}${extension}`);
    }
});

const imageUpload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, callback) => {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            return callback(
                new Error("Format gambar harus JPG, PNG, atau WebP.")
            );
        }

        callback(null, true);
    }
});

if (!process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.startsWith("ganti_dengan_")) {
    throw new Error("Isi SESSION_SECRET di file .env terlebih dahulu.");
}

app.use(session({
    name: "lensaku.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        maxAge: 2 * 60 * 60 * 1000
    }
}));

function requireAdmin(req, res, next) {
    if (!req.session.adminId) {
        return res.status(401).json({
            success: false,
            message: "Silakan login sebagai admin."
        });
    }

    next();
}


app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Tes koneksi database
app.get('/api/status', async (req, res) => {
    try {
        await db.query('SELECT 1');
        res.json({
            success: true,
            message: 'Database Lensaku terhubung!'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Mengambil data produk
app.get('/api/products', async (req, res) => {
    try {
        const [products] = await db.query(
            'SELECT * FROM products ORDER BY id ASC'
        );

        res.json({
            success: true,
            data: products
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});



app.post("/api/orders", async (req, res) => {
    const {
        customerName,
        startDate,
        endDate,
        note = "",
        items
    } = req.body;

    const validDate = (value) => {
        if (
            typeof value !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(value)
        ) {
            return false;
        }

        const date = new Date(`${value}T00:00:00Z`);

        return !Number.isNaN(date.getTime()) &&
            date.toISOString().slice(0, 10) === value;
    };

    if (
        typeof customerName !== "string" ||
        !customerName.trim() ||
        customerName.trim().length > 150
    ) {
        return res.status(400).json({
            success: false,
            message: "Nama pelanggan wajib diisi."
        });
    }

    if (
        !validDate(startDate) ||
        !validDate(endDate) ||
        endDate <= startDate
    ) {
        return res.status(400).json({
            success: false,
            message: "Tanggal selesai harus setelah tanggal mulai."
        });
    }

    if (
        !Array.isArray(items) ||
        items.length === 0 ||
        items.length > 100
    ) {
        return res.status(400).json({
            success: false,
            message: "Daftar barang sewa tidak valid."
        });
    }

    if (
        typeof note !== "string" ||
        note.length > 2000
    ) {
        return res.status(400).json({
            success: false,
            message: "Catatan terlalu panjang atau tidak valid."
        });
    }

    const normalizedItems = [];
    const seenIds = new Set();

    for (const item of items) {
        const productId = Number(item?.productId);
        const quantity = Number(item?.quantity);

        if (
            !Number.isSafeInteger(productId) ||
            productId <= 0 ||
            !Number.isSafeInteger(quantity) ||
            quantity < 1 ||
            quantity > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "ID produk atau jumlah barang tidak valid."
            });
        }

        if (seenIds.has(productId)) {
            return res.status(400).json({
                success: false,
                message: "Produk tidak boleh dikirim berulang."
            });
        }

        seenIds.add(productId);
        normalizedItems.push({ productId, quantity });
    }

    const rentalDays = (
        Date.parse(`${endDate}T00:00:00Z`) -
        Date.parse(`${startDate}T00:00:00Z`)
    ) / 86400000;

    if (!Number.isSafeInteger(rentalDays) || rentalDays < 1) {
        return res.status(400).json({
            success: false,
            message: "Durasi sewa tidak valid."
        });
    }

    let connection;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const ids = normalizedItems
            .map((item) => item.productId)
            .sort((a, b) => a - b);

        const placeholders = ids.map(() => "?").join(",");

        // Kunci baris produk agar pesanan bersamaan
        // tidak sama-sama melewati pemeriksaan stok.
        const [products] = await connection.query(
            `SELECT id, name, price, stock
             FROM products
             WHERE id IN (${placeholders})
             ORDER BY id
             FOR UPDATE`,
            ids
        );

        if (products.length !== normalizedItems.length) {
            const error = new Error("Ada produk yang tidak ditemukan.");
            error.statusCode = 400;
            throw error;
        }

        const productMap = new Map(
            products.map((product) => [
                Number(product.id),
                product
            ])
        );

        const orderItems = [];
        let subtotalPerDay = 0;

        for (const item of normalizedItems) {
            const product = productMap.get(item.productId);
            const price = Number(product.price);
            const stock = Number(product.stock);

            if (
                !Number.isSafeInteger(price) ||
                price < 0 ||
                !Number.isSafeInteger(stock) ||
                stock < 0
            ) {
                throw new Error(
                    "Harga atau stok produk tidak valid. Periksa data produk."
                );
            }

            // Hitung jumlah unit yang telah dipesan
            // pada periode yang saling bertumpang tindih.
            const [reservationRows] = await connection.execute(
                `SELECT COALESCE(SUM(oi.quantity), 0) AS reserved
                 FROM order_items oi
                 INNER JOIN orders o ON o.id = oi.order_id
                 WHERE oi.product_id = ?
                   AND o.status <> 'Dibatalkan'
                   AND o.start_date < ?
                   AND o.end_date > ?`,
                [item.productId, endDate, startDate]
            );

            const reserved = Number(reservationRows[0].reserved);
            const availableStock = Math.max(0, stock - reserved);

            if (item.quantity > availableStock) {
                const error = new Error(
                    `Stok ${product.name} tidak mencukupi. ` +
                    `Tersedia ${availableStock} unit untuk tanggal yang dipilih.`
                );

                error.code = "INSUFFICIENT_STOCK";
                throw error;
            }

            const lineSubtotal = price * item.quantity;

            if (!Number.isSafeInteger(lineSubtotal)) {
                throw new Error("Subtotal produk terlalu besar.");
            }

            subtotalPerDay += lineSubtotal;

            orderItems.push({
                productId: item.productId,
                productName: product.name,
                price,
                quantity: item.quantity,
                subtotal: lineSubtotal
            });
        }

        const totalEstimate = subtotalPerDay * rentalDays;

        if (
            !Number.isSafeInteger(subtotalPerDay) ||
            !Number.isSafeInteger(totalEstimate)
        ) {
            throw new Error("Total pesanan terlalu besar.");
        }

        const [orderResult] = await connection.execute(
            `INSERT INTO orders
             (customer_name, start_date, end_date, rental_days,
              note, subtotal_per_day, total_estimate)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                customerName.trim(),
                startDate,
                endDate,
                rentalDays,
                note.trim(),
                subtotalPerDay,
                totalEstimate
            ]
        );

        for (const item of orderItems) {
            await connection.execute(
                `INSERT INTO order_items
                 (order_id, product_id, product_name,
                  price_per_day, quantity, subtotal)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    orderResult.insertId,
                    item.productId,
                    item.productName,
                    item.price,
                    item.quantity,
                    item.subtotal
                ]
            );
        }

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: "Pesanan berhasil disimpan.",
            data: {
                orderId: orderResult.insertId,
                rentalDays,
                subtotalPerDay,
                totalEstimate,
                status: "Menunggu Konfirmasi"
            }
        });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    "Rollback gagal:",
                    rollbackError.message
                );
            }
        }

        if (error.code === "INSUFFICIENT_STOCK") {
            return res.status(409).json({
                success: false,
                message: error.message
            });
        }

        console.error("Gagal menyimpan pesanan:", error.message);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode === 400
                ? error.message
                : "Pesanan gagal disimpan ke database."
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});


app.post("/api/admin/login", async (req, res) => {
    try {
        const { username, password } = req.body;

        if (
            typeof username !== "string" ||
            typeof password !== "string" ||
            !username.trim() ||
            !password ||
            username.length > 50 ||
            password.length > 200
        ) {
            return res.status(400).json({
                success: false,
                message: "Username dan password wajib diisi."
            });
        }

        const [admins] = await db.execute(
            "SELECT id, username, password_hash FROM admins WHERE username = ?",
            [username.trim()]
        );

        if (
            admins.length === 0 ||
            !(await bcrypt.compare(password, admins[0].password_hash))
        ) {
            return res.status(401).json({
                success: false,
                message: "Username atau password salah."
            });
        }

        req.session.regenerate((error) => {
            if (error) {
                return res.status(500).json({
                    success: false,
                    message: "Gagal membuat sesi login."
                });
            }

            req.session.adminId = admins[0].id;
            req.session.adminUsername = admins[0].username;

            req.session.save((saveError) => {
                if (saveError) {
                    return res.status(500).json({
                        success: false,
                        message: "Gagal menyimpan sesi login."
                    });
                }

                res.json({
                    success: true,
                    message: "Login berhasil.",
                    username: admins[0].username
                });
            });
        });
    } catch (error) {
        console.error("Login admin gagal:", error.message);

        res.status(500).json({
            success: false,
            message: "Terjadi kesalahan pada server."
        });
    }
});

app.get("/api/admin/session", requireAdmin, (req, res) => {
    res.json({
        success: true,
        username: req.session.adminUsername
    });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                success: false,
                message: "Gagal logout."
            });
        }

        res.clearCookie("lensaku.sid", {
            httpOnly: true,
            sameSite: "lax",
            secure: false
        });

        res.json({
            success: true,
            message: "Logout berhasil."
        });
    });
});


app.get("/api/admin/orders", requireAdmin, async (req, res) => {
    try {
        const [orders] = await db.query(
            "SELECT * FROM orders ORDER BY created_at DESC"
        );

        const [items] = await db.query(
            "SELECT * FROM order_items ORDER BY order_id DESC"
        );

        const result = orders.map((order) => ({
            ...order,
            items: items.filter(
                (item) => item.order_id === order.id
            )
        }));

        res.json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error("Gagal mengambil pesanan:", error.message);

        res.status(500).json({
            success: false,
            message: "Gagal mengambil data pesanan."
        });
    }
});

app.patch(
    "/api/admin/orders/:id/status",
    requireAdmin,
    async (req, res) => {
        const orderId = Number(req.params.id);
        const { status } = req.body;

        const allowedStatuses = [
            "Menunggu Konfirmasi",
            "Dikonfirmasi",
            "Sedang Disewa",
            "Selesai",
            "Dibatalkan"
        ];

        if (
            !Number.isSafeInteger(orderId) ||
            orderId < 1 ||
            !allowedStatuses.includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message: "ID pesanan atau status tidak valid."
            });
        }

        try {
            const [result] = await db.execute(
                "UPDATE orders SET status = ? WHERE id = ?",
                [status, orderId]
            );

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Pesanan tidak ditemukan."
                });
            }

            res.json({
                success: true,
                message: "Status pesanan berhasil diperbarui."
            });
        } catch (error) {
            console.error("Gagal memperbarui status:", error.message);

            res.status(500).json({
                success: false,
                message: "Gagal memperbarui status pesanan."
            });
        }
    }
);

// API TAMBAH PRODUK

app.post("/api/admin/products", requireAdmin, async (req, res) => {
    try {
        const {
            name,
            brand,
            category,
            price,
            description,
            image,
            stock
        } = req.body;

        if (
            typeof name !== "string" ||
            !name.trim() ||
            name.trim().length > 150 ||
            typeof brand !== "string" ||
            !brand.trim() ||
            brand.trim().length > 100 ||
            typeof category !== "string" ||
            !category.trim() ||
            category.trim().length > 50 ||
            !Number.isSafeInteger(price) ||
            price < 0 ||
            !Number.isSafeInteger(stock) ||
            stock < 0 ||
            (description != null && typeof description !== "string") ||
            (image != null && typeof image !== "string")
        ) {
            return res.status(400).json({
                success: false,
                message: "Data produk tidak valid."
            });
        }

        const imageValue = image?.trim() || "";

        if (
            (description?.length ?? 0) > 10000 ||
            imageValue.length > 2000 ||
            (
                imageValue &&
                !/^(https?:\/\/\S+|\/uploads\/[a-zA-Z0-9._-]+)$/i.test(imageValue)
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Deskripsi atau URL gambar tidak valid."
            });
        }

        const [result] = await db.execute(
            `INSERT INTO products
             (name, brand, category, price, description, image, stock)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                name.trim(),
                brand.trim(),
                category.trim(),
                price,
                description?.trim() || "",
                imageValue,
                stock
            ]
        );

        res.status(201).json({
            success: true,
            message: "Produk berhasil ditambahkan.",
            data: { id: result.insertId }
        });
    } catch (error) {
        console.error("Gagal menambahkan produk:", error.message);

        res.status(500).json({
            success: false,
            message: "Gagal menambahkan produk."
        });
    }
});

// API EDIT PRODUK
app.put("/api/admin/products/:id", requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { name, brand, category, price, description, image } = req.body;

        if (
            !Number.isSafeInteger(id) || id < 1 ||
            typeof name !== "string" || !name.trim() || name.trim().length > 150 ||
            typeof brand !== "string" || !brand.trim() || brand.trim().length > 100 ||
            typeof category !== "string" || !category.trim() || category.trim().length > 50 ||
            !Number.isSafeInteger(price) || price < 0 ||
            (description != null && typeof description !== "string") ||
            (image != null && typeof image !== "string")
        ) {
            return res.status(400).json({
                success: false,
                message: "Data produk tidak valid."
            });
        }

        if (
            (description && (description?.length ?? 0) > 10000) ||
            (image && image.length > 2000) ||
            (image && !/^(https?:\/\/\S+|\/uploads\/[a-zA-Z0-9._-]+)$/i.test(image.trim()))
        ) {
            return res.status(400).json({
                success: false,
                message: "Deskripsi atau URL gambar tidak valid."
            });
        }

        const [result] = await db.execute(
            `UPDATE products
             SET name = ?, brand = ?, category = ?, price = ?,
                 description = ?, image = ?
             WHERE id = ?`,
            [
                name.trim(),
                brand.trim(),
                category.trim(),
                price,
                description?.trim() || "",
                image?.trim() || "",
                id
            ]
        );

        if (result.affectedRows === 0) {
            const [rows] = await db.execute(
                "SELECT id FROM products WHERE id = ?",
                [id]
            );

            if (rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Produk tidak ditemukan."
                });
            }
        }

        res.json({
            success: true,
            message: "Produk berhasil diperbarui."
        });
    } catch (error) {
        console.error("Gagal mengedit produk:", error.message);
        res.status(500).json({
            success: false,
            message: "Gagal memperbarui produk."
        });
    }
});


// API HAPUS PRODUK
app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({
            success: false,
            message: "ID produk tidak valid."
        });
    }

    try {
        const [result] = await db.execute(
            "DELETE FROM products WHERE id = ?",
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Produk tidak ditemukan."
            });
        }

        res.json({
            success: true,
            message: "Produk berhasil dihapus."
        });
    } catch (error) {
        console.error("Gagal menghapus produk:", error.message);
        res.status(500).json({
            success: false,
            message: "Gagal menghapus produk."
        });
    }
});

app.use("/uploads", express.static(uploadsDir));

app.post("/api/admin/upload-image", requireAdmin, (req, res) => {
    imageUpload.single("image")(req, res, (error) => {
        if (error) {
            const isSizeError = error.code === "LIMIT_FILE_SIZE";

            return res.status(400).json({
                success: false,
                message: isSizeError
                    ? "Ukuran gambar maksimal 5 MB."
                    : error.message || "Gagal mengunggah gambar."
            });
        }

        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Pilih gambar terlebih dahulu."
            });
        }

        res.status(201).json({
            success: true,
            message: "Gambar berhasil diunggah.",
            data: {
                url: `/uploads/${req.file.filename}`
            }
        });
    });
});

app.get("/api/products/availability", async (req, res) => {
    const { startDate, endDate } = req.query;

    const validDate = (value) => {
        if (typeof value !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }

        const date = new Date(`${value}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) &&
            date.toISOString().slice(0, 10) === value;
    };

    if (
        !validDate(startDate) ||
        !validDate(endDate) ||
        startDate >= endDate
    ) {
        return res.status(400).json({
            success: false,
            message: "Tanggal sewa tidak valid."
        });
    }

    try {
        const [rows] = await db.execute(
            `SELECT
                p.id,
                p.name,
                p.stock,
                GREATEST(
                    0,
                    p.stock - COALESCE(
                        SUM(
                            CASE
                                WHEN o.id IS NOT NULL THEN oi.quantity
                                ELSE 0
                            END
                        ), 0
                    )
                ) AS available_stock
            FROM products p
            LEFT JOIN order_items oi
                ON oi.product_id = p.id
            LEFT JOIN orders o
                ON o.id = oi.order_id
                AND o.status <> 'Dibatalkan'
                AND o.start_date < ?
                AND o.end_date > ?
            GROUP BY p.id, p.name, p.stock
            ORDER BY p.name`,
            [endDate, startDate]
        );

        res.json({
            success: true,
            data: rows.map((product) => ({
                ...product,
                id: Number(product.id),
                stock: Number(product.stock),
                availableStock: Number(product.available_stock)
            }))
        });
    } catch (error) {
        console.error("Gagal mengecek stok:", error.message);
        res.status(500).json({
            success: false,
            message: "Gagal memeriksa ketersediaan produk."
        });
    }
});

app.listen(PORT, () => {
    console.log(`Lensaku berjalan di http://localhost:${PORT}`);
});
