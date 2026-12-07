"use strict";

const db = require("../config/database");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");

const MAX_REPORT_DAYS = 366;
const MAX_TRANSACTIONS = 10000;
const MAX_BIGINT = 18446744073709551615n;

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

// ==========================================
// VALIDASI ID BIGINT UNSIGNED
// ==========================================

function normalizeId(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "bigint"
    ) {
        return null;
    }

    if (
        typeof value === "number" &&
        !Number.isSafeInteger(value)
    ) {
        return null;
    }

    const text = String(value);

    if (!/^[1-9]\d*$/.test(text)) {
        return null;
    }

    try {
        const id = BigInt(text);

        if (id <= 0n || id > MAX_BIGINT) {
            return null;
        }

        return id.toString();
    } catch {
        return null;
    }
}

function isValidDate(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

function getDateRange(req) {
    const { startDate, endDate } = req.query;

    if (!isValidDate(startDate) || !isValidDate(endDate)) {
        throw httpError(
            400,
            "Tanggal harus valid dengan format YYYY-MM-DD."
        );
    }

    if (startDate > endDate) {
        throw httpError(
            400,
            "Tanggal mulai tidak boleh melebihi tanggal selesai."
        );
    }

    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T00:00:00.000Z`);

    const days =
        Math.floor((end - start) / 86400000) + 1;

    if (days > MAX_REPORT_DAYS) {
        throw httpError(
            400,
            `Rentang laporan maksimal ${MAX_REPORT_DAYS} hari.`
        );
    }

    return { startDate, endDate };
}

function getStoreId(req) {
    const storeId = normalizeId(req.session?.user?.storeId);

    if (!storeId) {
        throw httpError(
            401,
            "Sesi toko tidak valid. Silakan login kembali."
        );
    }

    return storeId;
}

function toNumber(value) {
    const number = Number(value);

    return Number.isFinite(number) ? number : 0;
}

function formatRupiah(value) {
    return `Rp ${toNumber(value).toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    })}`;
}

function formatDate(value, includeTime = false) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleString(
        "id-ID",
        includeTime
            ? {
                dateStyle: "short",
                timeStyle: "short"
            }
            : {
                dateStyle: "medium"
            }
    );
}

// ==========================================
// QUERY METRIK PENJUALAN
// ==========================================

/*
 * Pendapatan bersih:
 * Total penjualan - nominal refund aktual.
 *
 * Refund mengambil total_amount dari tabel refunds.
 * Pajak refund diambil langsung dari refund_details.tax_amount,
 * bukan dihitung dari selisih subtotal dan harga kotor.
 *
 * HPP bersih:
 * HPP penjualan - HPP barang yang direfund.
 *
 * Estimasi laba:
 * Pendapatan bersih - pajak bersih - HPP bersih.
 */

const SALE_METRICS_SQL = `
    SELECT
        s.id,
        s.store_id,
        s.invoice_number,
        s.created_at,
        s.customer_id,
        s.user_id,
        s.subtotal,
        s.discount,
        s.tax,
        s.total,
        s.status,

        COALESCE(rf.total_refund, 0) AS total_refund,

        COALESCE(rf.refunded_tax, 0) AS refunded_tax,

        COALESCE(cost.total_cogs, 0) AS total_cogs,

        COALESCE(cost.refunded_cogs, 0) AS refunded_cogs,

        GREATEST(
            COALESCE(cost.total_cogs, 0)
            - COALESCE(cost.refunded_cogs, 0),
            0
        ) AS net_cogs,

        GREATEST(
            s.total - COALESCE(rf.total_refund, 0),
            0
        ) AS net_revenue,

        GREATEST(
            s.tax - COALESCE(rf.refunded_tax, 0),
            0
        ) AS net_tax,

        GREATEST(
            s.total - COALESCE(rf.total_refund, 0),
            0
        ) -
        GREATEST(
            s.tax - COALESCE(rf.refunded_tax, 0),
            0
        ) -
        GREATEST(
            COALESCE(cost.total_cogs, 0)
            - COALESCE(cost.refunded_cogs, 0),
            0
        ) AS estimated_profit

    FROM sales s

    LEFT JOIN (
        SELECT
            r.sale_id,
            r.store_id,
            SUM(r.total_amount) AS total_refund,
            SUM(COALESCE(rd.refunded_tax, 0)) AS refunded_tax

        FROM refunds r

        LEFT JOIN (
            SELECT
                refund_id,
                SUM(tax_amount) AS refunded_tax
            FROM refund_details
            GROUP BY refund_id
        ) rd
            ON rd.refund_id = r.id

        WHERE r.status = 'completed'

        GROUP BY r.sale_id, r.store_id
    ) rf
        ON rf.sale_id = s.id
        AND rf.store_id = s.store_id

    LEFT JOIN (
        SELECT
            sd.sale_id,
            sale.store_id,

            SUM(
                sd.cost_price * sd.quantity
            ) AS total_cogs,

            SUM(
                LEAST(
                    COALESCE(refunded.refunded_quantity, 0),
                    sd.quantity
                ) * sd.cost_price
            ) AS refunded_cogs

        FROM sale_details sd

        INNER JOIN sales sale
            ON sale.id = sd.sale_id

        LEFT JOIN (
            SELECT
                rd.sale_detail_id,
                r.sale_id,
                r.store_id,
                SUM(rd.quantity) AS refunded_quantity

            FROM refund_details rd

            INNER JOIN refunds r
                ON r.id = rd.refund_id
                AND r.status = 'completed'

            INNER JOIN sale_details refunded_sale_detail
                ON refunded_sale_detail.id = rd.sale_detail_id
                AND refunded_sale_detail.sale_id = r.sale_id

            GROUP BY
                rd.sale_detail_id,
                r.sale_id,
                r.store_id
        ) refunded
            ON refunded.sale_detail_id = sd.id
            AND refunded.sale_id = sd.sale_id
            AND refunded.store_id = sale.store_id

        GROUP BY
            sd.sale_id,
            sale.store_id
    ) cost
        ON cost.sale_id = s.id
        AND cost.store_id = s.store_id

    WHERE s.store_id = ?
      AND s.status IN ('completed', 'refunded')
      AND s.created_at >= ?
      AND s.created_at < DATE_ADD(?, INTERVAL 1 DAY)
`;

// ==========================================
// MENGAMBIL DATA LAPORAN
// ==========================================

async function getReportData(storeId, startDate, endDate) {
    const [summaryRows] = await db.execute(
        `SELECT
            COUNT(*) AS total_transactions,

            COALESCE(SUM(total), 0)
                AS gross_revenue,

            COALESCE(SUM(total_refund), 0)
                AS total_refunds,

            COALESCE(SUM(net_revenue), 0)
                AS net_revenue,

            COALESCE(SUM(net_tax), 0)
                AS net_tax,

            COALESCE(SUM(net_cogs), 0)
                AS net_cogs,

            COALESCE(SUM(estimated_profit), 0)
                AS estimated_profit,

            COALESCE(SUM(subtotal), 0)
                AS total_subtotal,

            COALESCE(SUM(discount), 0)
                AS total_discount,

            COALESCE(SUM(tax), 0)
                AS total_tax,

            SUM(
                CASE
                    WHEN status = 'refunded' THEN 1
                    ELSE 0
                END
            ) AS fully_refunded_sales

         FROM (${SALE_METRICS_SQL}) report_data`,
        [storeId, startDate, endDate]
    );

    const [transactionRows] = await db.execute(
        `SELECT
            report_data.*,
            c.name AS customer_name,
            u.name AS cashier_name

         FROM (${SALE_METRICS_SQL}) report_data

         LEFT JOIN customers c
            ON c.id = report_data.customer_id
            AND c.store_id = report_data.store_id

         LEFT JOIN users u
            ON u.id = report_data.user_id
            AND u.store_id = report_data.store_id

         ORDER BY report_data.created_at DESC

         LIMIT ${MAX_TRANSACTIONS + 1}`,
        [storeId, startDate, endDate]
    );

    const [dailySales] = await db.execute(
        `SELECT
            DATE(report_data.created_at) AS sale_date,

            COUNT(*) AS total_transactions,

            COALESCE(SUM(report_data.total), 0)
                AS gross_revenue,

            COALESCE(SUM(report_data.total_refund), 0)
                AS total_refunds,

            COALESCE(SUM(report_data.net_revenue), 0)
                AS net_revenue,

            COALESCE(SUM(report_data.net_tax), 0)
                AS net_tax,

            COALESCE(SUM(report_data.net_cogs), 0)
                AS net_cogs,

            COALESCE(SUM(report_data.estimated_profit), 0)
                AS estimated_profit

         FROM (${SALE_METRICS_SQL}) report_data

         GROUP BY DATE(report_data.created_at)

         ORDER BY sale_date ASC`,
        [storeId, startDate, endDate]
    );

    const summary = summaryRows[0] || {};

    const transactions = transactionRows
        .slice(0, MAX_TRANSACTIONS)
        .map(item => ({
            ...item,

            subtotal: toNumber(item.subtotal),
            discount: toNumber(item.discount),
            tax: toNumber(item.tax),
            total: toNumber(item.total),

            total_refund: toNumber(item.total_refund),
            net_revenue: toNumber(item.net_revenue),
            net_tax: toNumber(item.net_tax),

            total_cogs: toNumber(item.total_cogs),
            refunded_cogs: toNumber(item.refunded_cogs),
            net_cogs: toNumber(item.net_cogs),

            estimated_profit: toNumber(item.estimated_profit)
        }));

    return {
        summary: {
            total_transactions:
                toNumber(summary.total_transactions),

            gross_revenue:
                toNumber(summary.gross_revenue),

            total_refunds:
                toNumber(summary.total_refunds),

            net_revenue:
                toNumber(summary.net_revenue),

            net_tax:
                toNumber(summary.net_tax),

            net_cogs:
                toNumber(summary.net_cogs),

            estimated_profit:
                toNumber(summary.estimated_profit),

            total_subtotal:
                toNumber(summary.total_subtotal),

            total_discount:
                toNumber(summary.total_discount),

            total_tax:
                toNumber(summary.total_tax),

            fully_refunded_sales:
                toNumber(summary.fully_refunded_sales)
        },

        transactions,

        dailySales: dailySales.map(item => ({
            ...item,

            total_transactions:
                toNumber(item.total_transactions),

            gross_revenue:
                toNumber(item.gross_revenue),

            total_refunds:
                toNumber(item.total_refunds),

            net_revenue:
                toNumber(item.net_revenue),

            net_tax:
                toNumber(item.net_tax),

            net_cogs:
                toNumber(item.net_cogs),

            estimated_profit:
                toNumber(item.estimated_profit)
        })),

        truncated:
            transactionRows.length > MAX_TRANSACTIONS
    };
}

// ==========================================
// LAPORAN PENJUALAN
// ==========================================

async function getSalesReport(req, res) {
    try {
        const dates = getDateRange(req);
        const storeId = getStoreId(req);

        const report = await getReportData(
            storeId,
            dates.startDate,
            dates.endDate
        );

        return res.status(200).json({
            success: true,
            message: "Laporan penjualan berhasil diambil.",
            period: dates,
            data: report
        });
    } catch (error) {
        console.error("Sales Report Error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Gagal mengambil laporan penjualan."
        });
    }
}

// ==========================================
// EXPORT EXCEL
// ==========================================

async function exportSalesExcel(req, res) {
    try {
        const dates = getDateRange(req);
        const storeId = getStoreId(req);

        const report = await getReportData(
            storeId,
            dates.startDate,
            dates.endDate
        );

        const workbook = new ExcelJS.Workbook();

        workbook.creator = "UMKMFlow";
        workbook.created = new Date();

        const sheet = workbook.addWorksheet(
            "Laporan Penjualan"
        );

        sheet.columns = [
            { header: "No. Invoice", key: "invoice_number", width: 25 },
            { header: "Tanggal", key: "created_at", width: 22 },
            { header: "Pelanggan", key: "customer_name", width: 25 },
            { header: "Kasir", key: "cashier_name", width: 20 },
            { header: "Subtotal", key: "subtotal", width: 18 },
            { header: "Diskon", key: "discount", width: 15 },
            { header: "Pajak", key: "tax", width: 15 },
            { header: "Total", key: "total", width: 18 },
            { header: "Refund", key: "total_refund", width: 18 },
            { header: "Pendapatan Bersih", key: "net_revenue", width: 22 },
            { header: "HPP Bersih", key: "net_cogs", width: 18 },
            { header: "Estimasi Laba", key: "estimated_profit", width: 20 }
        ];

        sheet.addRows(
            report.transactions.map(item => ({
                invoice_number: item.invoice_number || "-",
                created_at: formatDate(item.created_at, true),
                customer_name: item.customer_name || "Pelanggan umum",
                cashier_name: item.cashier_name || "-",

                subtotal: item.subtotal,
                discount: item.discount,
                tax: item.tax,
                total: item.total,

                total_refund: item.total_refund,
                net_revenue: item.net_revenue,
                net_cogs: item.net_cogs,
                estimated_profit: item.estimated_profit
            }))
        );

        const header = sheet.getRow(1);

        header.font = {
            bold: true,
            color: { argb: "FFFFFFFF" }
        };

        header.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF252B40" }
        };

        header.alignment = {
            vertical: "middle",
            horizontal: "center"
        };

        header.height = 25;

        const currencyColumns = [
            "subtotal",
            "discount",
            "tax",
            "total",
            "total_refund",
            "net_revenue",
            "net_cogs",
            "estimated_profit"
        ];

        currencyColumns.forEach(key => {
            sheet.getColumn(key).numFmt =
                '"Rp" #,##0.00;[Red]-"Rp" #,##0.00';
        });

        sheet.views = [
            {
                state: "frozen",
                ySplit: 1
            }
        ];

        sheet.autoFilter = {
            from: "A1",
            to: "L1"
        };

        sheet.addRow([]);

        const summaryTitle = sheet.addRow([
            "RINGKASAN LAPORAN",
            `${dates.startDate} s.d. ${dates.endDate}`
        ]);

        summaryTitle.font = {
            bold: true,
            size: 12
        };

        summaryTitle.getCell(1).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFE8EAF0" }
        };

        const summaryRows = [
            ["Total Transaksi", report.summary.total_transactions, "number"],
            ["Pendapatan Kotor", report.summary.gross_revenue, "currency"],
            ["Total Refund", report.summary.total_refunds, "currency"],
            ["Pendapatan Bersih", report.summary.net_revenue, "currency"],
            ["Total HPP Bersih", report.summary.net_cogs, "currency"],
            ["Estimasi Laba", report.summary.estimated_profit, "currency"],
            ["Total Diskon", report.summary.total_discount, "currency"],
            ["Total Pajak Penjualan", report.summary.total_tax, "currency"],
            ["Pajak Setelah Refund", report.summary.net_tax, "currency"],
            ["Penjualan Direfund Penuh", report.summary.fully_refunded_sales, "number"]
        ];

        summaryRows.forEach(([label, value, type]) => {
            const row = sheet.addRow([label, value]);

            if (type === "currency") {
                row.getCell(2).numFmt =
                    '"Rp" #,##0.00;[Red]-"Rp" #,##0.00';
            } else {
                row.getCell(2).numFmt = "0";
            }
        });

        if (report.truncated) {
            sheet.addRow([]);
            sheet.addRow([
                "PERINGATAN",
                `Data transaksi dibatasi maksimal ${MAX_TRANSACTIONS} baris. Ringkasan tetap menghitung seluruh transaksi.`
            ]);
        }

        sheet.pageSetup = {
            paperSize: 9,
            orientation: "landscape",
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0
        };

        const filename =
            `laporan-penjualan-${dates.startDate}-${dates.endDate}.xlsx`;

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );

        res.setHeader("Cache-Control", "no-store");

        await workbook.xlsx.write(res);

        return res.end();
    } catch (error) {
        console.error("Export Excel Error:", error);

        if (!res.headersSent) {
            return res.status(error.status || 500).json({
                success: false,
                message: error.status
                    ? error.message
                    : "Gagal membuat laporan Excel."
            });
        }

        return res.destroy(error);
    }
}

// ==========================================
// EXPORT PDF
// ==========================================


async function exportSalesPDF(req, res) {
    try {
        const dates = getDateRange(req);
        const storeId = getStoreId(req);

        const report = await getReportData(
            storeId,
            dates.startDate,
            dates.endDate
        );

        const filename =
            `laporan-penjualan-${dates.startDate}-${dates.endDate}.pdf`;

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );
        res.setHeader("Cache-Control", "no-store");

        const pdf = new PDFDocument({
            size: "A4",
            layout: "landscape",
            margins: {
                top: 35,
                bottom: 45,
                left: 36,
                right: 36
            },
            bufferPages: true
        });

        pdf.on("error", error => {
            console.error("PDF Stream Error:", error);

            if (!res.destroyed) {
                res.destroy(error);
            }
        });

        pdf.pipe(res);

        // ======================================
        // WARNA DAN KONFIGURASI
        // ======================================

        const colors = {
            navy: "#20283D",
            navyLight: "#303B55",
            blue: "#4778D8",
            blueLight: "#EAF0FC",
            background: "#F4F6FA",
            border: "#E2E6EE",
            text: "#293247",
            muted: "#7B8497",
            white: "#FFFFFF",
            green: "#16845B",
            greenLight: "#E8F5EF",
            red: "#C44D4D",
            redLight: "#FBEDED",
            rowAlternate: "#F7F8FB"
        };

        const pageWidth = pdf.page.width;
        const pageHeight = pdf.page.height;
        const contentWidth =
            pageWidth - pdf.page.margins.left - pdf.page.margins.right;

        const left = pdf.page.margins.left;
        const right = pageWidth - pdf.page.margins.right;
        const bottom = pageHeight - pdf.page.margins.bottom;

        let currentTableY = 0;

        // ======================================
        // HELPER TEKS
        // ======================================

        function fitText(value, width, fontSize = 8) {
            const text = String(value ?? "-");

            pdf.font("Helvetica").fontSize(fontSize);

            if (pdf.widthOfString(text) <= width) {
                return text;
            }

            let result = text;

            while (
                result.length > 0 &&
                pdf.widthOfString(`${result}...`) > width
            ) {
                result = result.slice(0, -1);
            }

            return `${result}...`;
        }

        function drawText(value, x, y, width, options = {}) {
            const {
                font = "Helvetica",
                size = 8,
                color = colors.text,
                align = "left"
            } = options;

            pdf.font(font)
                .fontSize(size)
                .fillColor(color)
                .text(
                    fitText(value, width - 8, size),
                    x + 4,
                    y,
                    {
                        width: width - 8,
                        height: 20,
                        lineBreak: false,
                        ellipsis: false,
                        align,
                        valign: "center"
                    }
                );
        }

        // ======================================
        // HEADER HALAMAN PERTAMA
        // ======================================

        function drawMainHeader() {
            pdf.save();

            pdf.rect(0, 0, pageWidth, 108)
                .fill(colors.navy);

            pdf.rect(0, 104, pageWidth, 4)
                .fill(colors.blue);

            pdf.font("Helvetica-Bold")
                .fontSize(23)
                .fillColor(colors.white)
                .text("UMKMFlow", left, 25);

            pdf.font("Helvetica")
                .fontSize(9)
                .fillColor("#C6CDDB")
                .text(
                    "SISTEM MANAJEMEN PENJUALAN DAN INVENTARIS",
                    left,
                    55
                );

            pdf.font("Helvetica-Bold")
                .fontSize(19)
                .fillColor(colors.white)
                .text(
                    "Laporan Penjualan",
                    right - 250,
                    29,
                    {
                        width: 250,
                        align: "right"
                    }
                );

            pdf.font("Helvetica")
                .fontSize(9)
                .fillColor("#D5DCE9")
                .text(
                    `Periode: ${dates.startDate} s.d. ${dates.endDate}`,
                    right - 300,
                    59,
                    {
                        width: 300,
                        align: "right"
                    }
                );

            pdf.restore();
        }

        // ======================================
        // HEADER HALAMAN LANJUTAN
        // ======================================

        function drawContinuationHeader() {
            pdf.rect(0, 0, pageWidth, 65)
                .fill(colors.navy);

            pdf.font("Helvetica-Bold")
                .fontSize(15)
                .fillColor(colors.white)
                .text("UMKMFlow", left, 18);

            pdf.font("Helvetica")
                .fontSize(9)
                .fillColor("#D5DCE9")
                .text(
                    "Laporan Penjualan - Lanjutan",
                    right - 250,
                    23,
                    {
                        width: 250,
                        align: "right"
                    }
                );
        }

        // ======================================
        // KARTU RINGKASAN
        // ======================================

        function drawSummaryCards() {
            const summary = report.summary;

            const cards = [
                {
                    label: "TOTAL TRANSAKSI",
                    value: summary.total_transactions.toLocaleString("id-ID"),
                    color: colors.blue,
                    background: colors.blueLight
                },
                {
                    label: "PENDAPATAN KOTOR",
                    value: formatRupiah(summary.gross_revenue),
                    color: colors.text,
                    background: colors.background
                },
                {
                    label: "TOTAL REFUND",
                    value: formatRupiah(summary.total_refunds),
                    color: colors.red,
                    background: colors.redLight
                },
                {
                    label: "PENDAPATAN BERSIH",
                    value: formatRupiah(summary.net_revenue),
                    color: colors.blue,
                    background: colors.blueLight
                },
                {
                    label: "ESTIMASI LABA",
                    value: formatRupiah(summary.estimated_profit),
                    color: colors.green,
                    background: colors.greenLight
                }
            ];

            const gap = 10;
            const cardWidth =
                (contentWidth - gap * (cards.length - 1)) / cards.length;

            const cardY = 130;
            const cardHeight = 72;

            cards.forEach((card, index) => {
                const x = left + index * (cardWidth + gap);

                pdf.roundedRect(
                    x,
                    cardY,
                    cardWidth,
                    cardHeight,
                    7
                ).fill(card.background);

                pdf.roundedRect(
                    x,
                    cardY,
                    4,
                    cardHeight,
                    2
                ).fill(card.color);

                pdf.font("Helvetica-Bold")
                    .fontSize(7)
                    .fillColor(colors.muted)
                    .text(
                        card.label,
                        x + 12,
                        cardY + 13,
                        {
                            width: cardWidth - 20,
                            lineBreak: false
                        }
                    );

                pdf.font("Helvetica-Bold")
                    .fontSize(11)
                    .fillColor(card.color)
                    .text(
                        fitText(card.value, cardWidth - 20, 11),
                        x + 12,
                        cardY + 37,
                        {
                            width: cardWidth - 20,
                            lineBreak: false
                        }
                    );
            });

            // Informasi tambahan
            pdf.font("Helvetica")
                .fontSize(8)
                .fillColor(colors.muted)
                .text(
                    `Total HPP Bersih: ${formatRupiah(summary.net_cogs)}` +
                    `     |     Total Diskon: ${formatRupiah(summary.total_discount)}` +
                    `     |     Pajak Bersih: ${formatRupiah(summary.net_tax)}`,
                    left,
                    217,
                    {
                        width: contentWidth
                    }
                );
        }

        // ======================================
        // TABEL TRANSAKSI
        // ======================================

        const columns = [
            { label: "NO. INVOICE", key: "invoice_number", width: 115 },
            { label: "TANGGAL", key: "created_at", width: 95 },
            { label: "PELANGGAN", key: "customer_name", width: 130 },
            { label: "TOTAL", key: "total", width: 90 },
            { label: "REFUND", key: "total_refund", width: 85 },
            { label: "PENDAPATAN BERSIH", key: "net_revenue", width: 125 },
            { label: "ESTIMASI LABA", key: "estimated_profit", width: 94 }
        ];

        const tableWidth = columns.reduce(
            (total, column) => total + column.width,
            0
        );

        // Sesuaikan lebar tabel dengan area halaman
        const scale = contentWidth / tableWidth;

        columns.forEach(column => {
            column.width *= scale;
        });

        function drawTableTitle(y) {
            pdf.font("Helvetica-Bold")
                .fontSize(12)
                .fillColor(colors.text)
                .text("Daftar Transaksi", left, y);

            pdf.font("Helvetica")
                .fontSize(8)
                .fillColor(colors.muted)
                .text(
                    `${report.transactions.length.toLocaleString("id-ID")} transaksi ditampilkan`,
                    right - 200,
                    y + 2,
                    {
                        width: 200,
                        align: "right"
                    }
                );
        }

        function drawTableHeader(y) {
            const headerHeight = 28;

            pdf.roundedRect(
                left,
                y,
                contentWidth,
                headerHeight,
                4
            ).fill(colors.navy);

            let x = left;

            columns.forEach(column => {
                drawText(
                    column.label,
                    x,
                    y + 9,
                    column.width,
                    {
                        font: "Helvetica-Bold",
                        size: 7,
                        color: colors.white
                    }
                );

                x += column.width;
            });

            return y + headerHeight;
        }

        function drawTransactionRow(item, index, y) {
            const rowHeight = 34;

            if (index % 2 === 0) {
                pdf.rect(
                    left,
                    y,
                    contentWidth,
                    rowHeight
                ).fill(colors.rowAlternate);
            }

            pdf.strokeColor(colors.border)
                .lineWidth(0.4)
                .moveTo(left, y + rowHeight)
                .lineTo(right, y + rowHeight)
                .stroke();

            const values = [
                item.invoice_number || "-",
                formatDate(item.created_at, true),
                item.customer_name || "Pelanggan umum",
                formatRupiah(item.total),
                formatRupiah(item.total_refund),
                formatRupiah(item.net_revenue),
                formatRupiah(item.estimated_profit)
            ];

            let x = left;

            values.forEach((value, columnIndex) => {
                let color = colors.text;

                if (columnIndex === 4 && item.total_refund > 0) {
                    color = colors.red;
                }

                if (columnIndex === 6) {
                    color = item.estimated_profit >= 0
                        ? colors.green
                        : colors.red;
                }

                drawText(
                    value,
                    x,
                    y + 12,
                    columns[columnIndex].width,
                    {
                        font: columnIndex === 0
                            ? "Helvetica-Bold"
                            : "Helvetica",
                        size: 7,
                        color,
                        align: columnIndex >= 3
                            ? "right"
                            : "left"
                    }
                );

                x += columns[columnIndex].width;
            });

            return y + rowHeight;
        }

        // ======================================
        // MULAI MEMBUAT PDF
        // ======================================

        drawMainHeader();
        drawSummaryCards();
        drawTableTitle(250);

        currentTableY = drawTableHeader(273);

        if (report.transactions.length === 0) {
            pdf.roundedRect(
                left,
                currentTableY + 12,
                contentWidth,
                55,
                5
            ).fill(colors.background);

            pdf.font("Helvetica")
                .fontSize(10)
                .fillColor(colors.muted)
                .text(
                    "Tidak ada transaksi pada periode ini.",
                    left,
                    currentTableY + 33,
                    {
                        width: contentWidth,
                        align: "center"
                    }
                );
        }

        // ======================================
        // ISI TABEL DAN PAGINATION
        // ======================================

        report.transactions.forEach((item, index) => {
            const rowHeight = 34;

            if (currentTableY + rowHeight > bottom - 10) {
                pdf.addPage();

                drawContinuationHeader();

                currentTableY = drawTableHeader(82);
            }

            currentTableY = drawTransactionRow(
                item,
                index,
                currentTableY
            );
        });

        // ======================================
        // PERINGATAN DATA
        // ======================================

        if (report.truncated) {
            if (currentTableY + 45 > bottom - 10) {
                pdf.addPage();
                drawContinuationHeader();
                currentTableY = drawTableHeader(82);
            }

            pdf.roundedRect(
                left,
                currentTableY + 10,
                contentWidth,
                32,
                5
            ).fill(colors.redLight);

            pdf.font("Helvetica-Bold")
                .fontSize(8)
                .fillColor(colors.red)
                .text(
                    `Perhatian: daftar transaksi dibatasi maksimal ${MAX_TRANSACTIONS.toLocaleString("id-ID")} baris. Ringkasan tetap menghitung seluruh transaksi.`,
                    left + 10,
                    currentTableY + 21,
                    {
                        width: contentWidth - 20
                    }
                );
        }

        // ======================================
        // FOOTER DAN NOMOR HALAMAN
        // ======================================

        const pageRange = pdf.bufferedPageRange();

        for (
            let pageIndex = pageRange.start;
            pageIndex < pageRange.start + pageRange.count;
            pageIndex++
        ) {
            pdf.switchToPage(pageIndex);

            const footerY = pageHeight - 30;

            pdf.strokeColor(colors.border)
                .lineWidth(0.6)
                .moveTo(left, footerY - 8)
                .lineTo(right, footerY - 8)
                .stroke();

            pdf.font("Helvetica")
                .fontSize(7)
                .fillColor(colors.muted)
                .text(
                    "UMKMFlow | Laporan Penjualan",
                    left,
                    footerY,
                    {
                        width: 300
                    }
                );

            pdf.text(
                `Halaman ${pageIndex + 1} dari ${pageRange.count}`,
                right - 150,
                footerY,
                {
                    width: 150,
                    align: "right"
                }
            );
        }

        pdf.end();

    } catch (error) {
        console.error("Export PDF Error:", error);

        if (!res.headersSent) {
            return res.status(error.status || 500).json({
                success: false,
                message: error.status
                    ? error.message
                    : "Gagal membuat laporan PDF."
            });
        }

        return res.destroy(error);
    }
}

async function getRefundReport(req, res) {
    try {
        const dates = getDateRange(req);
        const storeId = getStoreId(req);

        const [summaryRows] = await db.execute(
            `SELECT
                COUNT(*) AS total_refunds,
                COALESCE(SUM(total_amount), 0) AS total_refund_amount,

                SUM(
                    CASE
                        WHEN refund_method = 'cash' THEN 1
                        ELSE 0
                    END
                ) AS cash_refunds,

                SUM(
                    CASE
                        WHEN refund_method = 'transfer' THEN 1
                        ELSE 0
                    END
                ) AS transfer_refunds,

                SUM(
                    CASE
                        WHEN refund_method = 'qris' THEN 1
                        ELSE 0
                    END
                ) AS qris_refunds,

                SUM(
                    CASE
                        WHEN refund_method = 'other' THEN 1
                        ELSE 0
                    END
                ) AS other_refunds

             FROM refunds
             WHERE store_id = ?
               AND status = 'completed'
               AND created_at >= ?
               AND created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
            [storeId, dates.startDate, dates.endDate]
        );

        const [refundRows] = await db.execute(
            `SELECT
                r.id,
                r.refund_number,
                r.sale_id,
                r.total_amount,
                r.reason,
                r.refund_method,
                r.status,
                r.created_at,

                s.invoice_number,

                c.name AS customer_name,
                u.name AS cashier_name

             FROM refunds r

             INNER JOIN sales s
                ON s.id = r.sale_id
               AND s.store_id = r.store_id

             LEFT JOIN customers c
                ON c.id = s.customer_id
               AND c.store_id = s.store_id

             LEFT JOIN users u
                ON u.id = r.user_id
               AND u.store_id = r.store_id

             WHERE r.store_id = ?
               AND r.status = 'completed'
               AND r.created_at >= ?
               AND r.created_at < DATE_ADD(?, INTERVAL 1 DAY)

             ORDER BY r.created_at DESC, r.id DESC
             LIMIT ${MAX_TRANSACTIONS + 1}`,
            [storeId, dates.startDate, dates.endDate]
        );

        const summary = summaryRows[0] || {};

        return res.status(200).json({
            success: true,
            message: "Laporan refund berhasil diambil.",

            period: dates,

            data: {
                summary: {
                    total_refunds: toNumber(
                        summary.total_refunds
                    ),

                    // Nominal DECIMAL dipertahankan sebagai string
                    // agar tidak mengalami kehilangan presisi.
                    total_refund_amount: String(
                        summary.total_refund_amount ?? "0.00"
                    ),

                    cash_refunds: toNumber(
                        summary.cash_refunds
                    ),

                    transfer_refunds: toNumber(
                        summary.transfer_refunds
                    ),

                    qris_refunds: toNumber(
                        summary.qris_refunds
                    ),

                    other_refunds: toNumber(
                        summary.other_refunds
                    )
                },

                refunds: refundRows
                    .slice(0, MAX_TRANSACTIONS)
                    .map(item => ({
                        ...item,
                        total_amount: String(
                            item.total_amount ?? "0.00"
                        )
                    })),

                truncated:
                    refundRows.length > MAX_TRANSACTIONS
            }
        });

    } catch (error) {
        console.error("Refund Report Error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Gagal mengambil laporan refund."
        });
    }
}

module.exports = {
    getSalesReport,
    getRefundReport,
    exportSalesExcel,
    exportSalesPDF
};