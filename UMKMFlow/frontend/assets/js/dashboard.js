
"use strict";

// ==========================================
// KONFIGURASI
// ==========================================

const API_URL = "/api";

const currencyFormatter = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
});

function formatRupiah(value) {
    return currencyFormatter.format(Number(value) || 0);
}

function formatNumber(value) {
    return new Intl.NumberFormat("id-ID").format(
        Number(value) || 0
    );
}

function formatDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function isAdmin(user) {
    return String(user?.role || "").toLowerCase() === "admin";
}

// ==========================================
// API REQUEST
// ==========================================

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "same-origin",
        ...options,
        headers: {
            ...(options.body ? {
                "Content-Type": "application/json"
            } : {}),
            ...options.headers
        }
    });

    const result = await response.json().catch(() => ({
        success: false,
        message: "Respons server tidak valid."
    }));

    if (response.status === 401) {
        window.location.replace("/login.html");

        throw new Error(
            "Sesi berakhir. Silakan login kembali."
        );
    }

    if (!response.ok) {
        throw new Error(
            result.message || "Terjadi kesalahan."
        );
    }

    return result;
}

// ==========================================
// VERIFIKASI LOGIN
// ==========================================

async function verifyLogin() {
    const result = await apiRequest("/auth/me");

    const user =
        result.data?.user ||
        result.data ||
        result.user;

    if (!user || !user.id || !user.role) {
        throw new Error(
            "Data pengguna tidak ditemukan."
        );
    }

    return user;
}

// ==========================================
// PROFIL
// ==========================================

function displayCurrentDate() {
    const element = document.getElementById("currentDate");

    if (!element) return;

    element.textContent = new Date().toLocaleDateString(
        "id-ID",
        {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    );
}

function displayUserProfile(user) {
    const name = user.name || "Pengguna";
    const admin = isAdmin(user);

    const nameElement = document.getElementById("userName");
    const roleElement = document.getElementById("userRole");
    const avatarElement = document.querySelector(".avatar");

    if (nameElement) {
        nameElement.textContent = name;
    }

    if (roleElement) {
        roleElement.textContent = admin ? "Admin" : "Kasir";
    }

    if (avatarElement) {
        avatarElement.textContent = name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(word => word[0])
            .join("")
            .toUpperCase();
    }
}

// ==========================================
// LABEL DASHBOARD BERDASARKAN ROLE
// ==========================================

function updateDashboardLabels(user) {
    const admin = isAdmin(user);

    const welcomeLabel = document.querySelector(
        ".welcome-label"
    );

    const welcomeTitle = document.querySelector(
        ".welcome-section h2"
    );

    const welcomeDescription = document.querySelector(
        ".welcome-section p"
    );

    if (welcomeLabel) {
        welcomeLabel.textContent = admin
            ? "RINGKASAN BISNIS"
            : "AKTIVITAS KASIR";
    }

    if (welcomeTitle) {
        welcomeTitle.textContent = admin
            ? "Selamat Datang di UMKMFlow"
            : "Selamat Bekerja di UMKMFlow";
    }

    if (welcomeDescription) {
        welcomeDescription.textContent = admin
            ? "Pantau aktivitas bisnis dan kelola operasional tokomu dalam satu tempat."
            : "Pantau aktivitas penjualan dan informasi operasional tokomu.";
    }

    // Label statistik
    const statLabels = document.querySelectorAll(
        ".stat-card .stat-label"
    );

    const statDescriptions = document.querySelectorAll(
        ".stat-card .stat-description"
    );

    if (statLabels[2]) {
        statLabels[2].textContent = admin
            ? "Pendapatan Hari Ini"
            : "Pendapatan Saya Hari Ini";
    }

    if (statDescriptions[2]) {
        statDescriptions[2].textContent = admin
            ? "Total pendapatan bersih"
            : "Pendapatan bersih dari transaksi saya";
    }

    if (statLabels[3]) {
        statLabels[3].textContent = admin
            ? "Transaksi Hari Ini"
            : "Transaksi Saya Hari Ini";
    }

    if (statDescriptions[3]) {
        statDescriptions[3].textContent = admin
            ? "Transaksi tercatat"
            : "Transaksi yang saya buat";
    }

    // Grafik penjualan
    const chartPanel = document.querySelector(
        ".chart-panel"
    );

    const chartTitle = chartPanel?.querySelector(
        ".panel-header h3"
    );

    const chartDescription = chartPanel?.querySelector(
        ".panel-header p"
    );

    if (chartTitle) {
        chartTitle.textContent = admin
            ? "Grafik Penjualan"
            : "Grafik Penjualan Saya";
    }

    if (chartDescription) {
        chartDescription.textContent = admin
            ? "Ringkasan aktivitas penjualan"
            : "Ringkasan penjualan pribadi selama 7 hari";
    }

    // Transaksi terbaru
    const transactionPanel = document.querySelector(
        ".transactions-panel"
    );

    const transactionTitle = transactionPanel?.querySelector(
        ".panel-header h3"
    );

    const transactionDescription = transactionPanel?.querySelector(
        ".panel-header p"
    );

    if (transactionTitle) {
        transactionTitle.textContent = admin
            ? "Transaksi Terbaru"
            : "Transaksi Saya Terbaru";
    }

    if (transactionDescription) {
        transactionDescription.textContent = admin
            ? "Daftar transaksi penjualan terakhir"
            : "Daftar transaksi yang saya lakukan";
    }
}

// ==========================================
// STATISTIK
// ==========================================

function updateStatistics(data, user) {
    const products = data.products || {};
    const customers = data.customers || {};
    const sales = data.sales || {};

    const admin = isAdmin(user);

    const elements = {
        totalProducts: formatNumber(
            products.total_products
        ),

        totalStock: formatNumber(
            products.total_stock
        ),

        todayRevenue: formatRupiah(
            sales.today_revenue
        ),

        totalCustomers: formatNumber(
            customers.total_customers
        ),

        lowStockProducts: formatNumber(
            products.low_stock_products
        ),

        todayTransactions: admin
            ? `${formatNumber(sales.today_transactions)} transaksi hari ini`
            : `${formatNumber(sales.today_transactions)} transaksi saya hari ini`
    };

    Object.entries(elements).forEach(([id, value]) => {
        const element = document.getElementById(id);

        if (element) {
            element.textContent = value;
        }
    });
}

// ==========================================
// GRAFIK PENJUALAN
// ==========================================

let salesChartInstance = null;

function renderSalesChart(chartData = [], user) {
    const canvas = document.getElementById("salesChart");

    if (!canvas || typeof Chart === "undefined") {
        return;
    }

    const admin = isAdmin(user);

    const labels = chartData.map(item => {
        const date = new Date(item.sale_date);

        return Number.isNaN(date.getTime())
            ? "-"
            : date.toLocaleDateString("id-ID", {
                day: "2-digit",
                month: "short"
            });
    });

    const values = chartData.map(
        item => Number(item.total_revenue) || 0
    );

    if (salesChartInstance) {
        salesChartInstance.destroy();
    }

    salesChartInstance = new Chart(canvas, {
        type: "line",

        data: {
            labels,

            datasets: [{
                label: admin
                    ? "Pendapatan"
                    : "Pendapatan Saya",

                data: values,
                borderColor: "#6d9cff",
                backgroundColor: "rgba(79, 140, 255, 0.12)",
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointRadius: 4,
                pointHoverRadius: 6,
                pointBackgroundColor: "#8d75ff"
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
                        color: "#8b9bb4"
                    }
                },

                y: {
                    beginAtZero: true,

                    grid: {
                        color: "rgba(255,255,255,0.06)"
                    },

                    ticks: {
                        color: "#8b9bb4",

                        callback: value =>
                            `Rp ${Number(value).toLocaleString("id-ID")}`
                    }
                }
            }
        }
    });
}

// ==========================================
// STOK MENIPIS
// ==========================================

function renderLowStock(products = []) {
    const container = document.getElementById(
        "lowStockList"
    );

    if (!container) return;

    if (!products.length) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-check-circle"></i>
                <p>Tidak ada produk dengan stok menipis.</p>
            </div>
        `;

        return;
    }

    container.innerHTML = products.map(product => `
        <div class="stock-item">
            <div>
                <strong>${escapeHTML(product.name)}</strong>
                <span>SKU: ${escapeHTML(product.sku || "-")}</span>
            </div>

            <div class="stock-quantity">
                ${formatNumber(product.stock)}
                ${escapeHTML(product.unit || "unit")}
            </div>
        </div>
    `).join("");
}

// ==========================================
// TRANSAKSI TERBARU
// ==========================================

function renderRecentSales(sales = []) {
    const tbody = document.getElementById(
        "recentSalesBody"
    );

    if (!tbody) return;

    if (!sales.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="table-empty">
                    Belum ada transaksi penjualan.
                </td>
            </tr>
        `;

        return;
    }

    const statusLabels = {
        completed: "Selesai",
        cancelled: "Dibatalkan",
        refunded: "Dikembalikan"
    };

    tbody.innerHTML = sales.map(sale => {
        const status = String(
            sale.status || ""
        ).toLowerCase();

        const statusClass = {
            completed: "completed",
            cancelled: "cancelled",
            refunded: "refunded"
        }[status] || "";

        return `
            <tr>
                <td>${escapeHTML(sale.invoice_number || "-")}</td>

                <td>${escapeHTML(sale.customer_name || "Umum")}</td>

                <td>${escapeHTML(sale.cashier_name || "-")}</td>

                <td>${formatDate(sale.created_at)}</td>

                <td>${formatRupiah(
                    sale.net_total ?? sale.total
                )}</td>

                <td>
                    <span class="status-badge ${statusClass}">
                        ${escapeHTML(statusLabels[status] || status || "-")}
                    </span>
                </td>
            </tr>
        `;
    }).join("");
}

// ==========================================
// LOAD DASHBOARD
// ==========================================

async function loadDashboard(user) {
    const result = await apiRequest("/dashboard");

    if (!result.success || !result.data) {
        throw new Error(
            "Data dashboard tidak tersedia."
        );
    }

    const data = result.data;

    updateStatistics(data, user);

    renderSalesChart(
        data.chart || [],
        user
    );

    renderLowStock(
        data.lowStockProducts || []
    );

    renderRecentSales(
        data.recentSales || []
    );
}

// ==========================================
// SIDEBAR DAN NAVIGASI
// ==========================================

function initializeNavigation(user) {
    if (!user || !user.role) return;

    const currentPath = window.location.pathname;

    const normalizedCurrentPath =
        currentPath === "/"
            ? "/index.html"
            : currentPath.replace(/\/+$/, "");

    const admin = isAdmin(user);

    // Sembunyikan menu khusus Admin untuk Kasir.
    document.querySelectorAll("[data-admin-only]").forEach(element => {
        element.hidden = !admin;
    });

    const navigationMap = {
        "Dashboard": "/index.html",
        "Produk": "/pages/products.html",
        "Kategori": "/pages/categories.html",
        "Manajemen Stok": "/pages/stock.html",
        "Kasir / POS": "/pages/pos.html",
        "Penjualan": "/pages/sales.html",
        "Pelanggan": "/pages/customers.html",
        "Refund": "/pages/refunds.html",
        "Laporan": "/pages/reports.html",
        "Pengaturan": "/pages/settings.html",
        "Manajemen Pengguna": "/pages/users.html"
    };

    document.querySelectorAll(
        ".sidebar-nav .nav-link"
    ).forEach(link => {
        const label = link.querySelector("span")
            ?.textContent.trim();

        const target = navigationMap[label];

        if (!target) return;

        link.href = target;

        const isActive =
            normalizedCurrentPath === target;

        link.classList.toggle(
            "active",
            isActive
        );

        if (isActive) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });
}

// ==========================================
// LOGOUT
// ==========================================

function initializeLogout() {
    document.getElementById("logoutButton")
        ?.addEventListener("click", async () => {
            const confirmed = window.confirm(
                "Apakah kamu yakin ingin keluar?"
            );

            if (!confirmed) return;

            try {
                await apiRequest("/auth/logout", {
                    method: "POST"
                });

                window.location.replace("/login.html");

            } catch (error) {
                alert(error.message);
            }
        });
}

// ==========================================
// SIDEBAR RESPONSIVE
// ==========================================

function initializeSidebar() {
    const sidebar = document.getElementById("sidebar");
    const menuToggle = document.getElementById("menuToggle");
    const sidebarOverlay = document.getElementById("sidebarOverlay");

    if (!sidebar || !menuToggle || !sidebarOverlay) {
        return;
    }

    function openSidebar() {
        sidebar.classList.add("open");
        sidebarOverlay.classList.add("show");

        menuToggle.setAttribute(
            "aria-expanded",
            "true"
        );

        document.body.style.overflow = "hidden";
    }

    function closeSidebar() {
        sidebar.classList.remove("open");
        sidebarOverlay.classList.remove("show");

        menuToggle.setAttribute(
            "aria-expanded",
            "false"
        );

        document.body.style.overflow = "";
    }

    menuToggle.addEventListener("click", () => {
        if (sidebar.classList.contains("open")) {
            closeSidebar();
        } else {
            openSidebar();
        }
    });

    sidebarOverlay.addEventListener(
        "click",
        closeSidebar
    );

    sidebar.querySelectorAll(".nav-link").forEach(link => {
        link.addEventListener("click", closeSidebar);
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

    menuToggle.setAttribute(
        "aria-expanded",
        "false"
    );
}

// ==========================================
// INISIALISASI DASHBOARD
// ==========================================

async function initializeDashboard() {
    displayCurrentDate();

    initializeSidebar();
    initializeLogout();

    try {
        const user = await verifyLogin();

        displayUserProfile(user);
        updateDashboardLabels(user);
        initializeNavigation(user);

        await loadDashboard(user);

    } catch (error) {
        console.error(
            "Inisialisasi dashboard:",
            error.message
        );
    }
}

initializeDashboard();
