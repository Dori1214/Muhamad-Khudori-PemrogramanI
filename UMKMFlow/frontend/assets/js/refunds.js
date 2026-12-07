
"use strict";

const API_URL = "/api";

const MAX_QUANTITY_UNITS = 999999999999;

const refundState = {
    refunds: [],
    filteredRefunds: [],
    saleItems: [],
    selectedSale: null,
    saleRequestId: 0,
    detailRequestId: 0,
    processing: false,
    previousFocus: null
};

const refundElements = {
    tableBody: document.getElementById("refundTableBody"),
    search: document.getElementById("refundSearch"),
    methodFilter: document.getElementById("refundMethodFilter"),
    modal: document.getElementById("refundModal"),
    detailModal: document.getElementById("refundDetailModal"),
    form: document.getElementById("refundForm"),
    saleId: document.getElementById("refundSaleId"),
    saveButton: document.getElementById("saveRefundButton")
};

/* ==============================
   GENERAL HELPERS
============================== */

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
        maximumFractionDigits: 0
    }).format(Number.isFinite(amount) ? amount : 0);
}

function formatQuantity(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) return "0";

    return new Intl.NumberFormat("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(number);
}

// Mengubah jumlah desimal menjadi satuan perseratus.
function toQuantityUnits(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number"
    ) {
        return null;
    }

    const text = String(value).trim();

    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [integerPart, decimalPart = ""] = text.split(".");

    const units =
        BigInt(integerPart) * 100n +
        BigInt(decimalPart.padEnd(2, "0"));

    if (
        units <= 0n ||
        units > BigInt(MAX_QUANTITY_UNITS) ||
        units > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        return null;
    }

    return Number(units);
}

// Mengubah satuan perseratus menjadi format desimal.
function fromQuantityUnits(units) {
    if (
        !Number.isSafeInteger(units) ||
        units < 0 ||
        units > MAX_QUANTITY_UNITS
    ) {
        return "0.00";
    }

    const quantity = BigInt(units);

    const integerPart = quantity / 100n;

    const decimalPart = String(
        quantity % 100n
    ).padStart(2, "0");

    return `${integerPart}.${decimalPart}`;
}

function isValidPositiveId(value) {
    return /^[1-9]\d*$/.test(String(value ?? ""));
}

function isValidInvoiceNumber(value) {
    return /^INV-\d{10,}-[A-F0-9]{8}$/i.test(
        String(value ?? "").trim()
    );
}

function normalizeInvoiceNumber(value) {
    return String(value ?? "").trim().toUpperCase();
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

function getErrorMessage(error) {
    return error instanceof Error
        ? error.message
        : "Terjadi kesalahan yang tidak diketahui.";
}

function methodLabel(method) {
    const labels = {
        cash: "Tunai",
        transfer: "Transfer",
        qris: "QRIS",
        other: "Lainnya"
    };

    return labels[method] || method || "-";
}

function showCurrentDate() {
    const element = document.getElementById("currentDate");

    if (!element) return;

    element.textContent = new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());
}

/* ==============================
   API
============================== */

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        credentials: "same-origin",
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
        throw new Error("Sesi login berakhir.");
    }

    if (response.status === 403) {
        throw new Error(
            "Kamu tidak memiliki izin untuk melakukan tindakan ini."
        );
    }

    if (!response.ok || result.success === false) {
        throw new Error(
            result.message || `Permintaan gagal (${response.status}).`
        );
    }

    return result;
}

function getArray(result, key) {
    if (Array.isArray(result)) return result;

    if (Array.isArray(result?.[key])) {
        return result[key];
    }

    if (Array.isArray(result?.data)) {
        return result.data;
    }

    if (Array.isArray(result?.data?.[key])) {
        return result.data[key];
    }

    return [];
}

function getSaleData(result) {
    const data = result?.data || result;

    return data?.sale || data;
}

function getSaleItems(result) {
    const data = result?.data || result;
    const sale = data?.sale || data;

    const items =
        sale?.items ||
        sale?.details ||
        sale?.sale_details ||
        sale?.saleDetails ||
        data?.items ||
        [];

    return Array.isArray(items) ? items : [];
}

function getRefundData(result) {
    const data = result?.data || result;

    return data?.refund || data;
}

/* ==============================
   USER PROFILE
============================== */

async function loadUserProfile() {
    const result = await apiRequest("/auth/me");

    const user =
        result.data?.user ||
        result.user ||
        result.data ||
        result;

    if (!user || String(user.role || "").toLowerCase() !== "admin") {
        alert("Halaman refund hanya dapat diakses Administrator.");
        window.location.href = "/";
        return false;
    }

    const name = user.name || user.full_name || "Administrator";

    const nameElement = document.getElementById("userName");
    const roleElement = document.getElementById("userRole");
    const avatarElement = document.getElementById("userAvatar");

    if (nameElement) {
        nameElement.textContent = name;
    }

    if (roleElement) {
        roleElement.textContent = "Admin";
    }

    if (avatarElement) {
        avatarElement.textContent = name.charAt(0).toUpperCase();
    }

    document.querySelectorAll("[data-admin-only]").forEach(element => {
        element.hidden = false;
    });

    return true;
}

/* ==============================
   REFUND DATA
============================== */

async function loadRefunds() {
    if (!refundElements.tableBody) return;

    refundElements.tableBody.innerHTML = `
        <tr>
            <td colspan="8" class="refund-table-message">
                Memuat data refund...
            </td>
        </tr>
    `;

    try {
        const result = await apiRequest("/refunds");

        refundState.refunds = getArray(result, "refunds");

        updateRefundStatistics();
        applyRefundFilters();

    } catch (error) {
        refundElements.tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="refund-table-message">
                    ${escapeHTML(getErrorMessage(error))}
                </td>
            </tr>
        `;

        const count = document.getElementById("refundCount");

        if (count) {
            count.textContent = "Gagal memuat data refund";
        }
    }
}

function updateRefundStatistics() {
    const completed = refundState.refunds.filter(
        refund => refund.status === "completed"
    );

    const totalAmount = completed.reduce(
        (sum, refund) => sum + (Number(refund.total_amount) || 0),
        0
    );

    const today = new Date().toDateString();

    const todayCount = completed.filter(refund => {
        if (!refund.created_at) return false;

        const date = new Date(refund.created_at);

        return !Number.isNaN(date.getTime()) &&
            date.toDateString() === today;
    }).length;

    const totalElement = document.getElementById("totalRefunds");
    const amountElement = document.getElementById("totalRefundAmount");
    const todayElement = document.getElementById("todayRefunds");

    if (totalElement) {
        totalElement.textContent = completed.length.toLocaleString("id-ID");
    }

    if (amountElement) {
        amountElement.textContent = formatRupiah(totalAmount);
    }

    if (todayElement) {
        todayElement.textContent = todayCount.toLocaleString("id-ID");
    }
}

/* ==============================
   SEARCH AND FILTER
============================== */

function applyRefundFilters() {
    const keyword = (
        refundElements.search?.value || ""
    ).trim().toLowerCase();

    const method = refundElements.methodFilter?.value || "";

    refundState.filteredRefunds = refundState.refunds.filter(refund => {
        const searchable = [
            refund.refund_number,
            refund.invoice_number,
            refund.user_name
        ]
            .map(value => String(value || ""))
            .join(" ")
            .toLowerCase();

        return searchable.includes(keyword) &&
            (!method || refund.refund_method === method);
    });

    renderRefunds();
}

function renderRefunds() {
    if (!refundElements.tableBody) return;

    if (!refundState.filteredRefunds.length) {
        refundElements.tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="refund-table-message">
                    Belum ada data refund yang sesuai.
                </td>
            </tr>
        `;

        const count = document.getElementById("refundCount");

        if (count) {
            count.textContent = "Menampilkan 0 refund";
        }

        return;
    }

    refundElements.tableBody.innerHTML =
        refundState.filteredRefunds.map(refund => {
            const status = refund.status || "completed";

            const isCompleted = status === "completed";

            const statusLabel = isCompleted
                ? "Berhasil"
                : status === "cancelled"
                    ? "Dibatalkan"
                    : status;

            const validId = isValidPositiveId(refund.id);

            return `
                <tr>
                    <td>
                        <span class="refund-number">
                            ${escapeHTML(refund.refund_number)}
                        </span>
                    </td>

                    <td>
                        <span class="refund-invoice">
                            ${escapeHTML(refund.invoice_number || "-")}
                        </span>
                    </td>

                    <td>
                        ${escapeHTML(formatDate(refund.created_at))}
                    </td>

                    <td>
                        ${escapeHTML(refund.user_name || "-")}
                    </td>

                    <td>
                        <span class="refund-method">
                            ${escapeHTML(methodLabel(refund.refund_method))}
                        </span>
                    </td>

                    <td>
                        <span class="refund-amount">
                            ${escapeHTML(formatRupiah(refund.total_amount))}
                        </span>
                    </td>

                    <td>
                        <span class="refund-status ${isCompleted ? "completed" : "cancelled"}">
                            ${escapeHTML(statusLabel)}
                        </span>
                    </td>

                    <td>
                        <button
                            type="button"
                            class="refund-action-button"
                            data-refund-detail="${validId ? escapeHTML(refund.id) : ""}"
                            title="Lihat detail"
                            aria-label="Lihat detail refund"
                            ${validId ? "" : "disabled"}
                        >
                            <i class="bi bi-eye"></i>
                        </button>
                    </td>
                </tr>
            `;
        }).join("");

    const count = document.getElementById("refundCount");

    if (count) {
        count.textContent =
            `Menampilkan ${refundState.filteredRefunds.length} refund`;
    }
}

/* ==============================
   MODAL HELPERS
============================== */

function clearRefundSelection() {
    refundState.saleItems = [];
    refundState.selectedSale = null;

    const container = document.getElementById("refundItemsContainer");

    if (container) {
        container.remove();
    }
}

function updateBodyScroll() {
    const modalOpen =
        refundElements.modal?.classList.contains("show") ||
        refundElements.detailModal?.classList.contains("show");

    document.body.style.overflow = modalOpen ? "hidden" : "";
}

function openRefundModal() {
    if (refundState.processing || !refundElements.form) return;

    refundState.previousFocus = document.activeElement;
    refundState.saleRequestId++;

    refundElements.form.reset();
    clearRefundSelection();

    refundElements.modal.classList.add("show");
    refundElements.modal.setAttribute("aria-hidden", "false");

    updateBodyScroll();

    refundElements.saleId.focus();
}

function closeRefundModal() {
    if (refundState.processing || !refundElements.modal) return;

    refundState.saleRequestId++;

    refundElements.modal.classList.remove("show");
    refundElements.modal.setAttribute("aria-hidden", "true");

    refundElements.form.reset();
    clearRefundSelection();

    updateBodyScroll();

    if (refundState.previousFocus?.isConnected) {
        refundState.previousFocus.focus();
    }
}

function openRefundDetailModal() {
    if (!refundElements.detailModal) return;

    refundState.previousFocus = document.activeElement;

    refundElements.detailModal.classList.add("show");
    refundElements.detailModal.setAttribute("aria-hidden", "false");

    updateBodyScroll();
}

function closeRefundDetail() {
    if (!refundElements.detailModal) return;

    refundState.detailRequestId++;

    refundElements.detailModal.classList.remove("show");
    refundElements.detailModal.setAttribute("aria-hidden", "true");

    updateBodyScroll();

    if (refundState.previousFocus?.isConnected) {
        refundState.previousFocus.focus();
    }
}

/* ==============================
   LOAD SALE FOR REFUND
============================== */

function createRefundItemsContainer() {
    let container = document.getElementById("refundItemsContainer");

    if (!container) {
        container = document.createElement("div");
        container.id = "refundItemsContainer";
        container.className = "refund-form-field";

        const reasonField = document.getElementById("refundReason")
            ?.closest(".refund-form-field");

        if (!reasonField) {
            throw new Error("Elemen alasan refund tidak ditemukan.");
        }

        reasonField.before(container);
    }

    return container;
}

async function loadSaleForRefund() {
    const invoiceNumber = normalizeInvoiceNumber(
        refundElements.saleId.value
    );

    refundElements.saleId.value = invoiceNumber;

    const requestId = ++refundState.saleRequestId;

    clearRefundSelection();

    const container = createRefundItemsContainer();

    if (!invoiceNumber) {
        container.innerHTML = "";
        return;
    }

    if (!isValidInvoiceNumber(invoiceNumber)) {
        container.innerHTML = `
            <label>Barang dalam Transaksi</label>
            <small style="color:#ff8989">
                Format nomor invoice tidak valid.
                Contoh: INV-1790000000000-A1B2C3D4
            </small>
        `;
        return;
    }

    container.innerHTML = `
        <label>Barang dalam Transaksi</label>
        <small>Memuat detail transaksi...</small>
    `;

    try {
        const result = await apiRequest(
            `/sales/by-invoice/${encodeURIComponent(invoiceNumber)}`
        );

        if (requestId !== refundState.saleRequestId) return;

        const sale = getSaleData(result);
        const items = getSaleItems(result);

        if (
            !sale?.id ||
            String(sale.invoice_number || "").toUpperCase() !== invoiceNumber
        ) {
            throw new Error("Data transaksi tidak sesuai dengan nomor invoice.");
        }

        if (!isValidPositiveId(sale.id)) {
            throw new Error("ID transaksi dari server tidak valid.");
        }

        if (sale.status !== "completed") {
            throw new Error("Transaksi ini tidak dapat direfund.");
        }

        if (!items.length) {
            throw new Error("Detail barang transaksi tidak ditemukan.");
        }

        refundState.selectedSale = sale;
        refundState.saleItems = items;

        renderSaleItemsForRefund();

    } catch (error) {
        if (requestId !== refundState.saleRequestId) return;

        container.innerHTML = `
            <label>Barang dalam Transaksi</label>
            <small style="color:#ff8989">
                ${escapeHTML(getErrorMessage(error))}
            </small>
        `;
    }
}

/* ==============================
   RENDER SALE ITEMS
============================== */

function renderSaleItemsForRefund() {
    const container = createRefundItemsContainer();

    if (!refundState.saleItems.length) {
        container.innerHTML = "";
        return;
    }

    const sale = refundState.selectedSale;

    const itemRows = refundState.saleItems.map(item => {
        const detailId = String(
            item.sale_detail_id ?? item.id ?? ""
        );

        const quantityUnits = toQuantityUnits(
            String(item.quantity ?? "")
        );

        const price = Number(
            item.selling_price ??
            item.unit_price ??
            item.price ??
            0
        );

        if (
            !isValidPositiveId(detailId) ||
            !Number.isFinite(price) ||
            price < 0
        ) {
            return "";
        }

        const validQuantity = quantityUnits !== null;

        const maxRefundQuantity = validQuantity
            ? fromQuantityUnits(quantityUnits)
            : "0.00";

        const defaultUnits = validQuantity
            ? Math.min(100, quantityUnits)
            : 0;

        const defaultQuantity = fromQuantityUnits(defaultUnits);

        const quantityDisplay = validQuantity
            ? formatQuantity(Number(fromQuantityUnits(quantityUnits)))
            : "0";

        return `
            <div class="refund-select-item">
                <label class="refund-select-label">
                    <input
                        type="checkbox"
                        class="refund-item-checkbox"
                        data-detail-id="${escapeHTML(detailId)}"
                        ${validQuantity ? "" : "disabled"}
                    >

                    <span>
                        <strong>
                            ${escapeHTML(item.product_name || item.name || "Produk")}
                        </strong>

                        <small>
                            ${escapeHTML(formatRupiah(price))}
                            · Terjual: ${escapeHTML(quantityDisplay)}
                        </small>
                    </span>
                </label>

                <input
                    type="number"
                    class="refund-item-quantity"
                    data-detail-id="${escapeHTML(detailId)}"
                    min="0.01"
                    max="${escapeHTML(maxRefundQuantity)}"
                    step="0.01"
                    value="${defaultQuantity}"
                    disabled
                    aria-label="Jumlah barang yang direfund"
                >
            </div>
        `;
    }).join("");

    container.innerHTML = `
        <label>Barang dalam Transaksi</label>

        <div class="refund-sale-information">
            <strong>
                ${escapeHTML(sale.invoice_number || "-")}
            </strong>

            <span>
                Total transaksi: ${escapeHTML(formatRupiah(sale.total))}
            </span>
        </div>

        <div class="refund-select-list">
            ${itemRows || "<small>Tidak ada barang yang dapat direfund.</small>"}
        </div>

        <small>
            Pilih barang dan jumlah yang ingin dikembalikan.
            Jumlah refund dapat menggunakan angka desimal hingga dua angka di belakang koma.
            Server tetap memeriksa jumlah yang masih dapat direfund.
        </small>
    `;

    // Event ketika checkbox barang dipilih.
    container.querySelectorAll(".refund-item-checkbox").forEach(checkbox => {
        checkbox.addEventListener("change", () => {
            const quantityInput = Array.from(
                container.querySelectorAll(".refund-item-quantity")
            ).find(input =>
                input.dataset.detailId === checkbox.dataset.detailId
            );

            if (!quantityInput) return;

            quantityInput.disabled = !checkbox.checked;

            if (checkbox.checked) {
                quantityInput.focus();
                quantityInput.select();
            }
        });
    });

    // Event validasi input jumlah refund.
    container.querySelectorAll(".refund-item-quantity").forEach(input => {
        input.addEventListener("input", () => {
            const maxUnits = toQuantityUnits(input.max);
            const value = input.value.trim();

            if (value === "") return;

            if (!/^\d{1,10}(?:\.\d{0,2})?$/.test(value)) {
                return;
            }

            const currentUnits = toQuantityUnits(value);

            if (currentUnits === null) return;

            if (
                maxUnits !== null &&
                currentUnits > maxUnits
            ) {
                input.value = fromQuantityUnits(maxUnits);
            }
        });

        input.addEventListener("blur", () => {
            const maxUnits = toQuantityUnits(input.max);
            const currentUnits = toQuantityUnits(input.value);

            if (currentUnits === null) {
                input.value = input.min;
                return;
            }

            if (
                maxUnits !== null &&
                currentUnits > maxUnits
            ) {
                input.value = fromQuantityUnits(maxUnits);
                return;
            }

            input.value = fromQuantityUnits(currentUnits);
        });
    });
}

/* ==============================
   SELECTED REFUND ITEMS
============================== */

function getSelectedRefundItems() {
    const container = document.getElementById("refundItemsContainer");

    if (!container) return [];

    const checked = container.querySelectorAll(
        ".refund-item-checkbox:checked"
    );

    return Array.from(checked).map(checkbox => {
        const detailId = checkbox.dataset.detailId;

        const quantityInput = container.querySelector(
            `.refund-item-quantity[data-detail-id="${detailId}"]`
        );

        return {
            saleDetailId: detailId,
            quantity: quantityInput?.value ?? ""
        };
    });
}

/* ==============================
   SUBMIT REFUND
============================== */

async function submitRefund(event) {
    event.preventDefault();

    if (refundState.processing) return;

    const invoiceNumber = normalizeInvoiceNumber(
        refundElements.saleId.value
    );

    const items = getSelectedRefundItems();

    if (!isValidInvoiceNumber(invoiceNumber)) {
        alert("Masukkan nomor invoice dengan format yang benar.");
        refundElements.saleId.focus();
        return;
    }

    if (
        !refundState.selectedSale ||
        String(refundState.selectedSale.invoice_number || "").toUpperCase() !== invoiceNumber
    ) {
        alert("Cari dan pilih transaksi berdasarkan nomor invoice terlebih dahulu.");
        return;
    }

    const saleId = String(refundState.selectedSale.id);

    if (!isValidPositiveId(saleId)) {
        alert("ID transaksi internal tidak valid.");
        return;
    }

    if (!items.length) {
        alert("Pilih minimal satu barang untuk direfund.");
        return;
    }

    const container = document.getElementById("refundItemsContainer");

    for (const item of items) {
        const quantityUnits = toQuantityUnits(item.quantity);

        if (
            !isValidPositiveId(item.saleDetailId) ||
            quantityUnits === null
        ) {
            alert(
                "Jumlah refund harus lebih dari nol dan maksimal dua angka desimal."
            );
            return;
        }

        const quantityInput = container?.querySelector(
            `.refund-item-quantity[data-detail-id="${item.saleDetailId}"]`
        );

        const maximumUnits = toQuantityUnits(quantityInput?.max);

        if (
            maximumUnits === null ||
            quantityUnits > maximumUnits
        ) {
            alert("Jumlah refund melebihi jumlah barang pada transaksi.");
            return;
        }

        item.quantity = fromQuantityUnits(quantityUnits);
    }

    const reasonElement = document.getElementById("refundReason");
    const methodElement = document.getElementById("refundMethod");

    if (!reasonElement || !methodElement) {
        alert("Form refund tidak lengkap.");
        return;
    }

    const reason = reasonElement.value.trim();
    const refundMethod = methodElement.value;

    if (reason.length > 2000) {
        alert("Alasan refund maksimal 2000 karakter.");
        return;
    }

    if (!["cash", "transfer", "qris", "other"].includes(refundMethod)) {
        alert("Metode refund tidak valid.");
        return;
    }

    const confirmed = confirm(
        "Apakah kamu yakin ingin memproses refund ini?\n\n" +
        `Nomor Invoice: ${invoiceNumber}\n` +
        "Nominal pengembalian dana akan dihitung oleh sistem."
    );

    if (!confirmed) return;

    const payload = {
        saleId,
        items,
        reason,
        refundMethod
    };

    if (!refundElements.saveButton) {
        alert("Tombol simpan refund tidak ditemukan.");
        return;
    }

    const originalButtonHTML = refundElements.saveButton.innerHTML;

    refundState.processing = true;
    refundElements.saveButton.disabled = true;
    refundElements.saveButton.textContent = "Memproses...";

    try {
        const result = await apiRequest("/refunds", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        const data = result.data || {};

        refundState.saleRequestId++;

        refundElements.modal.classList.remove("show");
        refundElements.modal.setAttribute("aria-hidden", "true");

        refundElements.form.reset();
        clearRefundSelection();

        updateBodyScroll();

        alert(
            `${result.message || "Refund berhasil diproses."}\n` +
            `Nomor Refund: ${data.refundNumber || "-"}\n` +
            `Total: ${formatRupiah(data.totalAmount)}`
        );

        await loadRefunds();

    } catch (error) {
        alert(`Gagal memproses refund: ${getErrorMessage(error)}`);

    } finally {
        refundState.processing = false;
        refundElements.saveButton.disabled = false;
        refundElements.saveButton.innerHTML = originalButtonHTML;
    }
}

/* ==============================
   REFUND DETAIL
============================== */

async function openRefundDetail(id) {
    const content = document.getElementById("refundDetailContent");

    if (!content) return;

    const refundId = String(id || "");

    if (!isValidPositiveId(refundId)) {
        alert("ID refund tidak valid.");
        return;
    }

    const requestId = ++refundState.detailRequestId;

    content.innerHTML = `
        <p class="refund-table-message">
            Memuat detail refund...
        </p>
    `;

    openRefundDetailModal();

    try {
        const result = await apiRequest(
            `/refunds/${encodeURIComponent(refundId)}`
        );

        if (requestId !== refundState.detailRequestId) return;

        const refund = getRefundData(result);

        const details = Array.isArray(refund.items)
            ? refund.items
            : Array.isArray(refund.details)
                ? refund.details
                : [];

        const rows = details.map(item => `
            <tr>
                <td>${escapeHTML(item.product_name || "-")}</td>
                <td>${escapeHTML(formatQuantity(item.quantity))}</td>
                <td>${escapeHTML(formatRupiah(item.unit_price))}</td>
                <td>${escapeHTML(formatRupiah(item.subtotal))}</td>
            </tr>
        `).join("");

        const statusLabel = refund.status === "completed"
            ? "Berhasil"
            : refund.status === "cancelled"
                ? "Dibatalkan"
                : refund.status || "-";

        content.innerHTML = `
            <div class="refund-detail-info">

                <div class="refund-detail-item">
                    <span>Nomor Refund</span>
                    <strong>
                        ${escapeHTML(refund.refund_number || "-")}
                    </strong>
                </div>

                <div class="refund-detail-item">
                    <span>Nomor Invoice</span>
                    <strong>
                        ${escapeHTML(refund.invoice_number || "-")}
                    </strong>
                </div>

                <div class="refund-detail-item">
                    <span>Tanggal Refund</span>
                    <strong>
                        ${escapeHTML(formatDate(refund.created_at))}
                    </strong>
                </div>

                <div class="refund-detail-item">
                    <span>Metode Pengembalian</span>
                    <strong>
                        ${escapeHTML(methodLabel(refund.refund_method))}
                    </strong>
                </div>

                <div class="refund-detail-item">
                    <span>Diproses Oleh</span>
                    <strong>
                        ${escapeHTML(refund.user_name || "-")}
                    </strong>
                </div>

                <div class="refund-detail-item">
                    <span>Status</span>
                    <strong>${escapeHTML(statusLabel)}</strong>
                </div>

            </div>

            <h3 class="refund-detail-heading">
                Barang yang Dikembalikan
            </h3>

            <div class="refund-table-wrapper">
                <table class="refund-detail-table">

                    <thead>
                        <tr>
                            <th>Produk</th>
                            <th>Jumlah</th>
                            <th>Harga</th>
                            <th>Nilai Refund</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${rows || `
                            <tr>
                                <td colspan="4">
                                    Tidak ada detail barang.
                                </td>
                            </tr>
                        `}
                    </tbody>

                </table>
            </div>

            <div class="refund-detail-total">
                <span>Total Pengembalian Dana</span>

                <strong>
                    ${escapeHTML(formatRupiah(refund.total_amount))}
                </strong>
            </div>

            <div class="refund-detail-item" style="margin-top:14px">
                <span>Alasan Pengembalian</span>

                <strong>
                    ${escapeHTML(refund.reason || "-")}
                </strong>
            </div>
        `;

    } catch (error) {
        if (requestId !== refundState.detailRequestId) return;

        content.innerHTML = `
            <p class="refund-table-message">
                ${escapeHTML(getErrorMessage(error))}
            </p>
        `;
    }
}

/* ==============================
   SIDEBAR
============================== */

function setupSidebar() {
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebarOverlay");
    const toggle = document.getElementById("menuToggle");

    if (!sidebar || !overlay || !toggle) return;

    function closeSidebar() {
        sidebar.classList.remove("open");
        overlay.classList.remove("show");
        toggle.setAttribute("aria-expanded", "false");
    }

    toggle.addEventListener("click", () => {
        const isOpen = sidebar.classList.toggle("open");

        overlay.classList.toggle("show", isOpen);
        toggle.setAttribute("aria-expanded", String(isOpen));
    });

    overlay.addEventListener("click", closeSidebar);

    sidebar.querySelectorAll("a").forEach(link => {
        link.addEventListener("click", closeSidebar);
    });
}

/* ==============================
   LOGOUT
============================== */

function setupLogout() {
    const button = document.getElementById("logoutButton");

    if (!button) return;

    button.addEventListener("click", async () => {
        if (!confirm("Apakah kamu yakin ingin keluar?")) return;

        button.disabled = true;

        try {
            await apiRequest("/auth/logout", {
                method: "POST"
            });

            window.location.href = "/login.html";

        } catch (error) {
            alert(getErrorMessage(error));
            button.disabled = false;
        }
    });
}

/* ==============================
   MODAL EVENTS
============================== */

function setupModalEvents() {
    document.getElementById("newRefundButton")
        .addEventListener("click", openRefundModal);

    document.getElementById("closeRefundModal")
        .addEventListener("click", closeRefundModal);

    document.getElementById("cancelRefundModal")
        .addEventListener("click", closeRefundModal);

    document.getElementById("closeRefundDetail")
        .addEventListener("click", closeRefundDetail);

    refundElements.modal.addEventListener("click", event => {
        if (event.target === refundElements.modal) {
            closeRefundModal();
        }
    });

    refundElements.detailModal.addEventListener("click", event => {
        if (event.target === refundElements.detailModal) {
            closeRefundDetail();
        }
    });

    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;

        if (refundElements.detailModal.classList.contains("show")) {
            closeRefundDetail();
        } else if (refundElements.modal.classList.contains("show")) {
            closeRefundModal();
        }
    });
}

/* ==============================
   EVENT INITIALIZATION
============================== */

function setupRefundEvents() {
    const requiredElements = [
        refundElements.tableBody,
        refundElements.search,
        refundElements.methodFilter,
        refundElements.modal,
        refundElements.detailModal,
        refundElements.form,
        refundElements.saleId,
        refundElements.saveButton,
        document.getElementById("refundReason"),
        document.getElementById("refundMethod"),
        document.getElementById("refundDetailContent"),
        document.getElementById("newRefundButton"),
        document.getElementById("closeRefundModal"),
        document.getElementById("cancelRefundModal"),
        document.getElementById("closeRefundDetail"),
        document.getElementById("refreshRefundButton"),
        document.getElementById("logoutButton"),
        document.getElementById("menuToggle"),
        document.getElementById("sidebar"),
        document.getElementById("sidebarOverlay")
    ];

    if (requiredElements.some(element => !element)) {
        throw new Error(
            "Ada elemen HTML halaman refund yang belum ditemukan. Periksa refunds.html."
        );
    }

    setupSidebar();
    setupLogout();
    setupModalEvents();

    refundElements.form.addEventListener("submit", submitRefund);

    refundElements.saleId.addEventListener("change", loadSaleForRefund);

    refundElements.saleId.addEventListener("input", () => {
        const cursorPosition = refundElements.saleId.selectionStart;

        refundElements.saleId.value =
            refundElements.saleId.value.toUpperCase();

        if (cursorPosition !== null) {
            refundElements.saleId.setSelectionRange(
                cursorPosition,
                cursorPosition
            );
        }
    });

    refundElements.search.addEventListener("input", applyRefundFilters);

    refundElements.methodFilter.addEventListener(
        "change",
        applyRefundFilters
    );

    document.getElementById("refreshRefundButton")
        .addEventListener("click", loadRefunds);

    refundElements.tableBody.addEventListener("click", event => {
        const button = event.target.closest("[data-refund-detail]");

        if (button && !button.disabled) {
            openRefundDetail(button.dataset.refundDetail);
        }
    });
}

/* ==============================
   INITIALIZATION
============================== */

async function initializeRefunds() {
    showCurrentDate();

    try {
        setupRefundEvents();

        const allowed = await loadUserProfile();

        if (!allowed) return;

        await loadRefunds();

    } catch (error) {
        alert(
            `Gagal membuka halaman refund: ${getErrorMessage(error)}`
        );
    }
}

document.addEventListener("DOMContentLoaded", initializeRefunds);
