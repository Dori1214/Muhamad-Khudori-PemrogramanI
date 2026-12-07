
"use strict";

/* ========================================
   KONFIGURASI
======================================== */

const API_URL = "/api";

const state = {
    products: [],
    categories: [],
    customers: [],
    cart: [],
    selectedCategory: "all",
    taxPercentage: 0,
    taxSettingsLoaded: false,
    currentUser: null,
    checkoutInProgress: false
};

/* ========================================
   ELEMEN HTML
======================================== */

const elements = {
    productGrid: document.getElementById("productGrid"),
    productSearch: document.getElementById("productSearch"),
    productCount: document.getElementById("productCount"),
    categoryFilter: document.getElementById("categoryFilter"),

    cartItems: document.getElementById("cartItems"),
    cartCount: document.getElementById("cartCount"),

    customerSelect: document.getElementById("customerSelect"),
    paymentMethod: document.getElementById("paymentMethod"),
    discountInput: document.getElementById("discountInput"),
    paidAmount: document.getElementById("paidAmount"),

    subtotalValue: document.getElementById("subtotalValue"),
    discountValue: document.getElementById("discountValue"),
    taxValue: document.getElementById("taxValue"),
    totalValue: document.getElementById("totalValue"),
    changeValue: document.getElementById("changeValue"),

    checkoutButton: document.getElementById("checkoutButton"),
    clearCartButton: document.getElementById("clearCartButton"),

    userName: document.getElementById("userName"),
    userRole: document.getElementById("userRole"),
    userAvatar: document.getElementById("userAvatar"),
    logoutButton: document.getElementById("logoutButton"),

    menuToggle: document.getElementById("menuToggle"),
    sidebar: document.getElementById("sidebar"),
    sidebarOverlay: document.getElementById("sidebarOverlay"),

    currentDate: document.getElementById("currentDate")
};

/* ========================================
   SEMBUNYIKAN FITUR ADMIN
======================================== */

// Jangan tampilkan fitur Admin sebelum role diverifikasi.
document.querySelectorAll("[data-admin-only]").forEach(item => {
    item.hidden = true;
});

/* ========================================
   FORMAT DAN UTILITAS
======================================== */

function formatRupiah(value) {
    const amount = Number(value);

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 2
    }).format(Number.isFinite(amount) ? amount : 0);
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

function showMessage(message) {
    window.alert(String(message));
}

function getArray(result, keys = []) {
    if (Array.isArray(result)) {
        return result;
    }

    if (Array.isArray(result?.data)) {
        return result.data;
    }

    for (const key of keys) {
        if (Array.isArray(result?.[key])) {
            return result[key];
        }

        if (Array.isArray(result?.data?.[key])) {
            return result.data[key];
        }

        if (Array.isArray(result?.data?.data?.[key])) {
            return result.data.data[key];
        }
    }

    return [];
}

function getProductId(product) {
    return String(product.id ?? product.product_id ?? "");
}

function getProductName(product) {
    return String(
        product.name ??
        product.product_name ??
        "Produk tanpa nama"
    );
}

function getProductPrice(product) {
    const price = Number(
        product.selling_price ??
        product.price ??
        product.price_per_day ??
        0
    );

    return Number.isFinite(price) && price >= 0 ? price : 0;
}

function getProductStock(product) {
    const stock = Number(product.stock ?? 0);

    return Number.isFinite(stock) && stock >= 0 ? stock : 0;
}

function getCategoryId(product) {
    if (product.category_id == null) {
        return null;
    }

    return String(product.category_id);
}

function getSafeImageUrl(value) {
    const url = String(value || "").trim();

    if (/^https?:\/\/[^\s]+$/i.test(url)) {
        return url;
    }

    if (
        /^\/uploads\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(url)
    ) {
        return url;
    }

    return "";
}

function getCurrentUserName(user) {
    return (
        user?.name ||
        user?.full_name ||
        user?.username ||
        "Pengguna"
    );
}

function getResponseData(result) {
    if (result?.data?.sale && typeof result.data.sale === "object") {
        return result.data.sale;
    }

    if (result?.data && typeof result.data === "object") {
        return result.data;
    }

    if (result?.sale && typeof result.sale === "object") {
        return result.sale;
    }

    return result;
}

function getSaleField(sale, camelCase, snakeCase) {
    return sale?.[camelCase] ?? sale?.[snakeCase] ?? 0;
}

function getSettingsData(result) {
    return (
        result?.data?.settings ||
        result?.settings ||
        result?.data ||
        result
    );
}

function getTaxPercentage(settings) {
    const value =
        settings?.tax_percentage ??
        settings?.taxPercentage;

    if (value === undefined || value === null || value === "") {
        throw new Error(
            "Pengaturan pajak tidak ditemukan pada respons server."
        );
    }

    const tax = Number(value);

    if (!Number.isFinite(tax) || tax < 0 || tax > 100) {
        throw new Error("Pengaturan pajak tidak valid.");
    }

    return tax;
}

function calculateSubtotal() {
    return state.cart.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
    );
}

function calculateDiscount() {
    const requestedDiscount = Number(
        elements.discountInput?.value || 0
    );

    if (!Number.isFinite(requestedDiscount) || requestedDiscount < 0) {
        return 0;
    }

    return Math.min(requestedDiscount, calculateSubtotal());
}

function calculateTax() {
    const taxableAmount = Math.max(
        0,
        calculateSubtotal() - calculateDiscount()
    );

    return Math.round(
        taxableAmount * state.taxPercentage / 100
    );
}

function calculateTotal() {
    return (
        calculateSubtotal() -
        calculateDiscount() +
        calculateTax()
    );
}

function calculateChange() {
    const paid = Number(elements.paidAmount?.value || 0);

    if (!Number.isFinite(paid)) {
        return 0;
    }

    return Math.max(0, paid - calculateTotal());
}

/* ========================================
   API REQUEST
======================================== */

async function apiRequest(endpoint, options = {}) {
    const headers = {
        Accept: "application/json",
        ...(options.body ? {
            "Content-Type": "application/json"
        } : {}),
        ...options.headers
    };

    const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "same-origin",
        ...options,
        headers
    });

    const result = await response.json().catch(() => ({}));

    if (response.status === 401) {
        window.location.replace("/login.html");

        throw new Error(
            "Sesi telah berakhir. Silakan login kembali."
        );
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

/* ========================================
   PROFIL PENGGUNA
======================================== */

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

        if (
            !user?.id ||
            !["admin", "kasir"].includes(rawRole)
        ) {
            throw new Error("Data pengguna atau role tidak valid.");
        }

        user.role = rawRole;
        state.currentUser = user;

        const name = getCurrentUserName(user);

        if (elements.userName) {
            elements.userName.textContent = name;
        }

        if (elements.userRole) {
            elements.userRole.textContent =
                rawRole === "admin" ? "Admin" : "Kasir";
        }

        if (elements.userAvatar) {
            elements.userAvatar.textContent = name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map(part => part.charAt(0).toUpperCase())
                .join("") || "U";
        }

        document.querySelectorAll("[data-admin-only]").forEach(item => {
            item.hidden = rawRole !== "admin";
        });

        return true;

    } catch (error) {
        console.error("Gagal memuat profil pengguna:", error);

        state.currentUser = null;

        document.querySelectorAll("[data-admin-only]").forEach(item => {
            item.hidden = true;
        });

        window.location.replace("/login.html");

        return false;
    }
}

/* ========================================
   MEMUAT PRODUK
======================================== */

async function loadProducts() {
    if (!elements.productGrid) return;

    try {
        const result = await apiRequest("/products");

        state.products = getArray(result, ["products"])
            .filter(product =>
                Number(product.is_active ?? 1) === 1
            );

        renderProducts();

    } catch (error) {
        console.error("Gagal memuat produk:", error);

        elements.productGrid.innerHTML = `
            <div class="pos-empty">
                <i class="bi bi-exclamation-circle"></i>
                <p>${escapeHTML(error.message)}</p>
            </div>
        `;
    }
}

/* ========================================
   MEMUAT KATEGORI
======================================== */

async function loadCategories() {
    if (!elements.categoryFilter) return;

    try {
        const result = await apiRequest("/categories");

        state.categories = getArray(result, ["categories"]);

        renderCategories();
        renderProducts();

    } catch (error) {
        console.error("Gagal memuat kategori:", error);
    }
}

/* ========================================
   MEMUAT PELANGGAN
======================================== */

async function loadCustomers() {
    if (!elements.customerSelect) return;

    try {
        const result = await apiRequest("/customers");

        state.customers = getArray(result, ["customers"]);

        elements.customerSelect.innerHTML =
            '<option value="">Pelanggan umum</option>';

        state.customers.forEach(customer => {
            const option = document.createElement("option");

            option.value = String(
                customer.id ?? customer.customer_id ?? ""
            );

            option.textContent =
                customer.name ??
                customer.customer_name ??
                "Pelanggan";

            elements.customerSelect.appendChild(option);
        });

    } catch (error) {
        console.error("Gagal memuat pelanggan:", error);
    }
}

/* ========================================
   MEMUAT PENGATURAN PAJAK
======================================== */

async function loadTaxSettings() {
    state.taxSettingsLoaded = false;
    state.taxPercentage = 0;

    updateSummary();

    try {
        // Endpoint ini dapat diakses Admin dan Kasir.
        const result = await apiRequest("/settings/receipt");

        const settings = getSettingsData(result);

        state.taxPercentage = getTaxPercentage(settings);
        state.taxSettingsLoaded = true;

    } catch (error) {
        state.taxPercentage = 0;
        state.taxSettingsLoaded = false;

        console.error(
            "Pengaturan pajak tidak tersedia:",
            error.message
        );
    }

    updateSummary();
}

/* ========================================
   RENDER KATEGORI
======================================== */

function renderCategories() {
    if (!elements.categoryFilter) return;

    const categories = [
        {
            id: "all",
            name: "Semua"
        },
        ...state.categories.map(category => ({
            id: String(category.id ?? category.category_id),
            name: category.name ?? category.category_name
        }))
    ];

    elements.categoryFilter.innerHTML = categories.map(category => `
        <button
            type="button"
            class="filter-chip ${
                String(category.id) === state.selectedCategory
                    ? "active"
                    : ""
            }"
            data-category="${escapeHTML(category.id)}"
        >
            ${escapeHTML(category.name)}
        </button>
    `).join("");
}

/* ========================================
   RENDER PRODUK
======================================== */

function renderProducts() {
    if (!elements.productGrid) return;

    const keyword = String(
        elements.productSearch?.value || ""
    ).trim().toLowerCase();

    const filtered = state.products.filter(product => {
        const name = getProductName(product).toLowerCase();
        const sku = String(product.sku || "").toLowerCase();

        const matchesSearch =
            name.includes(keyword) ||
            sku.includes(keyword);

        const categoryId = getCategoryId(product);

        const matchesCategory =
            state.selectedCategory === "all" ||
            categoryId === state.selectedCategory;

        return matchesSearch && matchesCategory;
    });

    if (elements.productCount) {
        elements.productCount.textContent =
            `${filtered.length} produk`;
    }

    if (!filtered.length) {
        elements.productGrid.innerHTML = `
            <div class="pos-empty">
                <i class="bi bi-search"></i>
                <p>Produk tidak ditemukan.</p>
            </div>
        `;

        return;
    }

    elements.productGrid.innerHTML = filtered.map(product => {
        const id = getProductId(product);
        const name = getProductName(product);
        const price = getProductPrice(product);
        const stock = getProductStock(product);

        const image = getSafeImageUrl(
            product.image || product.image_url
        );

        return `
            <article class="pos-product-card">
                <div class="pos-product-image">
                    ${
                        image
                            ? `<img
                                src="${escapeHTML(image)}"
                                alt="${escapeHTML(name)}"
                                class="pos-product-img"
                            >`
                            : '<i class="bi bi-box-seam"></i>'
                    }
                </div>

                <div class="pos-product-info">
                    <h3>${escapeHTML(name)}</h3>

                    <span class="pos-product-category">
                        ${escapeHTML(
                            product.category_name || "Tanpa kategori"
                        )}
                    </span>

                    <div class="pos-product-bottom">
                        <span class="pos-product-price">
                            ${formatRupiah(price)}
                        </span>

                        <span class="pos-product-stock">
                            Stok: ${escapeHTML(stock)}
                        </span>

                        <button
                            type="button"
                            class="add-product-button"
                            data-add-product="${escapeHTML(id)}"
                            ${stock <= 0 ? "disabled" : ""}
                        >
                            ${
                                stock <= 0
                                    ? "Stok Habis"
                                    : '<i class="bi bi-plus-lg"></i> Tambah'
                            }
                        </button>
                    </div>
                </div>
            </article>
        `;
    }).join("");

    elements.productGrid
        .querySelectorAll(".pos-product-img")
        .forEach(image => {
            image.addEventListener("error", () => {
                image.style.display = "none";
            }, { once: true });
        });
}

/* ========================================
   KERANJANG
======================================== */

function addToCart(productId) {
    const product = state.products.find(
        item => getProductId(item) === String(productId)
    );

    if (!product) {
        showMessage("Produk tidak ditemukan.");
        return;
    }

    const stock = getProductStock(product);

    const existing = state.cart.find(
        item => item.productId === String(productId)
    );

    const currentQuantity = existing
        ? existing.quantity
        : 0;

    if (currentQuantity + 1 > stock) {
        showMessage(
            "Jumlah produk di keranjang sudah mencapai stok tersedia."
        );

        return;
    }

    if (existing) {
        existing.quantity += 1;
    } else {
        state.cart.push({
            productId: String(productId),
            name: getProductName(product),
            price: getProductPrice(product),
            quantity: 1,
            stock
        });
    }

    renderCart();
}

function changeQuantity(productId, change) {
    const item = state.cart.find(
        cartItem => cartItem.productId === String(productId)
    );

    if (!item) return;

    const newQuantity = item.quantity + change;

    if (newQuantity <= 0) {
        state.cart = state.cart.filter(
            cartItem => cartItem.productId !== String(productId)
        );
    } else if (newQuantity <= item.stock) {
        item.quantity = newQuantity;
    } else {
        showMessage("Jumlah melebihi stok yang tersedia.");
    }

    renderCart();
}

function removeCartItem(productId) {
    state.cart = state.cart.filter(
        item => item.productId !== String(productId)
    );

    renderCart();
}

/* ========================================
   RENDER KERANJANG
======================================== */

function renderCart() {
    if (!elements.cartItems) return;

    const totalItems = state.cart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    if (elements.cartCount) {
        elements.cartCount.textContent = totalItems;
    }

    if (!state.cart.length) {
        elements.cartItems.innerHTML = `
            <div class="cart-empty">
                <i class="bi bi-cart"></i>
                <strong>Keranjang masih kosong</strong>
                <span>Pilih produk untuk memulai transaksi.</span>
            </div>
        `;
    } else {
        elements.cartItems.innerHTML = state.cart.map(item => `
            <div class="cart-item">
                <div>
                    <div class="cart-item-name">
                        ${escapeHTML(item.name)}
                    </div>

                    <div class="cart-item-price">
                        ${formatRupiah(item.price)} / item
                    </div>

                    <div class="cart-item-controls">
                        <button
                            class="quantity-button"
                            data-decrease="${escapeHTML(item.productId)}"
                            type="button"
                            aria-label="Kurangi jumlah"
                        >−</button>

                        <span class="quantity-value">
                            ${item.quantity}
                        </span>

                        <button
                            class="quantity-button"
                            data-increase="${escapeHTML(item.productId)}"
                            type="button"
                            aria-label="Tambah jumlah"
                        >+</button>

                        <button
                            class="remove-cart-item"
                            data-remove="${escapeHTML(item.productId)}"
                            type="button"
                            title="Hapus"
                            aria-label="Hapus produk"
                        >
                            <i class="bi bi-trash"></i>
                        </button>
                    </div>
                </div>

                <div class="cart-item-total">
                    ${formatRupiah(item.price * item.quantity)}
                </div>
            </div>
        `).join("");
    }

    updateSummary();
}

/* ========================================
   RINGKASAN TRANSAKSI
======================================== */

function updateSummary() {
    const subtotal = calculateSubtotal();
    const discount = calculateDiscount();
    const tax = calculateTax();
    const total = subtotal - discount + tax;

    const paid = Math.max(
        0,
        Number(elements.paidAmount?.value || 0)
    );

    if (elements.subtotalValue) {
        elements.subtotalValue.textContent =
            formatRupiah(subtotal);
    }

    if (elements.discountValue) {
        elements.discountValue.textContent =
            formatRupiah(discount);
    }

    if (state.taxSettingsLoaded) {
        if (elements.taxValue) {
            elements.taxValue.textContent =
                formatRupiah(tax);
        }

        if (elements.totalValue) {
            elements.totalValue.textContent =
                formatRupiah(total);
        }

        if (elements.changeValue) {
            elements.changeValue.textContent =
                paid >= total
                    ? formatRupiah(paid - total)
                    : "-";
        }
    } else {
        if (elements.taxValue) {
            elements.taxValue.textContent = "Tidak tersedia";
        }

        if (elements.totalValue) {
            elements.totalValue.textContent = "Tidak tersedia";
        }

        if (elements.changeValue) {
            elements.changeValue.textContent = "-";
        }
    }

    if (elements.checkoutButton) {
        elements.checkoutButton.disabled =
            state.cart.length === 0 ||
            state.checkoutInProgress ||
            !state.taxSettingsLoaded;
    }
}

/* ========================================
   VALIDASI TRANSAKSI
======================================== */

function validateCheckout() {
    if (!state.currentUser) {
        showMessage("Profil pengguna belum terverifikasi.");
        return false;
    }

    if (!["admin", "kasir"].includes(state.currentUser.role)) {
        showMessage("Role pengguna tidak memiliki akses POS.");
        return false;
    }

    if (!state.taxSettingsLoaded) {
        showMessage(
            "Pengaturan pajak belum berhasil dimuat. " +
            "Silakan periksa pengaturan toko."
        );

        return false;
    }

    if (!state.cart.length) {
        showMessage("Keranjang masih kosong.");
        return false;
    }

    const subtotal = calculateSubtotal();
    const discount = Number(elements.discountInput?.value);
    const paidAmount = Number(elements.paidAmount?.value);

    if (
        !Number.isFinite(discount) ||
        discount < 0 ||
        !Number.isFinite(paidAmount) ||
        paidAmount < 0
    ) {
        showMessage(
            "Nominal pembayaran atau diskon tidak valid."
        );

        return false;
    }

    if (discount > subtotal) {
        showMessage("Diskon tidak boleh melebihi subtotal.");
        return false;
    }

    const total = calculateTotal();

    if (paidAmount < total) {
        showMessage(
            "Jumlah uang yang diterima belum mencukupi total pembayaran."
        );

        return false;
    }

    if (!elements.paymentMethod?.value) {
        showMessage("Pilih metode pembayaran.");
        return false;
    }

    // Periksa ulang stok berdasarkan data produk terakhir yang dimuat.
    for (const item of state.cart) {
        const product = state.products.find(
            productItem =>
                getProductId(productItem) === item.productId
        );

        if (!product) {
            showMessage(`Produk ${item.name} tidak ditemukan.`);
            return false;
        }

        if (item.quantity > getProductStock(product)) {
            showMessage(
                `Stok produk ${item.name} tidak mencukupi.`
            );

            return false;
        }
    }

    return true;
}

/* ========================================
   CHECKOUT
======================================== */

async function checkout() {
    if (state.checkoutInProgress) return;

    if (!validateCheckout()) return;

    const discount = Number(elements.discountInput.value);
    const paidAmount = Number(elements.paidAmount.value);

    const payload = {
        items: state.cart.map(item => ({
            product_id: item.productId,
            quantity: item.quantity
        })),

        customer_id: elements.customerSelect?.value || null,

        discount,
        paid_amount: paidAmount,
        payment_method: elements.paymentMethod.value
    };

    state.checkoutInProgress = true;

    if (elements.checkoutButton) {
        elements.checkoutButton.disabled = true;

        elements.checkoutButton.innerHTML = `
            <i class="bi bi-arrow-repeat"></i>
            Memproses...
        `;
    }

    try {
        const result = await apiRequest("/sales", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        const sale = getResponseData(result);

        const invoiceNumber =
            sale.invoiceNumber ??
            sale.invoice_number;

        if (!invoiceNumber) {
            throw new Error(
                "Respons transaksi tidak memiliki nomor invoice. " +
                "Periksa riwayat penjualan sebelum mencoba kembali."
            );
        }

        const subtotal = getSaleField(
            sale,
            "subtotal",
            "subtotal"
        );

        const saleDiscount = getSaleField(
            sale,
            "discount",
            "discount"
        );

        const tax = getSaleField(
            sale,
            "tax",
            "tax"
        );

        const total = getSaleField(
            sale,
            "total",
            "total"
        );

        const paid = getSaleField(
            sale,
            "paidAmount",
            "paid_amount"
        );

        const change = getSaleField(
            sale,
            "changeAmount",
            "change_amount"
        );

        // Transaksi berhasil disimpan di server.
        state.cart = [];

        if (elements.discountInput) {
            elements.discountInput.value = "0";
        }

        if (elements.paidAmount) {
            elements.paidAmount.value = "";
        }

        if (elements.customerSelect) {
            elements.customerSelect.value = "";
        }

        renderCart();

        showMessage(
            "Transaksi berhasil!\n\n" +
            `Nomor invoice: ${invoiceNumber}\n` +
            `Subtotal: ${formatRupiah(subtotal)}\n` +
            `Diskon: ${formatRupiah(saleDiscount)}\n` +
            `Pajak: ${formatRupiah(tax)}\n` +
            `Total: ${formatRupiah(total)}\n` +
            `Dibayar: ${formatRupiah(paid)}\n` +
            `Kembalian: ${formatRupiah(change)}`
        );

        await loadProducts();

    } catch (error) {
        console.error("Gagal memproses transaksi:", error);

        showMessage(
            `Transaksi gagal: ${error.message}`
        );

    } finally {
        state.checkoutInProgress = false;

        if (elements.checkoutButton) {
            elements.checkoutButton.innerHTML = `
                <i class="bi bi-check-circle"></i>
                Proses Transaksi
            `;
        }

        updateSummary();
    }
}

/* ========================================
   LOGOUT
======================================== */

async function handleLogout() {
    if (!window.confirm("Apakah kamu yakin ingin keluar?")) {
        return;
    }

    if (elements.logoutButton) {
        elements.logoutButton.disabled = true;
    }

    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        window.location.replace("/login.html");

    } catch (error) {
        console.error("Gagal logout:", error);

        if (!error.message.includes("Sesi telah berakhir")) {
            showMessage(error.message);

            if (elements.logoutButton) {
                elements.logoutButton.disabled = false;
            }
        }
    }
}

/* ========================================
   SIDEBAR
======================================== */

function initializeSidebar() {
    if (!elements.menuToggle || !elements.sidebar) {
        return;
    }

    elements.menuToggle.addEventListener("click", () => {
        const isOpen = elements.sidebar.classList.contains("active");

        elements.sidebar.classList.toggle("active", !isOpen);
        elements.sidebarOverlay?.classList.toggle("active", !isOpen);

        elements.menuToggle.setAttribute(
            "aria-expanded",
            String(!isOpen)
        );
    });

    elements.sidebarOverlay?.addEventListener("click", closeSidebar);

    window.addEventListener("resize", () => {
        if (window.innerWidth > 768) {
            closeSidebar();
        }
    });
}

function closeSidebar() {
    elements.sidebar?.classList.remove("active");
    elements.sidebarOverlay?.classList.remove("active");

    elements.menuToggle?.setAttribute("aria-expanded", "false");
}

/* ========================================
   EVENT LISTENERS
======================================== */

function setupEvents() {
    elements.productSearch?.addEventListener(
        "input",
        renderProducts
    );

    elements.categoryFilter?.addEventListener("click", event => {
        const button = event.target.closest("[data-category]");

        if (!button) return;

        state.selectedCategory = button.dataset.category;

        renderCategories();
        renderProducts();
    });

    elements.productGrid?.addEventListener("click", event => {
        const button = event.target.closest("[data-add-product]");

        if (!button || button.disabled) return;

        addToCart(button.dataset.addProduct);
    });

    elements.cartItems?.addEventListener("click", event => {
        const increase = event.target.closest("[data-increase]");
        const decrease = event.target.closest("[data-decrease]");
        const remove = event.target.closest("[data-remove]");

        if (increase) {
            changeQuantity(increase.dataset.increase, 1);
        }

        if (decrease) {
            changeQuantity(decrease.dataset.decrease, -1);
        }

        if (remove) {
            removeCartItem(remove.dataset.remove);
        }
    });

    elements.discountInput?.addEventListener(
        "input",
        updateSummary
    );

    elements.paidAmount?.addEventListener(
        "input",
        updateSummary
    );

    elements.clearCartButton?.addEventListener("click", () => {
        if (!state.cart.length) return;

        if (window.confirm(
            "Kosongkan semua produk dari keranjang?"
        )) {
            state.cart = [];
            renderCart();
        }
    });

    elements.checkoutButton?.addEventListener(
        "click",
        checkout
    );

    elements.logoutButton?.addEventListener(
        "click",
        handleLogout
    );
}

/* ========================================
   TANGGAL
======================================== */

function showCurrentDate() {
    if (!elements.currentDate) return;

    elements.currentDate.textContent =
        new Intl.DateTimeFormat("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }).format(new Date());
}

/* ========================================
   INISIALISASI POS
======================================== */

async function initializePOS() {
    showCurrentDate();

    initializeSidebar();
    setupEvents();

    renderCart();
    updateSummary();

    const isLoggedIn = await loadUserProfile();

    if (!isLoggedIn) return;

    await Promise.all([
        loadProducts(),
        loadCategories(),
        loadCustomers(),
        loadTaxSettings()
    ]);
}

document.addEventListener(
    "DOMContentLoaded",
    initializePOS
);
