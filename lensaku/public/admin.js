
"use strict";

/* =========================================
   KONFIGURASI DAN ELEMEN UTAMA
========================================= */

const $ = (selector) => document.querySelector(selector);
const byId = (id) => document.getElementById(id);

const loginPage = byId("loginPage");
const dashboardPage = byId("dashboardPage");
const loginForm = byId("loginForm");
const loginButton = byId("loginButton");
const loginMessage = byId("loginMessage");

const ordersContainer = byId("ordersContainer");
const ordersMessage = byId("ordersMessage");
const searchInput = byId("searchInput");
const statusFilter = byId("statusFilter");
const refreshButton = byId("refreshButton");
const logoutButton = byId("logoutButton");
const adminUsername = byId("adminUsername");

const productsSection = byId("products");
const productFormPanel = byId("productFormPanel");
const productForm = byId("productForm");
const productList = byId("productList");
const productsMessage = byId("productsMessage");
const addProductButton = byId("addProductButton");
const cancelProductButton = byId("cancelProductButton");
const saveProductButton = byId("saveProductButton");
const productFormTitle = byId("productFormTitle");

const productImageFile = byId("productImageFile");
const productImageInput = byId("productImage");
const productImagePreview = byId("productImagePreview");

const statsSection = $(".stats-grid");
const ordersSection = byId("orders");

const statuses = [
    "Menunggu Konfirmasi",
    "Dikonfirmasi",
    "Sedang Disewa",
    "Selesai",
    "Dibatalkan"
];

const allowedImageTypes = [
    "image/jpeg",
    "image/png",
    "image/webp"
];

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

let orders = [];
let productData = [];
let updatingOrderIds = new Set();
let loadingProducts = false;
let savingProduct = false;
let uploadingImage = false;
let temporaryPreviewUrl = null;

/* =========================================
   FUNGSI UMUM
========================================= */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(Number(value) || 0);
}

function formatDate(value) {
    if (!value) return "-";

    const datePart = String(value).slice(0, 10);
    const parts = datePart.split("-");

    if (
        parts.length !== 3 ||
        !parts.every((part) => /^\d+$/.test(part))
    ) {
        return escapeHTML(value);
    }

    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function showMessage(element, message, type = "") {
    if (!element) return;

    element.textContent = message;
    element.className = `message ${type}`.trim();
}

function setButtonLoading(button, loading, loadingText, normalText) {
    if (!button) return;

    button.disabled = loading;
    button.textContent = loading ? loadingText : normalText;
}

async function apiRequest(url, options = {}) {
    const headers = { ...options.headers };

    // Jangan menambahkan Content-Type JSON untuk FormData.
    if (
        options.body &&
        !(options.body instanceof FormData) &&
        !headers["Content-Type"]
    ) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
        ...options,
        credentials: "same-origin",
        headers
    });

    const result = await response.json().catch(() => ({
        success: false,
        message: "Server mengirim respons yang tidak valid."
    }));

    if (response.status === 401 && url !== "/api/admin/login") {
        showLogin("Sesi admin berakhir. Silakan login kembali.");
        throw new Error("Sesi admin berakhir.");
    }

    if (!response.ok || result.success === false) {
        throw new Error(result.message || "Permintaan gagal.");
    }

    return result;
}

/* =========================================
   LOGIN, SESI, DAN LOGOUT
========================================= */

function showLogin(message = "") {
    dashboardPage?.classList.add("hidden");
    loginPage?.classList.remove("hidden");

    if (message) {
        showMessage(loginMessage, message, "error");
    }
}

function showDashboard(username = "Admin") {
    loginPage?.classList.add("hidden");
    dashboardPage?.classList.remove("hidden");

    if (adminUsername) {
        adminUsername.textContent = username || "Admin";
    }
}

async function checkSession() {
    try {
        const result = await apiRequest("/api/admin/session");

        showDashboard(result.username);
        await loadOrders();
    } catch (error) {
        // Pengguna yang belum login akan tetap berada di halaman login.
        if (error.message !== "Sesi admin berakhir.") {
            showLogin();
        }
    }
}

loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const username = byId("username")?.value.trim() || "";
    const password = byId("password")?.value || "";

    setButtonLoading(
        loginButton,
        true,
        "Memeriksa login...",
        "Masuk ke Dashboard"
    );

    showMessage(loginMessage, "");

    try {
        const result = await apiRequest("/api/admin/login", {
            method: "POST",
            body: JSON.stringify({ username, password })
        });

        loginForm.reset();
        showDashboard(result.username);
        await loadOrders();
    } catch (error) {
        showMessage(loginMessage, error.message, "error");
    } finally {
        if (loginButton) {
            loginButton.disabled = false;
            loginButton.innerHTML =
                'Masuk ke Dashboard <span>→</span>';
        }
    }
});

logoutButton?.addEventListener("click", async () => {
    logoutButton.disabled = true;

    try {
        await apiRequest("/api/admin/logout", {
            method: "POST"
        });

        orders = [];
        productData = [];
        renderStats();
        showLogin("Anda berhasil logout.");
    } catch (error) {
        showMessage(ordersMessage, error.message, "error");
    } finally {
        logoutButton.disabled = false;
    }
});

/* =========================================
   RINGKASAN STATISTIK PESANAN
========================================= */

function renderStats() {
    if (byId("totalOrders")) {
        byId("totalOrders").textContent = orders.length;
    }

    if (byId("waitingOrders")) {
        byId("waitingOrders").textContent = orders.filter(
            (order) => order.status === "Menunggu Konfirmasi"
        ).length;
    }

    if (byId("rentalOrders")) {
        byId("rentalOrders").textContent = orders.filter(
            (order) => order.status === "Sedang Disewa"
        ).length;
    }

    if (byId("completedOrders")) {
        byId("completedOrders").textContent = orders.filter(
            (order) => order.status === "Selesai"
        ).length;
    }
}

/* =========================================
   DAFTAR DAN PENCARIAN PESANAN
========================================= */

async function loadOrders() {
    if (!ordersContainer) return;

    ordersContainer.innerHTML =
        '<div class="empty-state">Memuat data pesanan...</div>';

    showMessage(ordersMessage, "");

    try {
        const result = await apiRequest("/api/admin/orders");

        orders = Array.isArray(result.data) ? result.data : [];

        renderStats();
        renderOrders();
    } catch (error) {
        ordersContainer.innerHTML =
            '<div class="empty-state">Data pesanan gagal dimuat.</div>';

        showMessage(ordersMessage, error.message, "error");
    }
}

function renderOrders() {
    if (!ordersContainer) return;

    const keyword = searchInput?.value.trim().toLowerCase() || "";
    const selectedStatus = statusFilter?.value || "";

    const filteredOrders = orders.filter((order) => {
        const searchableText = [
            order.id,
            order.customer_name,
            order.note
        ].join(" ").toLowerCase();

        return (
            searchableText.includes(keyword) &&
            (!selectedStatus || order.status === selectedStatus)
        );
    });

    if (filteredOrders.length === 0) {
        ordersContainer.innerHTML = `
            <div class="empty-state">
                Tidak ada pesanan yang cocok dengan pencarian.
                Coba ubah kata kunci atau filter status.
            </div>
        `;
        return;
    }

    ordersContainer.innerHTML = filteredOrders.map((order) => {
        const id = Number(order.id);
        const items = Array.isArray(order.items) ? order.items : [];

        const itemsHTML = items.length
            ? items.map((item) => `
                <div>
                    ${escapeHTML(item.product_name)}
                    × ${Number(item.quantity) || 0}
                    — ${formatRupiah(item.subtotal)}
                </div>
            `).join("")
            : "<div>Detail barang tidak tersedia.</div>";

        const statusOptions = statuses.map((status) => `
            <option value="${escapeHTML(status)}"
                ${order.status === status ? "selected" : ""}>
                ${escapeHTML(status)}
            </option>
        `).join("");

        const isUpdating = updatingOrderIds.has(id);

        return `
            <article class="order-card">
                <div class="order-header">
                    <div>
                        <span class="order-number">
                            PESANAN #${escapeHTML(order.id)}
                        </span>

                        <h3>${escapeHTML(order.customer_name)}</h3>

                        <p class="muted">
                            Dibuat: ${formatDate(order.created_at)}
                        </p>
                    </div>
                </div>

                <div class="order-body">
                    <div>
                        <span class="detail-label">Periode Sewa</span>
                        <div class="detail-value">
                            ${formatDate(order.start_date)}<br>
                            sampai ${formatDate(order.end_date)}
                        </div>
                    </div>

                    <div>
                        <span class="detail-label">Durasi</span>
                        <div class="detail-value">
                            ${Number(order.rental_days) || 0} hari
                        </div>
                    </div>

                    <div>
                        <span class="detail-label">Barang Disewa</span>
                        <div class="detail-value">${itemsHTML}</div>
                    </div>
                </div>

                ${order.note ? `
                    <div class="order-note">
                        <strong>Catatan:</strong>
                        ${escapeHTML(order.note)}
                    </div>
                ` : ""}

                <div class="order-footer">
                    <div>
                        <span class="total-label">Estimasi Total</span>
                        <span class="total-value">
                            ${formatRupiah(order.total_estimate)}
                        </span>
                    </div>

                    <div class="status-control">
                        <label for="status-${id}">
                            Status Pesanan
                        </label>

                        <select
                            id="status-${id}"
                            class="status-select"
                            data-order-id="${id}"
                            ${isUpdating ? "disabled" : ""}
                        >
                            ${statusOptions}
                        </select>
                    </div>
                </div>
            </article>
        `;
    }).join("");
}

ordersContainer?.addEventListener("change", async (event) => {
    const select = event.target.closest(".status-select");

    if (!select) return;

    const orderId = Number(select.dataset.orderId);
    const newStatus = select.value;

    const order = orders.find(
        (item) => Number(item.id) === orderId
    );

    if (!order || !statuses.includes(newStatus)) return;

    const oldStatus = order.status;

    if (oldStatus === newStatus) return;

    updatingOrderIds.add(orderId);
    renderOrders();

    try {
        const result = await apiRequest(
            `/api/admin/orders/${orderId}/status`,
            {
                method: "PATCH",
                body: JSON.stringify({ status: newStatus })
            }
        );

        showMessage(
            ordersMessage,
            result.message || `Status pesanan #${orderId} berhasil diperbarui.`,
            "success"
        );

        await loadOrders();
    } catch (error) {
        showMessage(ordersMessage, error.message, "error");
    } finally {
        updatingOrderIds.delete(orderId);
        renderOrders();
    }
});

searchInput?.addEventListener("input", renderOrders);
statusFilter?.addEventListener("change", renderOrders);

refreshButton?.addEventListener("click", async () => {
    setButtonLoading(
        refreshButton,
        true,
        "Memuat...",
        "↻ Muat Ulang"
    );

    try {
        await loadOrders();
    } finally {
        refreshButton.disabled = false;
        refreshButton.textContent = "↻ Muat Ulang";
    }
});

/* =========================================
   NAVIGASI DASHBOARD
========================================= */

function showAdminPage(page) {
    if (!["overview", "orders", "products"].includes(page)) {
        page = "overview";
    }

    statsSection?.classList.toggle("hidden", page !== "overview");

    ordersSection?.classList.toggle(
        "hidden",
        page !== "overview" && page !== "orders"
    );

    productsSection?.classList.toggle("hidden", page !== "products");

    document.querySelectorAll(".nav-link[data-page]").forEach((link) => {
        link.classList.toggle("active", link.dataset.page === page);
    });

    if (page === "products") {
        loadAdminProducts();
    }

    if (page === "orders" || page === "overview") {
        renderOrders();
    }
}

document.querySelectorAll(".nav-link[data-page]").forEach((link) => {
    link.addEventListener("click", (event) => {
        event.preventDefault();
        showAdminPage(link.dataset.page);
    });
});

/* =========================================
   MANAJEMEN PRODUK
========================================= */

async function loadAdminProducts() {
    if (!productList || loadingProducts) return;

    loadingProducts = true;

    productList.innerHTML =
        '<div class="empty-state">Memuat produk...</div>';

    try {
        const result = await apiRequest("/api/products");

        productData = Array.isArray(result.data) ? result.data : [];
        renderAdminProducts();
    } catch (error) {
        productList.innerHTML =
            '<div class="empty-state">Produk gagal dimuat.</div>';

        showMessage(productsMessage, error.message, "error");
    } finally {
        loadingProducts = false;
    }
}

function renderAdminProducts() {
    if (!productList) return;

    if (productData.length === 0) {
        productList.innerHTML = `
            <div class="empty-state">
                Belum ada produk kamera.
                Tekan tombol Tambah Produk untuk mulai.
            </div>
        `;
        return;
    }

    productList.innerHTML = productData.map((product) => {
        const imageHTML = product.image
            ? `
                <img
                    class="product-image"
                    src="${escapeHTML(product.image)}"
                    alt="${escapeHTML(product.name)}"
                    loading="lazy"
                >
            `
            : '<div class="product-image"></div>';

        return `
            <article class="product-card">
                ${imageHTML}

                <div class="product-card-content">
                    <span class="product-category">
                        ${escapeHTML(product.category)}
                    </span>

                    <h3>${escapeHTML(product.name)}</h3>

                    <p class="muted">
                        ${escapeHTML(product.brand)}
                    </p>

                    <p class="product-description">
                        ${escapeHTML(
                            product.description || "Tidak ada deskripsi."
                        )}
                    </p>

                    <div class="product-price">
                        ${formatRupiah(product.price)}
                        <small>/ hari</small>
                    </div>

                    <p class="muted">
                        Stok tersedia:
                        ${Number(product.stock) || 0} unit
                    </p>

                    <div class="product-actions">
                        <button
                            type="button"
                            class="edit-product"
                            data-action="edit"
                            data-id="${Number(product.id)}"
                        >
                            ✎ Edit
                        </button>

                        <button
                            type="button"
                            class="delete-product"
                            data-action="delete"
                            data-id="${Number(product.id)}"
                        >
                            Hapus
                        </button>
                    </div>
                </div>
            </article>
        `;
    }).join("");
}

function clearImagePreview() {
    if (temporaryPreviewUrl) {
        URL.revokeObjectURL(temporaryPreviewUrl);
        temporaryPreviewUrl = null;
    }

    productImagePreview?.removeAttribute("src");
    productImagePreview?.classList.add("hidden");
}

function setImagePreview(src) {
    if (!productImagePreview) return;

    if (temporaryPreviewUrl) {
        URL.revokeObjectURL(temporaryPreviewUrl);
        temporaryPreviewUrl = null;
    }

    if (!src) {
        clearImagePreview();
        return;
    }

    productImagePreview.src = src;
    productImagePreview.classList.remove("hidden");
}

function openProductForm(product = null) {
    if (!productForm) return;

    productForm.reset();
    clearImagePreview();

    byId("productId").value = product?.id ?? "";
    byId("productName").value = product?.name ?? "";
    byId("productBrand").value = product?.brand ?? "";
    byId("productPrice").value = product?.price ?? "";
    byId("productImage").value = product?.image ?? "";
    byId("productDescription").value = product?.description ?? "";
    byId("productStock").value = product?.stock ?? 1;

    if (productImageFile) {
        productImageFile.value = "";
    }

    const categoryInput = byId("productCategory");
    const category = product?.category ?? "";

    // Hapus pilihan kategori tambahan dari produk yang sebelumnya diedit.
    Array.from(categoryInput.options).forEach((option) => {
        if (option.dataset.customCategory === "true") {
            option.remove();
        }
    });

    // Pertahankan kategori lama jika tidak ada di daftar pilihan.
    if (
        category &&
        !Array.from(categoryInput.options).some(
            (option) => option.value === category
        )
    ) {
        const option = new Option(category, category);
        option.dataset.customCategory = "true";
        categoryInput.add(option);
    }

    categoryInput.value = category;

    productFormTitle.textContent = product
        ? "Edit Produk"
        : "Tambah Produk";

    saveProductButton.textContent = product
        ? "Simpan Perubahan"
        : "Simpan Produk";

    productFormPanel.classList.remove("hidden");
    showMessage(productsMessage, "");

    if (product?.image) {
        setImagePreview(product.image);
    }

    productFormPanel.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

addProductButton?.addEventListener("click", () => {
    openProductForm();
});

cancelProductButton?.addEventListener("click", () => {
    productFormPanel?.classList.add("hidden");
    productForm?.reset();
    clearImagePreview();
    showMessage(productsMessage, "");
});

productForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (savingProduct || uploadingImage) return;

    const rawPrice = byId("productPrice").value.trim();
    const rawStock = byId("productStock").value.trim();

    const price = Number(rawPrice);
    const stock = Number(rawStock);

    if (
        rawPrice === "" ||
        !Number.isSafeInteger(price) ||
        price < 0
    ) {
        showMessage(
            productsMessage,
            "Harga harus berupa bilangan bulat nol atau lebih.",
            "error"
        );
        return;
    }

    if (
        rawStock === "" ||
        !Number.isSafeInteger(stock) ||
        stock < 0
    ) {
        showMessage(
            productsMessage,
            "Stok harus berupa bilangan bulat nol atau lebih.",
            "error"
        );
        return;
    }

    const id = byId("productId").value;

    const payload = {
        name: byId("productName").value.trim(),
        brand: byId("productBrand").value.trim(),
        category: byId("productCategory").value,
        price,
        stock,
        image: productImageInput.value.trim(),
        description: byId("productDescription").value.trim()
    };

    if (!payload.name || !payload.brand || !payload.category) {
        showMessage(
            productsMessage,
            "Nama, merek, dan kategori wajib diisi.",
            "error"
        );
        return;
    }

    savingProduct = true;

    setButtonLoading(
        saveProductButton,
        true,
        "Menyimpan...",
        id ? "Simpan Perubahan" : "Simpan Produk"
    );

    try {
        const result = await apiRequest(
            id
                ? `/api/admin/products/${encodeURIComponent(id)}`
                : "/api/admin/products",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(payload)
            }
        );

        showMessage(
            productsMessage,
            result.message || "Produk berhasil disimpan.",
            "success"
        );

        productFormPanel.classList.add("hidden");
        productForm.reset();
        clearImagePreview();

        await loadAdminProducts();
    } catch (error) {
        showMessage(productsMessage, error.message, "error");
    } finally {
        savingProduct = false;
        saveProductButton.disabled = false;
        saveProductButton.textContent = "Simpan Produk";
    }
});

productList?.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = Number(button.dataset.id);
    const product = productData.find(
        (item) => Number(item.id) === id
    );

    if (!product) return;

    if (button.dataset.action === "edit") {
        openProductForm(product);
        return;
    }

    if (button.dataset.action !== "delete") return;

    const confirmed = window.confirm(
        `Yakin ingin menghapus produk "${product.name}"?`
    );

    if (!confirmed) return;

    button.disabled = true;

    try {
        const result = await apiRequest(
            `/api/admin/products/${id}`,
            { method: "DELETE" }
        );

        showMessage(
            productsMessage,
            result.message || "Produk berhasil dihapus.",
            "success"
        );

        await loadAdminProducts();
    } catch (error) {
        showMessage(productsMessage, error.message, "error");
        button.disabled = false;
    }
});

/* =========================================
   UPLOAD DAN PREVIEW GAMBAR
========================================= */

productImageFile?.addEventListener("change", async () => {
    const file = productImageFile.files?.[0];

    if (!file) return;

    if (!allowedImageTypes.includes(file.type)) {
        showMessage(
            productsMessage,
            "Pilih gambar berformat JPG, PNG, atau WebP.",
            "error"
        );
        productImageFile.value = "";
        return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
        showMessage(
            productsMessage,
            "Ukuran gambar maksimal 5 MB.",
            "error"
        );
        productImageFile.value = "";
        return;
    }

    if (uploadingImage) return;

    uploadingImage = true;

    if (saveProductButton) {
        saveProductButton.disabled = true;
    }

    if (temporaryPreviewUrl) {
        URL.revokeObjectURL(temporaryPreviewUrl);
    }

    temporaryPreviewUrl = URL.createObjectURL(file);

    if (productImagePreview) {
        productImagePreview.src = temporaryPreviewUrl;
        productImagePreview.classList.remove("hidden");
    }

    const formData = new FormData();
    formData.append("image", file);

    productImageFile.disabled = true;

    showMessage(productsMessage, "Mengunggah gambar...");

    try {
        const result = await apiRequest("/api/admin/upload-image", {
            method: "POST",
            body: formData
        });

        const imageUrl = result.data?.url;

        if (!imageUrl) {
            throw new Error("Server tidak mengembalikan URL gambar.");
        }

        productImageInput.value = imageUrl;
        setImagePreview(imageUrl);

        showMessage(
            productsMessage,
            "Gambar berhasil diunggah. Tekan Simpan Produk untuk menyimpan perubahan.",
            "success"
        );
    } catch (error) {
        showMessage(productsMessage, error.message, "error");
    } finally {
        uploadingImage = false;
        productImageFile.disabled = false;

        if (saveProductButton) {
            saveProductButton.disabled = false;
        }
    }
});

productImageInput?.addEventListener("input", () => {
    const value = productImageInput.value.trim();

    if (!value) {
        clearImagePreview();
        return;
    }

    try {
        const url = new URL(value, window.location.origin);

        if (!["http:", "https:"].includes(url.protocol)) {
            throw new Error("URL gambar tidak valid.");
        }

        setImagePreview(url.href);
    } catch {
        clearImagePreview();
    }
});

/* =========================================
   MULAI APLIKASI ADMIN
========================================= */

checkSession();
