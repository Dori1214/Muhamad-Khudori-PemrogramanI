
"use strict";

const API_URL = "/api";

const state = {
    sales: [],
    filteredSales: [],
    isLoading: false,
    activeSaleId: null,
    activeSale: null,
    storeSettings: null
};

const el = {
    tableBody: document.getElementById("salesTableBody"),
    search: document.getElementById("salesSearch"),
    statusFilter: document.getElementById("statusFilter"),
    totalTransactions: document.getElementById("totalTransactions"),
    totalRevenue: document.getElementById("totalRevenue"),
    completedTransactions: document.getElementById("completedTransactions"),
    salesCount: document.getElementById("salesCount"),
    refreshButton: document.getElementById("refreshButton"),
    modal: document.getElementById("saleDetailModal"),
    detailInvoice: document.getElementById("detailInvoice"),
    detailContent: document.getElementById("saleDetailContent"),
    closeDetailModal: document.getElementById("closeDetailModal"),
    userName: document.getElementById("userName"),
    userRole: document.getElementById("userRole"),
    userAvatar: document.getElementById("userAvatar"),
    sidebar: document.getElementById("sidebar"),
    sidebarOverlay: document.getElementById("sidebarOverlay"),
    menuToggle: document.getElementById("menuToggle"),
    logoutButton: document.getElementById("logoutButton")
};

/* ========================================
   HELPER
======================================== */

function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(Number(value) || 0);
}

function formatCurrency(value, currency = "IDR") {
    const validCurrency = ["IDR", "USD"].includes(currency)
        ? currency
        : "IDR";

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: validCurrency,
        maximumFractionDigits: validCurrency === "IDR" ? 0 : 2
    }).format(Number(value) || 0);
}

function formatDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    }).format(date);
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

function getArray(result, keys = []) {
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.data)) return result.data;

    for (const key of keys) {
        if (Array.isArray(result?.[key])) return result[key];
        if (Array.isArray(result?.data?.[key])) {
            return result.data[key];
        }
    }

    return [];
}

function getSaleId(sale) {
    return String(sale?.id ?? sale?.sale_id ?? "");
}

function getInvoice(sale) {
    return sale.invoice_number ??
        sale.invoiceNumber ??
        `INV-${getSaleId(sale)}`;
}

function getCustomerName(sale) {
    return sale.customer_name ??
        sale.customerName ??
        "Pelanggan umum";
}

function getCashierName(sale) {
    return sale.cashier_name ??
        sale.user_name ??
        sale.cashierName ??
        "-";
}

function getSaleTotal(sale) {
    return Number(
        sale.net_total ??
        sale.total ??
        sale.total_amount ??
        0
    );
}

function getSaleStatus(sale) {
    return String(sale?.status ?? "completed").toLowerCase();
}

function statusLabel(status) {
    const labels = {
        completed: "Selesai",
        cancelled: "Dibatalkan",
        refunded: "Dikembalikan"
    };

    return labels[status] || status;
}

function setButtonLoading(button, isLoading, defaultText) {
    if (!button) return;

    button.disabled = isLoading;
    button.setAttribute("aria-busy", String(isLoading));

    if (isLoading) {
        button.dataset.originalText = button.innerHTML;
        button.innerHTML = '<i class="bi bi-arrow-repeat"></i>';
    } else if (button.dataset.originalText) {
        button.innerHTML = button.dataset.originalText;
        delete button.dataset.originalText;
    } else if (defaultText) {
        button.innerHTML = defaultText;
    }
}

/* ========================================
   API REQUEST
======================================== */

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

    const result = await response.json().catch(() => ({}));

    if (response.status === 401) {
        window.location.href = "/login.html";
        throw new Error("Sesi login telah berakhir.");
    }

    if (!response.ok) {
        throw new Error(
            result.message || `Permintaan gagal (${response.status})`
        );
    }

    return result;
}

/* ========================================
   STORE SETTINGS FOR RECEIPT
======================================== */


async function loadReceiptSettings() {
    if (state.storeSettings) {
        return state.storeSettings;
    }

    try {
        const result = await apiRequest("/settings/receipt");

        const settings =
            result?.data?.settings ??
            result?.settings ??
            result?.data ??
            result;

        const currency = String(
            settings.currency || "IDR"
        ).toUpperCase();

        state.storeSettings = {
            storeName:
                settings.store_name ??
                settings.name ??
                "UMKMFlow Store",

            address:
                settings.store_address ??
                settings.address ??
                "",

            description:
                settings.store_description ??
                settings.description ??
                "",

            currency: ["IDR", "USD"].includes(currency)
                ? currency
                : "IDR",

            taxPercentage: Number(
                settings.tax_percentage ?? 0
            )
        };
    } catch (error) {
        if (error.message === "Sesi login telah berakhir.") {
            throw error;
        }

        console.warn(
            "Pengaturan toko tidak dapat dimuat:",
            error.message
        );

        state.storeSettings = {
            storeName: "UMKMFlow Store",
            address: "",
            description: "",
            currency: "IDR",
            taxPercentage: 0
        };
    }

    return state.storeSettings;
}

/* ========================================
   USER PROFILE
======================================== */

async function loadUserProfile() {
    try {
        const result = await apiRequest("/auth/me");

        const user =
            result.user ??
            result.data?.user ??
            result.data ??
            result;

        const userName =
            user.name ??
            user.full_name ??
            user.username ??
            "Pengguna";

        const userRole = String(user.role ?? "").toLowerCase();

        el.userName.textContent = userName;

        el.userRole.textContent =
            userRole === "admin" ? "Admin" : "Kasir";

        el.userAvatar.textContent =
            userName.charAt(0).toUpperCase();

        document.querySelectorAll("[data-admin-only]").forEach(item => {
            item.hidden = userRole !== "admin";
        });

        return true;
    } catch (error) {
        if (error.message !== "Sesi login telah berakhir.") {
            console.error("Gagal memuat profil:", error);
            window.location.href = "/login.html";
        }

        return false;
    }
}

/* ========================================
   LOAD SALES
======================================== */

async function loadSales() {
    if (state.isLoading) return;

    state.isLoading = true;

    setButtonLoading(el.refreshButton, true);

    el.tableBody.innerHTML = `
        <tr>
            <td colspan="7" class="table-message">
                Memuat data transaksi...
            </td>
        </tr>
    `;

    try {
        const result = await apiRequest("/sales");

        state.sales = getArray(result, ["sales"]);

        updateStatistics();
        applyFilters();
    } catch (error) {
        console.error("Gagal memuat transaksi:", error);

        el.tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="table-message">
                    ${escapeHTML(error.message)}
                </td>
            </tr>
        `;

        el.salesCount.textContent =
            "Data transaksi gagal dimuat";
    } finally {
        state.isLoading = false;
        setButtonLoading(el.refreshButton, false);
    }
}

/* ========================================
   STATISTICS
======================================== */

function updateStatistics() {
    const completed = state.sales.filter(
        sale => getSaleStatus(sale) === "completed"
    );

    const revenue = completed.reduce(
        (sum, sale) => sum + getSaleTotal(sale),
        0
    );

    el.totalTransactions.textContent =
        state.sales.length.toLocaleString("id-ID");

    el.totalRevenue.textContent = formatRupiah(revenue);

    el.completedTransactions.textContent =
        completed.length.toLocaleString("id-ID");
}

/* ========================================
   SEARCH AND FILTER
======================================== */

function applyFilters() {
    const keyword = el.search.value.trim().toLowerCase();
    const selectedStatus = el.statusFilter.value;

    state.filteredSales = state.sales.filter(sale => {
        const invoice = String(getInvoice(sale)).toLowerCase();
        const customer = String(getCustomerName(sale)).toLowerCase();
        const cashier = String(getCashierName(sale)).toLowerCase();

        const matchesSearch =
            invoice.includes(keyword) ||
            customer.includes(keyword) ||
            cashier.includes(keyword);

        const matchesStatus =
            selectedStatus === "all" ||
            getSaleStatus(sale) === selectedStatus;

        return matchesSearch && matchesStatus;
    });

    renderSales();
}

/* ========================================
   RENDER SALES
======================================== */

function renderSales() {
    if (!state.filteredSales.length) {
        el.tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="table-message">
                    Tidak ada transaksi yang sesuai.
                </td>
            </tr>
        `;

        el.salesCount.textContent =
            `Menampilkan 0 dari ${state.sales.length} transaksi`;

        return;
    }

    el.tableBody.innerHTML = state.filteredSales.map(sale => {
        const id = getSaleId(sale);
        const status = getSaleStatus(sale);

        return `
            <tr>
                <td>
                    <span class="invoice-number">
                        ${escapeHTML(getInvoice(sale))}
                    </span>
                </td>

                <td>
                    ${escapeHTML(formatDate(
                        sale.created_at ?? sale.createdAt
                    ))}
                </td>

                <td>${escapeHTML(getCustomerName(sale))}</td>

                <td>${escapeHTML(getCashierName(sale))}</td>

                <td>
                    <span class="sale-total">
                        ${formatRupiah(getSaleTotal(sale))}
                    </span>
                </td>

                <td>
                    <span class="status-badge ${escapeHTML(status)}">
                        ${escapeHTML(statusLabel(status))}
                    </span>
                </td>

                <td>
                    <button
                        type="button"
                        class="detail-button"
                        data-detail-id="${escapeHTML(id)}"
                        aria-label="Lihat detail transaksi ${escapeHTML(getInvoice(sale))}"
                    >
                        <i class="bi bi-eye"></i>
                        Detail
                    </button>
                </td>
            </tr>
        `;
    }).join("");

    el.salesCount.textContent =
        `Menampilkan ${state.filteredSales.length} dari ${state.sales.length} transaksi`;
}

/* ========================================
   DETAIL MODAL
======================================== */

function openDetailModal() {
    el.modal.classList.add("show");
    el.modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    el.closeDetailModal.focus();
}

function closeDetailModal() {
    el.modal.classList.remove("show");
    el.modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";

    state.activeSale = null;

    const activeButton = document.querySelector(
        `.detail-button[data-detail-id="${CSS.escape(state.activeSaleId ?? "")}"]`
    );

    if (activeButton) activeButton.focus();
}

function renderSaleDetail(result) {
    const data = result.data ?? result.sale ?? result;
    const sale = data.sale ?? data;

    const items =
        data.items ??
        data.details ??
        data.sale_details ??
        [];

    const payments = data.payments ?? [];

    state.activeSale = {
        sale,
        items,
        payments
    };

    const invoice = getInvoice(sale);
    const status = getSaleStatus(sale);

    el.detailInvoice.textContent = invoice;

    const itemRows = items.length
        ? items.map(item => {
            const name =
                item.product_name ??
                item.name ??
                "Produk";

            const quantity = Number(item.quantity) || 0;

            const price = Number(
                item.selling_price ??
                item.price ??
                0
            );

            const subtotal = Number(
                item.subtotal ??
                price * quantity
            );

            return `
                <tr>
                    <td>${escapeHTML(name)}</td>
                    <td>${quantity.toLocaleString("id-ID")}</td>
                    <td>${formatRupiah(price)}</td>
                    <td>${formatRupiah(subtotal)}</td>
                </tr>
            `;
        }).join("")
        : `
            <tr>
                <td colspan="4" class="table-message">
                    Detail produk tidak tersedia.
                </td>
            </tr>
        `;

    const paymentRows = payments.map(payment => `
        <div class="detail-info-item">
            <span>Metode pembayaran</span>
            <strong>
                ${escapeHTML(
                    payment.method ??
                    payment.payment_method ??
                    "-"
                )}
            </strong>
        </div>

        <div class="detail-info-item">
            <span>Jumlah pembayaran</span>
            <strong>${formatRupiah(payment.amount)}</strong>
        </div>
    `).join("");

    const subtotal = Number(sale.subtotal) || 0;
    const discount = Number(sale.discount) || 0;
    const tax = Number(sale.tax) || 0;
    const total = getSaleTotal(sale);

    const canPrint = status === "completed";

    const paidAmount = Number(
        sale.paid_amount ??
        sale.paidAmount ??
        payments.reduce(
            (sum, payment) => sum + Number(payment.amount || 0),
            0
        )
    );

    const changeAmount = Number(
        sale.change_amount ??
        sale.changeAmount ??
        Math.max(0, paidAmount - total)
    );

    el.detailContent.innerHTML = `
        <section class="detail-section">
            <h3>Informasi Transaksi</h3>

            <div class="detail-info-grid">
                <div class="detail-info-item">
                    <span>Tanggal transaksi</span>
                    <strong>
                        ${escapeHTML(formatDate(
                            sale.created_at ?? sale.createdAt
                        ))}
                    </strong>
                </div>

                <div class="detail-info-item">
                    <span>Status</span>
                    <strong>${escapeHTML(statusLabel(status))}</strong>
                </div>

                <div class="detail-info-item">
                    <span>Pelanggan</span>
                    <strong>${escapeHTML(getCustomerName(sale))}</strong>
                </div>

                <div class="detail-info-item">
                    <span>Kasir</span>
                    <strong>${escapeHTML(getCashierName(sale))}</strong>
                </div>
            </div>
        </section>

        <section class="detail-section">
            <h3>Produk yang Dibeli</h3>

            <div class="sales-table-wrapper">
                <table class="detail-items-table">
                    <thead>
                        <tr>
                            <th>Produk</th>
                            <th>Qty</th>
                            <th>Harga</th>
                            <th>Subtotal</th>
                        </tr>
                    </thead>

                    <tbody>${itemRows}</tbody>
                </table>
            </div>
        </section>

        <section class="detail-section">
            <h3>Ringkasan Pembayaran</h3>

            <div class="detail-total">
                <span>Subtotal</span>
                <strong>${formatRupiah(subtotal)}</strong>
            </div>

            <div class="detail-total">
                <span>Diskon</span>
                <strong>${formatRupiah(discount)}</strong>
            </div>

            <div class="detail-total">
                <span>Pajak</span>
                <strong>${formatRupiah(tax)}</strong>
            </div>

            <div class="detail-total">
                <span>Total</span>
                <strong>${formatRupiah(total)}</strong>
            </div>

            <div class="detail-total">
                <span>Uang diterima</span>
                <strong>${formatRupiah(paidAmount)}</strong>
            </div>

            <div class="detail-total">
                <span>Kembalian</span>
                <strong>${formatRupiah(changeAmount)}</strong>
            </div>

            ${
                paymentRows
                    ? `<div class="detail-info-grid">${paymentRows}</div>`
                    : ""
            }
        </section>

        <div class="receipt-actions">
            <button
                type="button"
                class="print-receipt-button"
                id="printReceiptButton"
                ${canPrint ? "" : "disabled"}
                title="${
                    canPrint
                        ? "Cetak struk transaksi"
                        : "Struk hanya tersedia untuk transaksi selesai"
                }"
            >
                <i class="bi bi-printer"></i>
                Cetak Struk
            </button>
        </div>

        ${
            !canPrint
                ? `<p class="receipt-disabled-note">
                    Struk hanya dapat dicetak untuk transaksi yang sudah selesai.
                </p>`
                : ""
        }
    `;
}

async function openSaleDetail(id) {
    state.activeSaleId = String(id);
    state.activeSale = null;

    openDetailModal();

    el.detailInvoice.textContent = "Memuat...";
    el.detailContent.innerHTML = `
        <div class="table-message">
            Memuat detail transaksi...
        </div>
    `;

    try {
        const result = await apiRequest(
            `/sales/${encodeURIComponent(id)}`
        );

        renderSaleDetail(result);
    } catch (error) {
        console.error("Gagal memuat detail transaksi:", error);

        el.detailContent.innerHTML = `
            <div class="table-message">
                ${escapeHTML(error.message)}
            </div>
        `;
    }
}

async function printReceipt() {
    if (!state.activeSale) {
        alert("Data transaksi tidak tersedia.");
        return;
    }

    const { sale, items = [], payments = [] } = state.activeSale;

    if (getSaleStatus(sale) !== "completed") {
        alert("Struk hanya dapat dicetak untuk transaksi yang sudah selesai.");
        return;
    }

    const printWindow = window.open("", "_blank", "width=420,height=700");

    if (!printWindow) {
        alert("Jendela cetak diblokir. Izinkan pop-up untuk UMKMFlow.");
        return;
    }

    const button = document.getElementById("printReceiptButton");

    if (button) {
        button.disabled = true;
        button.innerHTML = '<i class="bi bi-arrow-repeat"></i> Menyiapkan...';
    }

    try {
        const settings = await loadReceiptSettings();

        const currency = settings.currency || "IDR";
        const invoice = getInvoice(sale);
        const customer = getCustomerName(sale);
        const cashier = getCashierName(sale);

        const transactionDate = formatDate(
            sale.created_at ?? sale.createdAt
        );

        const subtotal = Number(sale.subtotal) || 0;
        const discount = Number(sale.discount) || 0;
        const tax = Number(sale.tax) || 0;
        const total = getSaleTotal(sale);

        const paidAmount = Number(
            sale.paid_amount ??
            sale.paidAmount ??
            payments.reduce(
                (sum, payment) => sum + Number(payment.amount || 0),
                0
            )
        );

        const changeAmount = Number(
            sale.change_amount ??
            sale.changeAmount ??
            Math.max(0, paidAmount - total)
        );

        const paymentMethod = payments
            .map(payment =>
                payment.method ??
                payment.payment_method ??
                ""
            )
            .filter(Boolean)
            .join(", ") || sale.payment_method || "-";

        const money = value =>
            escapeHTML(formatCurrency(value, currency));

        const productRows = items.length
            ? items.map(item => {
                const name =
                    item.product_name ??
                    item.name ??
                    "Produk";

                const quantity = Number(item.quantity) || 0;

                const price = Number(
                    item.selling_price ??
                    item.price ??
                    0
                );

                const itemSubtotal = Number(
                    item.subtotal ?? price * quantity
                );

                return `
                    <div class="product">
                        <div class="product-name">
                            ${escapeHTML(name)}
                        </div>

                        <div class="product-detail">
                            <span>
                                ${quantity.toLocaleString("id-ID")} x ${money(price)}
                            </span>
                            <span class="product-total">
                                ${money(itemSubtotal)}
                            </span>
                        </div>
                    </div>
                `;
            }).join("")
            : `<div class="empty">Detail produk tidak tersedia.</div>`;

        const receiptHTML = `
            <!DOCTYPE html>
            <html lang="id">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Struk ${escapeHTML(invoice)}</title>

                <style>
                    @page {
                        size: 80mm auto;
                        margin: 3mm;
                    }

                    * {
                        box-sizing: border-box;
                    }

                    html,
                    body {
                        margin: 0;
                        padding: 0;
                        background: #fff;
                        color: #000;
                    }

                    body {
                        width: 74mm;
                        margin: 0 auto;
                        font-family: "Courier New", monospace;
                        font-size: 10px;
                        line-height: 1.3;
                        font-weight: 400;
                    }

                    .receipt {
                        width: 100%;
                        padding: 2mm 0;
                    }

                    /* HEADER TOKO */

                    .store-header {
                        text-align: center;
                        padding-bottom: 5px;
                    }

                    .store-name {
                        margin: 0 0 3px;
                        font-size: 16px;
                        line-height: 1.2;
                        font-weight: 900;
                        text-transform: uppercase;
                        overflow-wrap: anywhere;
                    }

                    .store-address,
                    .store-description {
                        margin: 2px 0;
                        font-size: 9px;
                        line-height: 1.3;
                        overflow-wrap: anywhere;
                    }

                    /* GARIS PEMISAH */

                    .divider {
                        border: 0;
                        border-top: 1px dashed #000;
                        margin: 6px 0;
                    }

                    .solid-divider {
                        border-top-style: solid;
                    }

                    /* INFORMASI TRANSAKSI */

                    .info-row {
                        display: flex;
                        justify-content: space-between;
                        gap: 5px;
                        margin: 2px 0;
                    }

                    .info-label {
                        white-space: nowrap;
                    }

                    .info-value {
                        text-align: right;
                        overflow-wrap: anywhere;
                    }

                    /* PRODUK */

                    .section-title {
                        margin: 5px 0;
                        font-size: 10px;
                        font-weight: bold;
                        text-transform: uppercase;
                    }

                    .product {
                        margin: 5px 0;
                    }

                    .product-name {
                        font-size: 10px;
                        font-weight: bold;
                        overflow-wrap: anywhere;
                    }

                    .product-detail {
                        display: flex;
                        justify-content: space-between;
                        align-items: flex-start;
                        gap: 5px;
                        margin-top: 1px;
                        font-size: 9px;
                    }

                    .product-detail > span:first-child {
                        flex: 1;
                    }

                    .product-total {
                        text-align: right;
                        white-space: nowrap;
                    }

                    .empty {
                        text-align: center;
                        padding: 5px 0;
                    }

                    /* RINGKASAN */

                    .summary-row {
                        display: flex;
                        justify-content: space-between;
                        gap: 5px;
                        margin: 3px 0;
                    }

                    .summary-row span:first-child {
                        flex: 1;
                    }

                    .summary-row strong {
                        text-align: right;
                        white-space: nowrap;
                    }

                    .grand-total {
                        padding: 5px 0;
                        margin: 5px 0;
                        border-top: 1px solid #000;
                        border-bottom: 1px solid #000;
                        font-size: 13px;
                        font-weight: bold;
                    }

                    .grand-total strong {
                        font-size: 13px;
                    }

                    /* PEMBAYARAN */

                    .payment-title {
                        margin: 6px 0 4px;
                        font-weight: bold;
                        text-transform: uppercase;
                    }

                    /* FOOTER */

                    .receipt-footer {
                        margin-top: 8px;
                        text-align: center;
                    }

                    .thank-you {
                        margin: 4px 0;
                        font-size: 11px;
                        font-weight: bold;
                        text-transform: uppercase;
                    }

                    .footer-message {
                        margin: 2px 0;
                        font-size: 9px;
                    }

                    .footer-system {
                        margin-top: 6px;
                        font-size: 8px;
                    }

                    @media screen {
                        body {
                            padding: 10px 0;
                        }

                        .receipt {
                            padding: 8px;
                        }
                    }

                    @media print {
                        html,
                        body {
                            width: 74mm;
                            margin: 0;
                            padding: 0;
                        }

                        .receipt {
                            padding: 0;
                        }
                    }
                </style>
            </head>

            <body>
                <main class="receipt">

                    <header class="store-header">
                        <h1 class="store-name">
                            ${escapeHTML(settings.storeName)}
                        </h1>

                        ${
                            settings.address
                                ? `<p class="store-address">${escapeHTML(settings.address)}</p>`
                                : ""
                        }

                        ${
                            settings.description
                                ? `<p class="store-description">${escapeHTML(settings.description)}</p>`
                                : ""
                        }
                    </header>

                    <hr class="divider solid-divider">

                    <section>
                        <div class="info-row">
                            <span class="info-label">No. Transaksi</span>
                            <strong class="info-value">${escapeHTML(invoice)}</strong>
                        </div>

                        <div class="info-row">
                            <span class="info-label">Tanggal</span>
                            <span class="info-value">${escapeHTML(transactionDate)}</span>
                        </div>

                        <div class="info-row">
                            <span class="info-label">Kasir</span>
                            <span class="info-value">${escapeHTML(cashier)}</span>
                        </div>

                        <div class="info-row">
                            <span class="info-label">Pelanggan</span>
                            <span class="info-value">${escapeHTML(customer)}</span>
                        </div>
                    </section>

                    <hr class="divider">

                    <section>
                        ${productRows}
                    </section>

                    <hr class="divider">

                    <section>
                        <div class="summary-row">
                            <span>Subtotal</span>
                            <strong>${money(subtotal)}</strong>
                        </div>

                        ${
                            discount > 0
                                ? `
                                    <div class="summary-row">
                                        <span>Diskon</span>
                                        <strong>-${money(discount)}</strong>
                                    </div>
                                `
                                : ""
                        }

                        ${
                            tax > 0
                                ? `
                                    <div class="summary-row">
                                        <span>Pajak</span>
                                        <strong>${money(tax)}</strong>
                                    </div>
                                `
                                : ""
                        }

                        <div class="summary-row grand-total">
                            <span>TOTAL</span>
                            <strong>${money(total)}</strong>
                        </div>
                    </section>

                    <section>
                        <div class="payment-title">Pembayaran</div>

                        <div class="summary-row">
                            <span>Metode</span>
                            <strong>${escapeHTML(paymentMethod)}</strong>
                        </div>

                        <div class="summary-row">
                            <span>Uang diterima</span>
                            <strong>${money(paidAmount)}</strong>
                        </div>

                        <div class="summary-row">
                            <span>Kembalian</span>
                            <strong>${money(changeAmount)}</strong>
                        </div>
                    </section>

                    <hr class="divider">

                    <footer class="receipt-footer">
                        <p class="thank-you">Terima Kasih!</p>
                        <p class="footer-message">Selamat berbelanja kembali.</p>
                        <p class="footer-message">Simpan struk ini sebagai bukti transaksi.</p>
                        <p class="footer-system">Powered by UMKMFlow</p>
                    </footer>

                </main>
            </body>
            </html>
        `;

        printWindow.document.open();
        printWindow.document.write(receiptHTML);
        printWindow.document.close();

        // Cetak satu kali setelah konten selesai dirender.
        printWindow.setTimeout(() => {
            if (!printWindow.closed) {
                printWindow.focus();
                printWindow.print();
            }
        }, 500);

    } catch (error) {
        console.error("Gagal menyiapkan struk:", error);

        if (!printWindow.closed) {
            printWindow.close();
        }

        alert("Gagal menyiapkan struk: " + error.message);

    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = '<i class="bi bi-printer"></i> Cetak Struk';
        }
    }
}

/* ========================================
   SIDEBAR
======================================== */

function closeSidebar() {
    el.sidebar.classList.remove("active");
    el.sidebarOverlay.classList.remove("active");
    el.menuToggle.setAttribute("aria-expanded", "false");
}

function toggleSidebar() {
    const isActive = el.sidebar.classList.toggle("active");

    el.sidebarOverlay.classList.toggle("active", isActive);
    el.menuToggle.setAttribute("aria-expanded", String(isActive));
}

/* ========================================
   LOGOUT
======================================== */

async function logout() {
    if (!confirm("Apakah kamu yakin ingin keluar?")) return;

    el.logoutButton.disabled = true;

    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        window.location.href = "/login.html";
    } catch (error) {
        console.error("Logout gagal:", error);
        alert(error.message);
        el.logoutButton.disabled = false;
    }
}

/* ========================================
   EVENTS
======================================== */

function setupEvents() {
    el.search.addEventListener("input", applyFilters);

    el.statusFilter.addEventListener("change", applyFilters);

    el.refreshButton.addEventListener("click", loadSales);

    el.tableBody.addEventListener("click", event => {
        const button = event.target.closest("[data-detail-id]");

        if (button) {
            openSaleDetail(button.dataset.detailId);
        }
    });

    el.detailContent.addEventListener("click", event => {
        const button = event.target.closest("#printReceiptButton");

        if (button && !button.disabled) {
            printReceipt();
        }
    });

    el.closeDetailModal.addEventListener(
        "click",
        closeDetailModal
    );

    el.modal.addEventListener("click", event => {
        if (event.target === el.modal) {
            closeDetailModal();
        }
    });

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            el.modal.classList.contains("show")
        ) {
            closeDetailModal();
        }
    });

    el.logoutButton.addEventListener("click", logout);

    el.menuToggle.addEventListener("click", toggleSidebar);

    el.sidebarOverlay.addEventListener("click", closeSidebar);

    el.sidebar.querySelectorAll(".nav-link").forEach(link => {
        link.addEventListener("click", closeSidebar);
    });
}

function showCurrentDate() {
    const currentDate = document.getElementById("currentDate");

    if (!currentDate) return;

    currentDate.textContent = new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());
}

/* ========================================
   INITIALIZATION
======================================== */

async function initializeSalesPage() {
    showCurrentDate();
    setupEvents();

    const isLoggedIn = await loadUserProfile();

    if (!isLoggedIn) return;

    await loadSales();
}

document.addEventListener(
    "DOMContentLoaded",
    initializeSalesPage
);
