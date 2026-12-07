
"use strict";

const db = require("../config/database");

// ==========================================
// KONSTANTA DAN HELPER
// ==========================================

const MAX_BIGINT = 18446744073709551615n;

function isValidId(value) {
    if (value === undefined || value === null) {
        return false;
    }

    const id = String(value).trim();

    if (!/^[1-9]\d*$/.test(id)) {
        return false;
    }

    try {
        const parsedId = BigInt(id);

        return parsedId > 0n && parsedId <= MAX_BIGINT;
    } catch {
        return false;
    }
}

function toNumber(value) {
    const number = Number(value);

    return Number.isFinite(number) ? number : 0;
}

function toNonNegativeNumber(value) {
    return Math.max(0, toNumber(value));
}

// ==========================================
// GET DASHBOARD
// ==========================================

async function getDashboard(req, res) {
    try {
        const user = req.session?.user;

        const storeId = user?.storeId;
        const userId = user?.id;
        const role = String(user?.role || "").toLowerCase();

        if (!isValidId(storeId) || !["admin", "kasir"].includes(role)) {
            return res.status(401).json({
                success: false,
                message: "Sesi pengguna atau identitas toko tidak valid."
            });
        }

        if (role === "kasir" && !isValidId(userId)) {
            return res.status(401).json({
                success: false,
                message: "Identitas Kasir tidak valid."
            });
        }

        // Admin melihat seluruh transaksi toko.
        // Kasir hanya melihat transaksi miliknya.
        const salesOwnerCondition =
            role === "kasir" ? "AND s.user_id = ?" : "";

        const salesOwnerParams =
            role === "kasir" ? [userId] : [];

        // ======================================
        // STATISTIK PRODUK
        // ======================================

        const [productStats] = await db.execute(
            `SELECT
                COUNT(*) AS total_products,
                COALESCE(SUM(stock), 0) AS total_stock,
                COALESCE(
                    SUM(
                        CASE
                            WHEN stock <= min_stock THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS low_stock_products
             FROM products
             WHERE store_id = ?
               AND is_active = 1`,
            [storeId]
        );

        // ======================================
        // STATISTIK PELANGGAN
        // ======================================

        const [customerStats] = await db.execute(
            `SELECT
                COUNT(*) AS total_customers
             FROM customers
             WHERE store_id = ?`,
            [storeId]
        );

        // ======================================
        // RINGKASAN REFUND
        // ======================================

        const refundJoin = `
            LEFT JOIN (
                SELECT
                    sale_id,
                    store_id,
                    SUM(total_amount) AS refunded_amount
                FROM refunds
                WHERE status = 'completed'
                  AND store_id = ?
                GROUP BY sale_id, store_id
            ) refund_summary
                ON refund_summary.sale_id = s.id
               AND refund_summary.store_id = s.store_id
        `;

        const validSaleStatuses = `
            s.status IN ('completed', 'refunded')
        `;

        // ======================================
        // STATISTIK PENJUALAN
        // ======================================

        const [salesStats] = await db.execute(
            `SELECT
                COUNT(*) AS total_transactions,

                COALESCE(
                    SUM(
                        GREATEST(
                            s.total -
                            COALESCE(refund_summary.refunded_amount, 0),
                            0
                        )
                    ),
                    0
                ) AS total_revenue,

                COALESCE(
                    SUM(
                        CASE
                            WHEN s.created_at >= CURDATE()
                             AND s.created_at < CURDATE() + INTERVAL 1 DAY
                            THEN GREATEST(
                                s.total -
                                COALESCE(refund_summary.refunded_amount, 0),
                                0
                            )
                            ELSE 0
                        END
                    ),
                    0
                ) AS today_revenue,

                COALESCE(
                    SUM(
                        CASE
                            WHEN s.created_at >= CURDATE()
                             AND s.created_at < CURDATE() + INTERVAL 1 DAY
                            THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS today_transactions

             FROM sales s

             ${refundJoin}

             WHERE s.store_id = ?
               AND ${validSaleStatuses}
               ${salesOwnerCondition}`,
            [storeId, storeId, ...salesOwnerParams]
        );

        // ======================================
        // GRAFIK PENJUALAN 7 HARI
        // ======================================

        const [salesChart] = await db.execute(
            `SELECT
                DATE(s.created_at) AS sale_date,
                COUNT(*) AS total_transactions,

                COALESCE(
                    SUM(
                        GREATEST(
                            s.total -
                            COALESCE(refund_summary.refunded_amount, 0),
                            0
                        )
                    ),
                    0
                ) AS total_revenue

             FROM sales s

             ${refundJoin}

             WHERE s.store_id = ?
               AND ${validSaleStatuses}
               ${salesOwnerCondition}
               AND s.created_at >= CURDATE() - INTERVAL 6 DAY
               AND s.created_at < CURDATE() + INTERVAL 1 DAY

             GROUP BY DATE(s.created_at)
             ORDER BY sale_date ASC`,
            [storeId, storeId, ...salesOwnerParams]
        );

        // ======================================
        // PRODUK DENGAN STOK RENDAH
        // ======================================

        const [lowStockProducts] = await db.execute(
            `SELECT
                id,
                name,
                sku,
                stock,
                min_stock,
                unit
             FROM products
             WHERE store_id = ?
               AND is_active = 1
               AND stock <= min_stock
             ORDER BY stock ASC, name ASC
             LIMIT 5`,
            [storeId]
        );

        // ======================================
        // TRANSAKSI TERBARU
        // ======================================

        const [recentSales] = await db.execute(
            `SELECT
                s.id,
                s.invoice_number,
                s.total,

                COALESCE(
                    refund_summary.refunded_amount,
                    0
                ) AS refunded_amount,

                GREATEST(
                    s.total -
                    COALESCE(refund_summary.refunded_amount, 0),
                    0
                ) AS net_total,

                s.status,
                s.created_at,
                u.name AS cashier_name,
                c.name AS customer_name

             FROM sales s

             ${refundJoin}

             LEFT JOIN users u
                ON u.id = s.user_id
               AND u.store_id = s.store_id

             LEFT JOIN customers c
                ON c.id = s.customer_id
               AND c.store_id = s.store_id

             WHERE s.store_id = ?
               ${salesOwnerCondition}
             ORDER BY s.created_at DESC, s.id DESC
             LIMIT 5`,
            [storeId, storeId, ...salesOwnerParams]
        );

        // ======================================
        // FORMAT RESPONS
        // ======================================

        const products = productStats[0] || {};
        const customers = customerStats[0] || {};
        const sales = salesStats[0] || {};

        return res.status(200).json({
            success: true,
            message: "Data dashboard berhasil diambil.",

            data: {
                products: {
                    total_products: toNumber(
                        products.total_products
                    ),

                    total_stock: toNumber(
                        products.total_stock
                    ),

                    low_stock_products: toNumber(
                        products.low_stock_products
                    )
                },

                customers: {
                    total_customers: toNumber(
                        customers.total_customers
                    )
                },

                sales: {
                    total_transactions: toNumber(
                        sales.total_transactions
                    ),

                    total_revenue: toNonNegativeNumber(
                        sales.total_revenue
                    ),

                    today_revenue: toNonNegativeNumber(
                        sales.today_revenue
                    ),

                    today_transactions: toNumber(
                        sales.today_transactions
                    )
                },

                chart: salesChart.map(item => ({
                    ...item,

                    total_transactions: toNumber(
                        item.total_transactions
                    ),

                    total_revenue: toNonNegativeNumber(
                        item.total_revenue
                    )
                })),

                lowStockProducts,

                recentSales: recentSales.map(item => ({
                    ...item,

                    total: toNumber(item.total),

                    refunded_amount: toNumber(
                        item.refunded_amount
                    ),

                    net_total: toNonNegativeNumber(
                        item.net_total
                    )
                }))
            }
        });

    } catch (error) {
        console.error("Dashboard Error:", error);

        return res.status(500).json({
            success: false,
            message: "Gagal mengambil data dashboard."
        });
    }
}

// ==========================================
// EXPORT
// ==========================================

module.exports = {
    getDashboard
};
