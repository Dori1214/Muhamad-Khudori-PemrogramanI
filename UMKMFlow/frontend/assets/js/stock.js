
"use strict";

// ==========================================
// KONFIGURASI
// ==========================================

const API_URL = "/api";

// ==========================================
// DOM ELEMENTS
// ==========================================

const tableBody = document.getElementById("stockTableBody");
const productFilter = document.getElementById("productFilter");
const stockProduct = document.getElementById("stockProduct");
const stockType = document.getElementById("stockType");
const stockQuantity = document.getElementById("stockQuantity");
const stockModal = document.getElementById("stockModal");
const stockForm = document.getElementById("stockForm");

const stockFormMessage = document.getElementById("stockFormMessage");
const saveStockButton = document.getElementById("saveStockButton");
const refreshStockButton = document.getElementById("refreshStockButton");

const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");

const addStockButton = document.getElementById("addStockButton");
const currentStockInfo = document.getElementById("currentStockInfo");

// ==========================================
// STATE
// ==========================================

const state = {
    products: [],
    movements: [],
    currentUser: null,
    isSaving: false,
    isRefreshing: false,
    isLoadingMovements: false
};

// ==========================================
// HELPER
// ==========================================

function getElement(id) {
    return document.getElementById(id);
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

function formatNumber(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return "-";
    }

    return number.toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    }).format(date);
}

function getArrayData(result, key) {
    if (Array.isArray(result)) {
        return result;
    }

    if (Array.isArray(result?.data)) {
        return result.data;
    }

    if (Array.isArray(result?.[key])) {
        return result[key];
    }

    if (Array.isArray(result?.data?.[key])) {
        return result.data[key];
    }

    return [];
}

function getProductId(product) {
    return String(
        product?.id ??
        product?.product_id ??
        ""
    );
}

function getProductStock(product) {
    const stock = Number(product?.stock ?? 0);

    return Number.isFinite(stock) ? stock : 0;
}

function getProductName(product) {
    return (
        product?.name ||
        product?.product_name ||
        "Produk tanpa nama"
    );
}

function getProductUnit(product) {
    return product?.unit || "pcs";
}

function showStockMessage(message, type = "error") {
    if (!stockFormMessage) return;

    stockFormMessage.textContent = String(message);

    stockFormMessage.className =
        `stock-form-message show ${type}`;
}

function clearStockMessage() {
    if (!stockFormMessage) return;

    stockFormMessage.textContent = "";
    stockFormMessage.className = "stock-form-message";
}

function isAdmin() {
    return state.currentUser?.role === "admin";
}

function getUserName(user) {
    return (
        user?.name ||
        user?.full_name ||
        user?.username ||
        "Pengguna"
    );
}

function getMovementType(type) {
    const types = {
        in: {
            label: "Stok Masuk",
            className: "stock-type-in"
        },
        out: {
            label: "Stok Keluar",
            className: "stock-type-out"
        },
        adjustment: {
            label: "Penyesuaian",
            className: "stock-type-adjustment"
        }
    };

    return types[type] || {
        label: "Tidak diketahui",
        className: "stock-type-adjustment"
    };
}

// ==========================================
// API REQUEST
// ==========================================

async function apiRequest(endpoint, options = {}) {
    const headers = {
        Accept: "application/json",
        ...options.headers
    };

    const isFormData = options.body instanceof FormData;

    if (
        options.body &&
        !isFormData &&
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
            "Kamu tidak memiliki izin untuk melakukan tindakan ini."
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

// ==========================================
// HAK AKSES
// ==========================================

function applyRoleVisibility() {
    const admin = isAdmin();

    if (addStockButton) {
        addStockButton.hidden = !admin;
    }

    document.querySelectorAll("[data-admin-only]").forEach(element => {
        element.hidden = !admin;
    });
}

// ==========================================
// PROFIL PENGGUNA
// ==========================================

async function loadUserProfile() {
    try {
        const result = await apiRequest("/auth/me");

        const user =
            result?.data?.user ||
            result?.user ||
            result?.data ||
            null;

        const rawRole = String(user?.role || "")
            .trim()
            .toLowerCase();

        const userId = user?.id ?? user?.user_id;

        if (
            userId == null ||
            !["admin", "kasir"].includes(rawRole)
        ) {
            throw new Error(
                "Informasi pengguna atau role tidak valid."
            );
        }

        user.role = rawRole;

        state.currentUser = user;

        const name = getUserName(user);

        const nameElement = getElement("userName");
        const roleElement = getElement("userRole");
        const avatarElement = getElement("userAvatar");

        if (nameElement) {
            nameElement.textContent = name;
        }

        if (roleElement) {
            roleElement.textContent =
                rawRole === "admin" ? "Admin" : "Kasir";
        }

        if (avatarElement) {
            avatarElement.textContent = name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map(part => part.charAt(0).toUpperCase())
                .join("") || "U";
        }

        applyRoleVisibility();

        return true;

    } catch (error) {
        state.currentUser = null;

        applyRoleVisibility();

        console.error("Gagal memuat profil:", error);

        throw error;
    }
}

// ==========================================
// MEMUAT PRODUK
// ==========================================

async function loadProducts() {
    const result = await apiRequest("/products");

    state.products = getArrayData(result, "products");

    renderProductOptions();
    updateStockStatistics();
    updateCurrentStockInfo();
}

function renderProductOptions() {
    const options = state.products.map(product => {
        const id = getProductId(product);
        const name = getProductName(product);
        const stock = formatNumber(getProductStock(product));
        const unit = getProductUnit(product);

        return `
            <option value="${escapeHTML(id)}">
                ${escapeHTML(name)} — Stok: ${escapeHTML(stock)}
                ${escapeHTML(unit)}
            </option>
        `;
    }).join("");

    const previousFilter = productFilter?.value || "";
    const previousProduct = stockProduct?.value || "";

    if (productFilter) {
        productFilter.innerHTML =
            '<option value="">Semua Produk</option>' + options;

        if (state.products.some(product =>
            getProductId(product) === previousFilter
        )) {
            productFilter.value = previousFilter;
        }
    }

    if (stockProduct) {
        stockProduct.innerHTML =
            '<option value="">Pilih produk</option>' + options;

        if (state.products.some(product =>
            getProductId(product) === previousProduct
        )) {
            stockProduct.value = previousProduct;
        }
    }
}

// ==========================================
// STATISTIK STOK
// ==========================================

function updateStockStatistics() {
    const totalStock = state.products.reduce(
        (total, product) => total + getProductStock(product),
        0
    );

    const lowStock = state.products.filter(product => {
        const stock = getProductStock(product);

        const minimum = Number(
            product.min_stock ??
            product.minStock ??
            0
        );

        return stock <= minimum;
    }).length;

    const totalProductsElement = getElement("totalProducts");
    const totalStockElement = getElement("totalStock");
    const lowStockElement = getElement("lowStock");

    if (totalProductsElement) {
        totalProductsElement.textContent =
            formatNumber(state.products.length);
    }

    if (totalStockElement) {
        totalStockElement.textContent =
            formatNumber(totalStock);
    }

    if (lowStockElement) {
        lowStockElement.textContent =
            formatNumber(lowStock);
    }
}

// ==========================================
// MEMUAT RIWAYAT STOK
// ==========================================

async function loadMovements() {
    if (state.isLoadingMovements) return;

    state.isLoadingMovements = true;

    if (tableBody) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="stock-empty">
                    Memuat riwayat stok...
                </td>
            </tr>
        `;
    }

    try {
        const params = new URLSearchParams();

        if (productFilter?.value) {
            params.set("productId", productFilter.value);
        }

        const query = params.toString();

        const endpoint =
            `/stock/movements${query ? `?${query}` : ""}`;

        const result = await apiRequest(endpoint);

        state.movements = getArrayData(result, "movements");

        renderMovements();

    } finally {
        state.isLoadingMovements = false;
    }
}

// ==========================================
// RENDER RIWAYAT STOK
// ==========================================

function renderMovements() {
    if (!tableBody) return;

    if (!state.movements.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="stock-empty">
                    Belum ada riwayat perubahan stok.
                </td>
            </tr>
        `;

        const countElement = getElement("stockCount");

        if (countElement) {
            countElement.textContent = "Belum ada riwayat.";
        }

        return;
    }

    tableBody.innerHTML = state.movements.map(item => {
        const type = String(item.type || "").toLowerCase();
        const quantity = Number(item.quantity);

        const movementType = getMovementType(type);

        let changeClass = "stock-change-adjustment";
        let changeLabel = formatNumber(quantity);

        if (type === "in") {
            changeClass = "stock-change-in";

            changeLabel = `+${formatNumber(
                Math.abs(quantity)
            )}`;

        } else if (type === "out") {
            changeClass = "stock-change-out";

            changeLabel = `-${formatNumber(
                Math.abs(quantity)
            )}`;

        } else if (type === "adjustment") {
            if (Number.isFinite(quantity) && quantity > 0) {
                changeClass = "stock-change-in";
                changeLabel = `+${formatNumber(quantity)}`;

            } else if (
                Number.isFinite(quantity) &&
                quantity < 0
            ) {
                changeClass = "stock-change-out";
                changeLabel = formatNumber(quantity);
            }
        }

        return `
            <tr>
                <td>
                    ${escapeHTML(formatDate(item.created_at))}
                </td>

                <td>
                    <span class="stock-product-name">
                        ${escapeHTML(item.product_name || "-")}
                    </span>
                </td>

                <td>
                    <span class="stock-type ${movementType.className}">
                        ${escapeHTML(movementType.label)}
                    </span>
                </td>

                <td class="${changeClass}">
                    ${escapeHTML(changeLabel)}
                </td>

                <td>
                    ${escapeHTML(formatNumber(item.stock_before))}
                </td>

                <td>
                    ${escapeHTML(formatNumber(item.stock_after))}
                </td>

                <td>
                    ${escapeHTML(item.user_name || "-")}
                </td>

                <td>
                    ${escapeHTML(item.notes || "-")}
                </td>
            </tr>
        `;
    }).join("");

    const countElement = getElement("stockCount");

    if (countElement) {
        countElement.textContent =
            `Menampilkan ${state.movements.length} riwayat perubahan stok`;
    }
}

// ==========================================
// INFORMASI STOK PRODUK
// ==========================================

function updateCurrentStockInfo() {
    if (!currentStockInfo || !stockProduct) return;

    const product = state.products.find(
        item => getProductId(item) === stockProduct.value
    );

    if (!product) {
        currentStockInfo.textContent =
            "Pilih produk untuk melihat stok saat ini.";

        return;
    }

    currentStockInfo.textContent =
        `Stok saat ini: ${formatNumber(getProductStock(product))} ${getProductUnit(product)}`;
}

// ==========================================
// PENGATURAN INPUT JUMLAH
// ==========================================

function updateQuantityHelp() {
    if (!stockType || !stockQuantity) return;

    const type = stockType.value;

    const label = getElement("stockQuantityLabel");
    const help = getElement("stockQuantityHelp");

    if (type === "in") {
        if (label) {
            label.textContent = "Jumlah Barang Masuk *";
        }

        if (help) {
            help.textContent =
                "Masukkan jumlah barang yang akan ditambahkan. Desimal maksimal 2 angka.";
        }

        stockQuantity.min = "0.01";

    } else if (type === "out") {
        if (label) {
            label.textContent = "Jumlah Barang Keluar *";
        }

        if (help) {
            help.textContent =
                "Masukkan jumlah barang yang akan dikeluarkan. Desimal maksimal 2 angka.";
        }

        stockQuantity.min = "0.01";

    } else {
        if (label) {
            label.textContent = "Jumlah Stok Fisik *";
        }

        if (help) {
            help.textContent =
                "Masukkan jumlah stok aktual setelah pengecekan fisik. Nilai 0 diperbolehkan.";
        }

        stockQuantity.min = "0";
    }

    stockQuantity.step = "0.01";
    stockQuantity.setAttribute("step", "0.01");
    stockQuantity.value = "";
}

// ==========================================
// MODAL
// ==========================================

function openStockModal() {
    if (!isAdmin()) {
        window.alert("Hanya Admin yang dapat mengubah stok.");
        return;
    }

    if (!stockForm || !stockModal) return;

    stockForm.reset();

    clearStockMessage();

    updateQuantityHelp();
    updateCurrentStockInfo();

    stockModal.classList.add("show");

    stockProduct?.focus();
}

function closeStockModal() {
    if (state.isSaving || !stockModal) {
        return;
    }

    stockModal.classList.remove("show");
}

// ==========================================
// VALIDASI JUMLAH STOK
// ==========================================

function validateStockQuantity(rawValue, type) {
    const value = String(rawValue ?? "").trim();

    if (!value) {
        throw new Error("Jumlah stok wajib diisi.");
    }

    // Maksimal 2 angka desimal.
    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
        throw new Error(
            "Jumlah stok harus berupa angka valid dengan maksimal 2 angka desimal."
        );
    }

    const quantity = Number(value);

    if (
        !Number.isFinite(quantity) ||
        quantity < 0 ||
        quantity > 9999999999
    ) {
        throw new Error("Jumlah stok tidak valid.");
    }

    if (
        (type === "in" || type === "out") &&
        quantity <= 0
    ) {
        throw new Error(
            "Jumlah barang masuk atau keluar harus lebih besar dari 0."
        );
    }

    if (!["in", "out", "adjustment"].includes(type)) {
        throw new Error("Jenis perubahan stok tidak valid.");
    }

    return quantity;
}

// ==========================================
// SIMPAN PERUBAHAN STOK
// ==========================================

async function saveStock(event) {
    event.preventDefault();

    if (state.isSaving) return;

    if (!isAdmin()) {
        showStockMessage(
            "Hanya Admin yang dapat mengubah stok."
        );

        return;
    }

    const productId = stockProduct?.value || "";
    const type = stockType?.value || "";
    const rawQuantity = stockQuantity?.value;
    const notes = getElement("stockNotes")?.value.trim() || "";

    if (!productId) {
        showStockMessage("Silakan pilih produk.");
        return;
    }

    const productExists = state.products.some(
        product => getProductId(product) === productId
    );

    if (!productExists) {
        showStockMessage("Produk yang dipilih tidak ditemukan.");
        return;
    }

    let quantity;

    try {
        quantity = validateStockQuantity(rawQuantity, type);

    } catch (error) {
        showStockMessage(error.message);
        return;
    }

    if (notes.length > 500) {
        showStockMessage(
            "Keterangan maksimal 500 karakter."
        );

        return;
    }

    state.isSaving = true;

    if (saveStockButton) {
        saveStockButton.disabled = true;
        saveStockButton.innerHTML =
            '<i class="bi bi-arrow-repeat"></i> Menyimpan...';
    }

    try {
        await apiRequest("/stock/adjustment", {
            method: "POST",
            body: JSON.stringify({
                productId,
                type,
                quantity: String(quantity),
                notes
            })
        });

        stockModal?.classList.remove("show");

        stockForm?.reset();

        clearStockMessage();

        // Perbarui data produk dan riwayat setelah perubahan berhasil.
        await loadProducts();
        await loadMovements();

        window.alert("Perubahan stok berhasil disimpan.");

    } catch (error) {
        console.error("Gagal menyimpan perubahan stok:", error);

        showStockMessage(error.message);

    } finally {
        state.isSaving = false;

        if (saveStockButton) {
            saveStockButton.disabled = false;

            saveStockButton.innerHTML =
                '<i class="bi bi-check-lg"></i> Simpan Perubahan';
        }
    }
}

// ==========================================
// REFRESH
// ==========================================

async function refreshStock() {
    if (state.isRefreshing) return;

    state.isRefreshing = true;

    if (refreshStockButton) {
        refreshStockButton.disabled = true;
    }

    try {
        await loadProducts();
        await loadMovements();

    } catch (error) {
        console.error("Gagal memperbarui data stok:", error);

        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="stock-empty">
                        ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        const countElement = getElement("stockCount");

        if (countElement) {
            countElement.textContent = "Gagal memuat ulang riwayat.";
        }

    } finally {
        state.isRefreshing = false;

        if (refreshStockButton) {
            refreshStockButton.disabled = false;
        }
    }
}

// ==========================================
// FILTER RIWAYAT
// ==========================================

async function handleProductFilter() {
    try {
        await loadMovements();

    } catch (error) {
        console.error("Gagal memfilter riwayat stok:", error);

        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="stock-empty">
                        ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        const countElement = getElement("stockCount");

        if (countElement) {
            countElement.textContent = "Riwayat gagal dimuat.";
        }
    }
}

// ==========================================
// SIDEBAR
// ==========================================

function openSidebar() {
    sidebar?.classList.add("active");
    sidebarOverlay?.classList.add("show");

    getElement("menuToggle")?.setAttribute(
        "aria-expanded",
        "true"
    );
}

function closeSidebar() {
    sidebar?.classList.remove("active");
    sidebarOverlay?.classList.remove("show");

    getElement("menuToggle")?.setAttribute(
        "aria-expanded",
        "false"
    );
}

function toggleSidebar() {
    if (sidebar?.classList.contains("active")) {
        closeSidebar();
    } else {
        openSidebar();
    }
}

// ==========================================
// LOGOUT
// ==========================================

async function handleLogout() {
    if (!window.confirm("Apakah kamu yakin ingin keluar?")) {
        return;
    }

    const logoutButton = getElement("logoutButton");

    if (logoutButton) {
        logoutButton.disabled = true;
    }

    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        window.location.replace("/login.html");

    } catch (error) {
        if (error.message !== "Sesi login telah berakhir.") {
            window.alert(error.message);

            if (logoutButton) {
                logoutButton.disabled = false;
            }
        }
    }
}

// ==========================================
// TANGGAL
// ==========================================

function showCurrentDate() {
    const dateElement = getElement("currentDate");

    if (!dateElement) return;

    dateElement.textContent =
        new Intl.DateTimeFormat("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }).format(new Date());
}

// ==========================================
// EVENT LISTENERS
// ==========================================

function setupEvents() {
    stockForm?.addEventListener("submit", saveStock);

    stockProduct?.addEventListener(
        "change",
        updateCurrentStockInfo
    );

    stockType?.addEventListener(
        "change",
        updateQuantityHelp
    );

    addStockButton?.addEventListener(
        "click",
        openStockModal
    );

    getElement("closeStockModal")?.addEventListener(
        "click",
        closeStockModal
    );

    getElement("cancelStockButton")?.addEventListener(
        "click",
        closeStockModal
    );

    stockModal?.addEventListener("click", event => {
        if (event.target === stockModal) {
            closeStockModal();
        }
    });

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            stockModal?.classList.contains("show")
        ) {
            closeStockModal();
        }
    });

    productFilter?.addEventListener(
        "change",
        handleProductFilter
    );

    refreshStockButton?.addEventListener(
        "click",
        refreshStock
    );

    getElement("menuToggle")?.addEventListener(
        "click",
        toggleSidebar
    );

    sidebarOverlay?.addEventListener(
        "click",
        closeSidebar
    );

    getElement("logoutButton")?.addEventListener(
        "click",
        handleLogout
    );

    document.querySelectorAll(".sidebar-nav .nav-link")
        .forEach(link => {
            link.addEventListener("click", closeSidebar);
        });

    window.addEventListener("resize", () => {
        if (window.innerWidth > 768) {
            closeSidebar();
        }
    });
}

// ==========================================
// INISIALISASI
// ==========================================

async function initializeStockPage() {
    // Sembunyikan fitur Admin sebelum role diverifikasi.
    applyRoleVisibility();

    showCurrentDate();
    setupEvents();

    try {
        const authenticated = await loadUserProfile();

        if (!authenticated) return;

        await loadProducts();
        await loadMovements();

        updateQuantityHelp();

    } catch (error) {
        console.error(
            "Gagal menginisialisasi halaman stok:",
            error
        );

        if (error.message !== "Sesi login telah berakhir.") {
            window.alert(
                `Gagal memuat halaman stok: ${error.message}`
            );
        }
    }
}

document.addEventListener(
    "DOMContentLoaded",
    initializeStockPage
);
