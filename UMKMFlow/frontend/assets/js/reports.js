
"use strict";

// =========================================
// CONFIGURATION & STATE
// =========================================

const API_URL = "/api";

let salesChart = null;
let isLoading = false;
let isExporting = false;
let currentUser = null;

let reportData = {
    summary: {},
    transactions: [],
    dailySales: [],
    truncated: false
};

// =========================================
// DOM ELEMENTS
// =========================================

const el = {
    startDate: document.getElementById("startDate"),
    endDate: document.getElementById("endDate"),
    filterForm: document.getElementById("reportFilterForm"),
    filterButton: document.getElementById("filterButton"),
    resetButton: document.getElementById("resetFilterButton"),

    totalRevenue: document.getElementById("totalRevenue"),
    totalTransactions: document.getElementById("totalTransactions"),
    averageSale: document.getElementById("averageSale"),

    chart: document.getElementById("reportSalesChart"),
    chartPeriod: document.getElementById("chartPeriodLabel"),

    tableBody: document.getElementById("reportTableBody"),
    reportCount: document.getElementById("reportCount"),

    excelButton: document.getElementById("exportExcelButton"),
    pdfButton: document.getElementById("exportPdfButton")
};

// =========================================
// VALIDATION
// =========================================

function validateElements() {
    const missing = Object.entries(el)
        .filter(([, element]) => !element)
        .map(([name]) => name);

    const requiredIds = [
        "menuToggle",
        "sidebar",
        "sidebarOverlay",
        "currentDate",
        "logoutButton",
        "userName",
        "userRole",
        "userAvatar"
    ];

    const missingIds = requiredIds.filter(
        id => !document.getElementById(id)
    );

    const missingElements = [...missing, ...missingIds];

    if (missingElements.length > 0) {
        throw new Error(
            `Elemen HTML tidak ditemukan: ${missingElements.join(", ")}`
        );
    }
}

// =========================================
// HELPERS
// =========================================

function getElement(id) {
    return document.getElementById(id);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatRupiah(value) {
    const amount = Number(value);

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(
        Number.isFinite(amount) ? amount : 0
    );
}

function formatNumber(value) {
    const number = Number(value);

    return (
        Number.isFinite(number) ? number : 0
    ).toLocaleString("id-ID", {
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    if (!value) return "-";

    let date;

    if (
        typeof value === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        const [year, month, day] = value.split("-").map(Number);

        date = new Date(year, month - 1, day);
    } else {
        date = new Date(value);
    }

    if (Number.isNaN(date.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(date);
}

function getTodayLocal() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getFirstDayOfMonth() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");

    return `${year}-${month}-01`;
}

function showTableMessage(message) {
    el.tableBody.innerHTML = `
        <tr>
            <td colspan="6" class="table-message">
                ${escapeHTML(message)}
            </td>
        </tr>
    `;
}

function isAdmin() {
    return currentUser?.role === "admin";
}

// =========================================
// DATE VALIDATION
// =========================================

function parseLocalDate(value) {
    const [year, month, day] = value.split("-").map(Number);

    const date = new Date(year, month - 1, day);

    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return null;
    }

    return date;
}

function getDateParams() {
    const startDate = el.startDate.value;
    const endDate = el.endDate.value;

    if (!startDate || !endDate) {
        throw new Error(
            "Tanggal mulai dan tanggal selesai wajib diisi."
        );
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;

    if (
        !datePattern.test(startDate) ||
        !datePattern.test(endDate)
    ) {
        throw new Error("Format tanggal tidak valid.");
    }

    const start = parseLocalDate(startDate);
    const end = parseLocalDate(endDate);

    if (!start || !end) {
        throw new Error("Tanggal yang dipilih tidak valid.");
    }

    if (startDate > endDate) {
        throw new Error(
            "Tanggal mulai tidak boleh melebihi tanggal selesai."
        );
    }

    const totalDays =
        Math.round(
            (end.getTime() - start.getTime()) / 86400000
        ) + 1;

    if (totalDays > 366) {
        throw new Error(
            "Rentang laporan maksimal 366 hari."
        );
    }

    if (endDate > getTodayLocal()) {
        throw new Error(
            "Tanggal selesai tidak boleh melebihi hari ini."
        );
    }

    return {
        startDate,
        endDate
    };
}

// =========================================
// API REQUEST
// =========================================

async function apiRequest(endpoint, options = {}) {
    const headers = {
        Accept: "application/json",
        ...options.headers
    };

    if (
        options.body &&
        !(options.body instanceof FormData) &&
        !headers["Content-Type"]
    ) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "same-origin",
        ...options,
        headers
    });

    const result = await response.json().catch(() => ({}));

    if (response.status === 401) {
        window.location.replace("/login.html");

        throw new Error("Sesi login telah berakhir.");
    }

    if (response.status === 403) {
        throw new Error(
            result.message ||
            "Kamu tidak memiliki akses ke halaman ini."
        );
    }

    if (!response.ok || result.success === false) {
        throw new Error(
            result.message ||
            `Permintaan gagal (${response.status}).`
        );
    }

    return result;
}

// =========================================
// RESPONSE NORMALIZATION
// =========================================

function getReportPayload(result) {
    const data =
        result?.data?.report ||
        result?.data ||
        result?.report ||
        result;

    if (!data || typeof data !== "object") {
        throw new Error(
            "Format laporan dari server tidak valid."
        );
    }

    const summary = data.summary || {};

    const transactions = Array.isArray(data.transactions)
        ? data.transactions
        : [];

    const dailySales = Array.isArray(data.dailySales)
        ? data.dailySales
        : Array.isArray(data.daily_sales)
            ? data.daily_sales
            : [];

    return {
        summary,
        transactions,
        dailySales,
        truncated: Boolean(data.truncated)
    };
}

// =========================================
// USER PROFILE & AUTHENTICATION
// =========================================

async function loadUserProfile() {
    const result = await apiRequest("/auth/me");

    const user =
        result?.data?.user ||
        result?.user ||
        result?.data ||
        null;

    const role = String(user?.role || "")
        .trim()
        .toLowerCase();

    const userId = user?.id ?? user?.user_id;

    if (
        !user ||
        typeof user !== "object" ||
        userId == null ||
        !["admin", "kasir"].includes(role)
    ) {
        throw new Error(
            "Data pengguna atau role tidak valid."
        );
    }

    user.role = role;

    currentUser = user;

    const name =
        user.name ||
        user.full_name ||
        user.username ||
        "Pengguna";

    const nameElement = getElement("userName");
    const roleElement = getElement("userRole");
    const avatarElement = getElement("userAvatar");

    if (nameElement) {
        nameElement.textContent = name;
    }

    if (roleElement) {
        roleElement.textContent =
            role === "admin" ? "Admin" : "Kasir";
    }

    if (avatarElement) {
        avatarElement.textContent = name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part.charAt(0).toUpperCase())
            .join("") || "U";
    }

    if (!isAdmin()) {
        currentUser = null;

        window.alert(
            "Halaman laporan hanya dapat diakses oleh Admin."
        );

        window.location.replace("/");

        return false;
    }

    return true;
}

// =========================================
// SUMMARY
// =========================================

function updateSummary() {
    const summary = reportData.summary;

    const transactions = reportData.transactions;

    const revenue = Number(
        summary.net_revenue ??
        summary.total_revenue ??
        summary.gross_revenue ??
        0
    );

    const transactionCount = Number(
        summary.total_transactions ??
        summary.transaction_count ??
        transactions.length
    );

    const safeRevenue = Number.isFinite(revenue)
        ? revenue
        : 0;

    const safeCount =
        Number.isFinite(transactionCount) &&
        transactionCount >= 0
            ? transactionCount
            : 0;

    const average = safeCount > 0
        ? safeRevenue / safeCount
        : 0;

    el.totalRevenue.textContent =
        formatRupiah(safeRevenue);

    el.totalTransactions.textContent =
        formatNumber(safeCount);

    el.averageSale.textContent =
        formatRupiah(average);
}

// =========================================
// SALES CHART
// =========================================

function destroyChart() {
    if (!salesChart) return;

    salesChart.destroy();
    salesChart = null;
}

function renderChart() {
    destroyChart();

    if (typeof Chart === "undefined") {
        el.chartPeriod.textContent =
            "Chart.js tidak tersedia.";

        return;
    }

    const labels = reportData.dailySales.map(item => {
        const date =
            item.sale_date ||
            item.date ||
            item.tanggal;

        return date ? formatDate(date) : "-";
    });

    const values = reportData.dailySales.map(item => {
        const value = Number(
            item.net_revenue ??
            item.total_revenue ??
            item.gross_revenue ??
            item.revenue ??
            0
        );

        return Number.isFinite(value) ? value : 0;
    });

    salesChart = new Chart(el.chart, {
        type: "line",

        data: {
            labels,

            datasets: [{
                label: "Pendapatan Bersih",
                data: values,
                borderColor: "#9b87ff",
                backgroundColor: "rgba(139, 123, 255, 0.13)",
                borderWidth: 3,
                fill: true,
                tension: 0.35,
                pointRadius: 4,
                pointHoverRadius: 6,
                pointBackgroundColor: "#9b87ff"
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            interaction: {
                intersect: false,
                mode: "index"
            },

            plugins: {
                legend: {
                    display: false
                },

                tooltip: {
                    callbacks: {
                        label: context =>
                            formatRupiah(context.raw)
                    }
                }
            },

            scales: {
                x: {
                    grid: {
                        display: false
                    },

                    ticks: {
                        color: "#9298aa"
                    }
                },

                y: {
                    beginAtZero: true,

                    grid: {
                        color: "rgba(255,255,255,0.06)"
                    },

                    ticks: {
                        color: "#9298aa",

                        callback: value => {
                            const number = Number(value) || 0;

                            if (number >= 1000000) {
                                return `Rp${(
                                    number / 1000000
                                ).toLocaleString("id-ID")} jt`;
                            }

                            if (number >= 1000) {
                                return `Rp${(
                                    number / 1000
                                ).toLocaleString("id-ID")} rb`;
                            }

                            return `Rp${number}`;
                        }
                    }
                }
            }
        }
    });
}

// =========================================
// TRANSACTION TABLE
// =========================================

function renderTransactions() {
    const transactions = reportData.transactions;

    if (!transactions.length) {
        showTableMessage(
            "Tidak ada transaksi pada periode ini."
        );

        el.reportCount.textContent =
            "Menampilkan 0 transaksi";

        return;
    }

    el.tableBody.innerHTML = transactions.map((sale, index) => {
        const invoice =
            sale.invoice_number ||
            sale.invoiceNumber ||
            "-";

        const date =
            sale.created_at ||
            sale.sale_date ||
            sale.date;

        const cashier =
            sale.cashier_name ||
            sale.user_name ||
            sale.cashier ||
            "-";

        const customer =
            sale.customer_name ||
            sale.customer ||
            "Pelanggan umum";

        const total = Number(
            sale.net_revenue ??
            sale.total ??
            sale.total_amount ??
            sale.grand_total ??
            0
        );

        return `
            <tr>
                <td>${index + 1}</td>

                <td>
                    ${escapeHTML(invoice)}
                </td>

                <td>
                    ${escapeHTML(formatDate(date))}
                </td>

                <td>
                    ${escapeHTML(cashier)}
                </td>

                <td>
                    ${escapeHTML(customer)}
                </td>

                <td>
                    <strong>
                        ${escapeHTML(formatRupiah(total))}
                    </strong>
                </td>
            </tr>
        `;
    }).join("");

    const countText =
        `Menampilkan ${formatNumber(transactions.length)} transaksi`;

    el.reportCount.textContent = reportData.truncated
        ? `${countText} (data dibatasi oleh sistem)`
        : countText;
}

// =========================================
// PERIOD LABEL
// =========================================

function updatePeriodLabel() {
    el.chartPeriod.textContent =
        `${formatDate(el.startDate.value)} – ${formatDate(el.endDate.value)}`;
}

// =========================================
// LOAD REPORT
// =========================================

async function loadReport() {
    if (isLoading || !isAdmin()) return;

    let params;

    try {
        params = getDateParams();

    } catch (error) {
        window.alert(error.message);
        return;
    }

    isLoading = true;

    el.filterButton.disabled = true;

    el.filterButton.innerHTML =
        '<i class="bi bi-arrow-repeat"></i> Memuat...';

    showTableMessage("Memuat laporan...");

    try {
        const query = new URLSearchParams(params);

        const result = await apiRequest(
            `/reports/sales?${query.toString()}`
        );

        reportData = getReportPayload(result);

        updateSummary();
        renderChart();
        renderTransactions();
        updatePeriodLabel();

    } catch (error) {
        console.error("Gagal memuat laporan:", error);

        reportData = {
            summary: {},
            transactions: [],
            dailySales: [],
            truncated: false
        };

        updateSummary();
        destroyChart();

        showTableMessage(error.message);

        el.reportCount.textContent =
            "Laporan gagal dimuat.";

        if (error.message !== "Sesi login telah berakhir.") {
            window.alert(
                `Gagal memuat laporan: ${error.message}`
            );
        }

    } finally {
        isLoading = false;

        el.filterButton.disabled = false;

        el.filterButton.innerHTML =
            '<i class="bi bi-search"></i> Tampilkan';
    }
}

// =========================================
// EXPORT EXCEL & PDF
// =========================================

async function exportReport(format) {
    if (isExporting || isLoading || !isAdmin()) {
        return;
    }

    if (!["excel", "pdf"].includes(format)) {
        return;
    }

    let params;

    try {
        params = getDateParams();

    } catch (error) {
        window.alert(error.message);
        return;
    }

    const button = format === "excel"
        ? el.excelButton
        : el.pdfButton;

    const originalContent = button.innerHTML;

    isExporting = true;

    el.excelButton.disabled = true;
    el.pdfButton.disabled = true;

    button.innerHTML =
        '<i class="bi bi-arrow-repeat"></i> Menyiapkan...';

    let objectUrl = null;

    try {
        const query = new URLSearchParams(params);

        const response = await fetch(
            `${API_URL}/reports/sales/${format}?${query.toString()}`,
            {
                method: "GET",
                credentials: "same-origin",

                headers: {
                    Accept: format === "excel"
                        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        : "application/pdf"
                }
            }
        );

        if (response.status === 401) {
            window.location.replace("/login.html");

            throw new Error("Sesi login telah berakhir.");
        }

        if (response.status === 403) {
            throw new Error(
                "Kamu tidak memiliki akses ekspor laporan."
            );
        }

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));

            throw new Error(
                error.message ||
                "Gagal mengekspor laporan."
            );
        }

        const blob = await response.blob();

        if (!blob.size) {
            throw new Error(
                "File laporan yang diterima kosong."
            );
        }

        const expectedType = format === "excel"
            ? "spreadsheetml"
            : "application/pdf";

        const actualType = response.headers.get("Content-Type") || "";

        if (
            actualType &&
            !actualType.includes(expectedType) &&
            !actualType.includes("application/octet-stream")
        ) {
            throw new Error(
                "Format file yang diterima tidak sesuai."
            );
        }

        objectUrl = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = objectUrl;

        link.download =
            `laporan-penjualan-${params.startDate}-${params.endDate}.${format === "excel" ? "xlsx" : "pdf"}`;

        document.body.appendChild(link);
        link.click();
        link.remove();

    } catch (error) {
        console.error("Ekspor laporan gagal:", error);

        if (error.message !== "Sesi login telah berakhir.") {
            window.alert(
                `Ekspor gagal: ${error.message}`
            );
        }

    } finally {
        if (objectUrl) {
            window.setTimeout(() => {
                URL.revokeObjectURL(objectUrl);
            }, 1000);
        }

        isExporting = false;

        el.excelButton.disabled = false;
        el.pdfButton.disabled = false;

        button.innerHTML = originalContent;
    }
}

// =========================================
// LOGOUT
// =========================================

async function logoutUser() {
    if (!window.confirm("Apakah kamu yakin ingin keluar?")) {
        return;
    }

    const button = getElement("logoutButton");

    if (button) {
        button.disabled = true;
    }

    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        window.location.replace("/login.html");

    } catch (error) {
        if (error.message !== "Sesi login telah berakhir.") {
            window.alert(
                `Gagal logout: ${error.message}`
            );

            if (button) {
                button.disabled = false;
            }
        }
    }
}

// =========================================
// SIDEBAR
// =========================================

function setupSidebar() {
    const sidebar = getElement("sidebar");
    const overlay = getElement("sidebarOverlay");
    const menuToggle = getElement("menuToggle");

    function closeSidebar() {
        sidebar.classList.remove("open");
        overlay.classList.remove("show");

        menuToggle.setAttribute(
            "aria-expanded",
            "false"
        );
    }

    function toggleSidebar() {
        const isOpen = sidebar.classList.toggle("open");

        overlay.classList.toggle("show", isOpen);

        menuToggle.setAttribute(
            "aria-expanded",
            String(isOpen)
        );
    }

    menuToggle.addEventListener(
        "click",
        toggleSidebar
    );

    overlay.addEventListener(
        "click",
        closeSidebar
    );

    document.querySelectorAll(
        ".sidebar-nav .nav-link"
    ).forEach(link => {
        link.addEventListener(
            "click",
            closeSidebar
        );
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeSidebar();
        }
    });

    window.addEventListener("resize", () => {
        if (window.innerWidth > 768) {
            closeSidebar();
        }
    });
}

// =========================================
// EVENT LISTENERS
// =========================================

function setupEvents() {
    el.filterForm.addEventListener("submit", event => {
        event.preventDefault();
        loadReport();
    });

    el.resetButton.addEventListener("click", () => {
        el.startDate.value = getFirstDayOfMonth();
        el.endDate.value = getTodayLocal();

        loadReport();
    });

    el.excelButton.addEventListener("click", () => {
        exportReport("excel");
    });

    el.pdfButton.addEventListener("click", () => {
        exportReport("pdf");
    });

    getElement("logoutButton").addEventListener(
        "click",
        logoutUser
    );

    setupSidebar();
}

// =========================================
// INITIALIZATION
// =========================================

async function initializeReports() {
    try {
        validateElements();

        getElement("currentDate").textContent =
            new Intl.DateTimeFormat("id-ID", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            }).format(new Date());

        el.startDate.value = getFirstDayOfMonth();
        el.endDate.value = getTodayLocal();

        setupEvents();

        const authenticated = await loadUserProfile();

        if (!authenticated) return;

        await loadReport();

    } catch (error) {
        console.error(
            "Inisialisasi halaman laporan gagal:",
            error
        );

        if (error.message !== "Sesi login telah berakhir.") {
            window.alert(
                `Halaman laporan gagal dimuat: ${error.message}`
            );
        }
    }
}

document.addEventListener(
    "DOMContentLoaded",
    initializeReports
);
