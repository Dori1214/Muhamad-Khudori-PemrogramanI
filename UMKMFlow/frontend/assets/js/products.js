
"use strict";

// ==========================================
// KONFIGURASI DAN STATE
// ==========================================

const API_URL = "/api";

const state = {
    products: [],
    categories: [],
    filteredProducts: [],
    editingId: null,
    currentUser: null,
    isAdmin: false,
    isLoading: false,
    isSaving: false
};

const el = {
    tableBody: document.getElementById("productsTableBody"),
    search: document.getElementById("productSearch"),
    categoryFilter: document.getElementById("categoryFilter"),
    stockFilter: document.getElementById("stockFilter"),
    modal: document.getElementById("productModal"),
    form: document.getElementById("productForm"),
    modalTitle: document.getElementById("productModalTitle"),
    saveButton: document.getElementById("saveProductButton"),
    stock: document.getElementById("productStock"),
    sidebar: document.getElementById("sidebar"),
    sidebarOverlay: document.getElementById("sidebarOverlay"),
    productCount: document.getElementById("productCount"),
    addButton: document.getElementById("addProductButton"),
    refreshButton: document.getElementById("refreshProductsButton"),
    logoutButton: document.getElementById("logoutButton"),
    menuToggle: document.getElementById("menuToggle")
};

let productImageObjectUrl = null;

// ==========================================
// HELPER
// ==========================================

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
    const number = Number(value);

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 2
    }).format(Number.isFinite(number) ? number : 0);
}

function formatNumber(value) {
    const number = Number(value || 0);

    return number.toLocaleString("id-ID", {
        maximumFractionDigits: 2
    });
}

function parseNumber(value) {
    const number = Number(value);

    return Number.isFinite(number) ? number : NaN;
}

function getProductId(product) {
    return String(product.id ?? product.product_id ?? "");
}

function getCategoryId(product) {
    const id = product.category_id;

    return id === null || id === undefined
        ? ""
        : String(id);
}

function getStockStatus(product) {
    const stock = Number(product.stock ?? 0);
    const minimum = Number(product.min_stock ?? 0);

    if (stock <= 0) return "empty";
    if (stock <= minimum) return "low";

    return "available";
}

function getStatusLabel(status) {
    const labels = {
        empty: "Stok Habis",
        low: "Stok Menipis",
        available: "Tersedia"
    };

    return labels[status] || "Tidak diketahui";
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

function getSafeImageUrl(value) {
    const image = String(value || "").trim();

    if (!image) return null;

    if (
        /^\/(?!\/)[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp)$/i.test(image)
    ) {
        return image;
    }

    try {
        const url = new URL(image);

        if (
            (url.protocol === "https:" || url.protocol === "http:") &&
            !url.username &&
            !url.password
        ) {
            return url.href;
        }
    } catch {
        return null;
    }

    return null;
}

function getUserName(user) {
    return (
        user?.name ||
        user?.full_name ||
        user?.username ||
        "Pengguna"
    );
}

function showMessage(message) {
    window.alert(String(message));
}

// ==========================================
// UPLOAD DAN PREVIEW GAMBAR
// ==========================================

function clearProductImagePreview() {
    const preview = getElement("productImagePreview");
    const previewImage = getElement("productImagePreviewImg");

    if (productImageObjectUrl) {
        URL.revokeObjectURL(productImageObjectUrl);
        productImageObjectUrl = null;
    }

    if (previewImage) {
        previewImage.removeAttribute("src");
        previewImage.onerror = null;
    }

    if (preview) {
        preview.hidden = true;
    }
}

function showProductImagePreview(imageUrl) {
    const preview = getElement("productImagePreview");
    const previewImage = getElement("productImagePreviewImg");

    if (!preview || !previewImage) return;

    if (!imageUrl) {
        clearProductImagePreview();
        return;
    }

    previewImage.onerror = () => {
        clearProductImagePreview();
    };

    previewImage.src = imageUrl;
    preview.hidden = false;
}

function handleProductImageChange(event) {
    const file = event.target.files?.[0];

    clearProductImagePreview();

    if (!file) return;

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
        showMessage("Format gambar harus JPG, PNG, atau WEBP.");
        event.target.value = "";
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        showMessage("Ukuran gambar maksimal 5 MB.");
        event.target.value = "";
        return;
    }

    productImageObjectUrl = URL.createObjectURL(file);

    showProductImagePreview(productImageObjectUrl);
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
// PROFIL PENGGUNA
// ==========================================

function applyRoleVisibility() {
    document.querySelectorAll("[data-admin-only]").forEach(element => {
        element.hidden = !state.isAdmin;
    });

    if (el.addButton) {
        el.addButton.hidden = !state.isAdmin;
    }
}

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
            throw new Error(
                "Informasi pengguna atau role tidak valid."
            );
        }

        user.role = rawRole;

        state.currentUser = user;
        state.isAdmin = rawRole === "admin";

        const name = getUserName(user);

        const nameElement = getElement("userName");
        const roleElement = getElement("userRole");
        const avatarElement = getElement("userAvatar");

        if (nameElement) {
            nameElement.textContent = name;
        }

        if (roleElement) {
            roleElement.textContent = state.isAdmin
                ? "Admin"
                : "Kasir";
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
        console.error("Gagal memuat profil pengguna:", error);

        state.currentUser = null;
        state.isAdmin = false;

        applyRoleVisibility();

        throw error;
    }
}

// ==========================================
// KATEGORI
// ==========================================

async function loadCategories() {
    const result = await apiRequest("/categories");

    state.categories = getArray(result, ["categories"]);

    const options = state.categories.map(category => {
        const id = category.id ?? category.category_id;
        const name = category.name ?? category.category_name;

        return `
            <option value="${escapeHTML(id)}">
                ${escapeHTML(name)}
            </option>
        `;
    }).join("");

    if (el.categoryFilter) {
        const selectedValue = el.categoryFilter.value;

        el.categoryFilter.innerHTML =
            '<option value="">Semua Kategori</option>' + options;

        if (
            state.categories.some(category =>
                String(category.id ?? category.category_id) === selectedValue
            )
        ) {
            el.categoryFilter.value = selectedValue;
        }
    }

    const productCategory = getElement("productCategory");

    if (productCategory) {
        productCategory.innerHTML =
            '<option value="">Tanpa Kategori</option>' + options;
    }
}

// ==========================================
// PRODUK
// ==========================================

async function loadProducts() {
    if (state.isLoading) return;

    state.isLoading = true;

    if (el.tableBody) {
        el.tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="table-message">
                    Memuat produk...
                </td>
            </tr>
        `;
    }

    try {
        const result = await apiRequest("/products");

        state.products = getArray(result, ["products"]);

        updateStatistics();
        applyFilters();

    } catch (error) {
        if (el.tableBody) {
            el.tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="table-message">
                        ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        if (el.productCount) {
            el.productCount.textContent = "Gagal memuat produk";
        }

        throw error;

    } finally {
        state.isLoading = false;
    }
}

function updateStatistics() {
    const total = state.products.length;

    const available = state.products.filter(
        product => getStockStatus(product) === "available"
    ).length;

    const low = state.products.filter(
        product => getStockStatus(product) === "low"
    ).length;

    const totalElement = getElement("totalProducts");
    const availableElement = getElement("availableProducts");
    const lowElement = getElement("lowStockProducts");

    if (totalElement) {
        totalElement.textContent = total.toLocaleString("id-ID");
    }

    if (availableElement) {
        availableElement.textContent =
            available.toLocaleString("id-ID");
    }

    if (lowElement) {
        lowElement.textContent = low.toLocaleString("id-ID");
    }
}

// ==========================================
// FILTER PRODUK
// ==========================================

function applyFilters() {
    const keyword = String(el.search?.value || "")
        .trim()
        .toLowerCase();

    const categoryId = String(el.categoryFilter?.value || "");
    const stockStatus = String(el.stockFilter?.value || "");

    state.filteredProducts = state.products.filter(product => {
        const searchable = [
            product.name,
            product.sku,
            product.barcode
        ].join(" ").toLowerCase();

        const matchesSearch = searchable.includes(keyword);

        const matchesCategory = !categoryId ||
            getCategoryId(product) === categoryId;

        const matchesStock = !stockStatus ||
            getStockStatus(product) === stockStatus;

        return (
            matchesSearch &&
            matchesCategory &&
            matchesStock
        );
    });

    renderProducts();
}

// ==========================================
// TAMPILAN TABEL
// ==========================================

function renderProducts() {
    if (!el.tableBody) return;

    if (state.filteredProducts.length === 0) {
        el.tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="table-message">
                    ${
                        state.products.length
                            ? "Produk tidak ditemukan."
                            : "Belum ada produk. Silakan tambahkan produk pertama."
                    }
                </td>
            </tr>
        `;

        if (el.productCount) {
            el.productCount.textContent = "Menampilkan 0 produk";
        }

        return;
    }

    el.tableBody.innerHTML = state.filteredProducts.map(product => {
        const id = getProductId(product);
        const status = getStockStatus(product);

        const category = state.categories.find(item =>
            String(item.id ?? item.category_id) === getCategoryId(product)
        );

        const imageUrl = getSafeImageUrl(
            product.image || product.image_url
        );

        const imageHTML = imageUrl
            ? `
                <img
                    src="${escapeHTML(imageUrl)}"
                    alt="${escapeHTML(product.name)}"
                    class="product-image-preview"
                    loading="lazy"
                >
            `
            : `
                <div class="product-image-placeholder">
                    <i class="bi bi-box-seam"></i>
                </div>
            `;

        return `
            <tr>
                <td>
                    <div class="product-name-cell">
                        ${imageHTML}

                        <span class="product-name-text">
                            ${escapeHTML(product.name)}
                        </span>
                    </div>
                </td>

                <td>${escapeHTML(product.sku || "-")}</td>

                <td>
                    ${escapeHTML(
                        category?.name ||
                        category?.category_name ||
                        product.category_name ||
                        "-"
                    )}
                </td>

                <td>
                    ${escapeHTML(formatRupiah(product.cost_price))}
                </td>

                <td>
                    ${escapeHTML(formatRupiah(product.selling_price))}
                </td>

                <td>
                    ${formatNumber(product.stock)}
                    ${escapeHTML(product.unit || "pcs")}
                </td>

                <td>
                    <span class="product-status ${status}">
                        ${getStatusLabel(status)}
                    </span>
                </td>

                <td>
                    <div class="product-action-group">
                        ${
                            state.isAdmin
                                ? `
                                    <button
                                        type="button"
                                        class="product-action-button"
                                        data-edit-id="${escapeHTML(id)}"
                                        title="Edit produk"
                                        aria-label="Edit produk"
                                    >
                                        <i class="bi bi-pencil"></i>
                                    </button>

                                    <button
                                        type="button"
                                        class="product-action-button delete"
                                        data-delete-id="${escapeHTML(id)}"
                                        title="Nonaktifkan produk"
                                        aria-label="Nonaktifkan produk"
                                    >
                                        <i class="bi bi-trash"></i>
                                    </button>
                                `
                                : '<span>-</span>'
                        }
                    </div>
                </td>
            </tr>
        `;
    }).join("");

    el.tableBody
        .querySelectorAll(".product-image-preview")
        .forEach(image => {
            image.addEventListener("error", () => {
                const placeholder = document.createElement("div");

                placeholder.className = "product-image-placeholder";
                placeholder.innerHTML =
                    '<i class="bi bi-box-seam"></i>';

                image.replaceWith(placeholder);
            }, { once: true });
        });

    if (el.productCount) {
        el.productCount.textContent =
            `Menampilkan ${state.filteredProducts.length} dari ${state.products.length} produk`;
    }
}

// ==========================================
// MODAL PRODUK
// ==========================================

function openAddModal() {
    if (!state.isAdmin) {
        showMessage("Hanya Admin yang dapat menambahkan produk.");
        return;
    }

    if (!el.form || !el.modal) return;

    state.editingId = null;

    el.form.reset();
    clearProductImagePreview();

    const productId = getElement("productId");

    if (productId) productId.value = "";

    if (getElement("productCostPrice")) {
        getElement("productCostPrice").value = "0";
    }

    if (getElement("productStock")) {
        getElement("productStock").value = "0";
        getElement("productStock").disabled = false;
    }

    if (getElement("productMinStock")) {
        getElement("productMinStock").value = "5";
    }

    if (getElement("productUnit")) {
        getElement("productUnit").value = "pcs";
    }

    if (el.modalTitle) {
        el.modalTitle.textContent = "Tambah Produk";
    }

    setSaveButtonLoading(false);

    el.modal.classList.add("show");
}

function openEditModal(id) {
    if (!state.isAdmin) {
        showMessage("Hanya Admin yang dapat mengedit produk.");
        return;
    }

    if (!el.form || !el.modal) return;

    const product = state.products.find(
        item => getProductId(item) === String(id)
    );

    if (!product) {
        showMessage("Produk tidak ditemukan.");
        return;
    }

    state.editingId = getProductId(product);

    el.form.reset();
    clearProductImagePreview();

    const fields = {
        productId: state.editingId,
        productName: product.name || "",
        productSKU: product.sku || "",
        productBarcode: product.barcode || "",
        productCategory: getCategoryId(product),
        productCostPrice: product.cost_price ?? 0,
        productSellingPrice: product.selling_price ?? 0,
        productStock: product.stock ?? 0,
        productMinStock: product.min_stock ?? 5,
        productUnit: product.unit || "pcs",
        productDescription: product.description || ""
    };

    Object.entries(fields).forEach(([id, value]) => {
        const element = getElement(id);

        if (element) {
            element.value = value;
        }
    });

    // Stok dikelola melalui halaman Manajemen Stok.
    if (el.stock) {
        el.stock.disabled = true;
    }

    const imageUrl = getSafeImageUrl(
        product.image || product.image_url
    );

    if (imageUrl) {
        showProductImagePreview(imageUrl);
    }

    if (el.modalTitle) {
        el.modalTitle.textContent = "Edit Produk";
    }

    setSaveButtonLoading(false);

    el.modal.classList.add("show");
}

function closeModal() {
    if (!el.modal) return;

    el.modal.classList.remove("show");

    if (el.stock) {
        el.stock.disabled = false;
    }

    state.editingId = null;

    el.form?.reset();

    clearProductImagePreview();

    setSaveButtonLoading(false);
}

function setSaveButtonLoading(isLoading) {
    if (!el.saveButton) return;

    el.saveButton.disabled = isLoading;

    if (isLoading) {
        el.saveButton.innerHTML =
            '<i class="bi bi-arrow-repeat"></i> Menyimpan...';

        return;
    }

    el.saveButton.innerHTML = state.editingId !== null
        ? '<i class="bi bi-check-lg"></i> Simpan Perubahan'
        : '<i class="bi bi-check-lg"></i> Simpan Produk';
}

// ==========================================
// VALIDASI PRODUK
// ==========================================

function validateProductNumber(value, label) {
    const number = parseNumber(value);

    if (!Number.isFinite(number) || number < 0) {
        throw new Error(`${label} harus berupa angka valid dan tidak negatif.`);
    }

    if (
        Math.abs(number * 100 - Math.round(number * 100)) > 0.000001
    ) {
        throw new Error(`${label} maksimal memiliki 2 angka desimal.`);
    }

    return number;
}

// ==========================================
// SIMPAN PRODUK
// ==========================================

async function saveProduct(event) {
    event.preventDefault();

    if (!state.isAdmin) {
        showMessage("Hanya Admin yang dapat mengelola produk.");
        return;
    }

    if (state.isSaving) return;

    if (!el.form) return;

    const name = getElement("productName")?.value.trim() || "";
    const sku = getElement("productSKU")?.value.trim() || "";

    if (!name || !sku) {
        showMessage("Nama produk dan SKU wajib diisi.");
        return;
    }

    const isEditing = state.editingId !== null;
    const editingId = state.editingId;

    let costPrice;
    let sellingPrice;
    let minStock;
    let stock;

    try {
        costPrice = validateProductNumber(
            getElement("productCostPrice")?.value || 0,
            "Harga modal"
        );

        sellingPrice = validateProductNumber(
            getElement("productSellingPrice")?.value,
            "Harga jual"
        );

        minStock = validateProductNumber(
            getElement("productMinStock")?.value || 5,
            "Stok minimum"
        );

        if (!isEditing) {
            stock = validateProductNumber(
                getElement("productStock")?.value,
                "Stok awal"
            );
        }

    } catch (error) {
        showMessage(error.message);
        return;
    }

    const imageFile =
        getElement("productImage")?.files?.[0] || null;

    if (imageFile) {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(imageFile.type)) {
            showMessage("Format gambar harus JPG, PNG, atau WEBP.");
            return;
        }

        if (imageFile.size > 5 * 1024 * 1024) {
            showMessage("Ukuran gambar maksimal 5 MB.");
            return;
        }
    }

    const formData = new FormData();

    formData.append("name", name);
    formData.append("sku", sku);

    formData.append(
        "barcode",
        getElement("productBarcode")?.value.trim() || ""
    );

    formData.append(
        "category_id",
        getElement("productCategory")?.value || ""
    );

    formData.append("cost_price", String(costPrice));
    formData.append("selling_price", String(sellingPrice));
    formData.append("min_stock", String(minStock));

    formData.append(
        "unit",
        getElement("productUnit")?.value.trim() || "pcs"
    );

    formData.append(
        "description",
        getElement("productDescription")?.value.trim() || ""
    );

    if (!isEditing) {
        formData.append("stock", String(stock));
    }

    if (imageFile) {
        formData.append("image", imageFile);
    }

    const endpoint = isEditing
        ? `/products/${encodeURIComponent(editingId)}`
        : "/products";

    state.isSaving = true;
    setSaveButtonLoading(true);

    try {
        const result = await apiRequest(endpoint, {
            method: isEditing ? "PUT" : "POST",
            body: formData
        });

        closeModal();

        showMessage(
            result.message ||
            (
                isEditing
                    ? "Produk berhasil diperbarui."
                    : "Produk berhasil ditambahkan."
            )
        );

        await loadProducts();

    } catch (error) {
        console.error("Gagal menyimpan produk:", error);

        showMessage(`Gagal menyimpan produk: ${error.message}`);

    } finally {
        state.isSaving = false;
        setSaveButtonLoading(false);
    }
}

// ==========================================
// NONAKTIFKAN PRODUK
// ==========================================

async function deleteProduct(id) {
    if (!state.isAdmin) {
        showMessage("Hanya Admin yang dapat menonaktifkan produk.");
        return;
    }

    const product = state.products.find(
        item => getProductId(item) === String(id)
    );

    if (!product) {
        showMessage("Produk tidak ditemukan.");
        return;
    }

    const confirmed = window.confirm(
        `Apakah kamu yakin ingin menonaktifkan produk "${product.name}"?\n\n` +
        "Produk tidak akan ditampilkan dalam katalog aktif."
    );

    if (!confirmed) return;

    try {
        const result = await apiRequest(
            `/products/${encodeURIComponent(id)}`,
            { method: "DELETE" }
        );

        showMessage(
            result.message || "Produk berhasil dinonaktifkan."
        );

        await loadProducts();

    } catch (error) {
        console.error("Gagal menonaktifkan produk:", error);

        showMessage(
            `Gagal menonaktifkan produk: ${error.message}`
        );
    }
}

// ==========================================
// SIDEBAR
// ==========================================

function openSidebar() {
    el.sidebar?.classList.add("open");
    el.sidebarOverlay?.classList.add("show");

    el.menuToggle?.setAttribute("aria-expanded", "true");
}

function closeSidebar() {
    el.sidebar?.classList.remove("open");
    el.sidebarOverlay?.classList.remove("show");

    el.menuToggle?.setAttribute("aria-expanded", "false");
}

function toggleSidebar() {
    const isOpen = el.sidebar?.classList.contains("open");

    if (isOpen) {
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

    if (el.logoutButton) {
        el.logoutButton.disabled = true;
    }

    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        window.location.replace("/login.html");

    } catch (error) {
        if (error.message !== "Sesi login telah berakhir.") {
            showMessage(`Gagal logout: ${error.message}`);

            if (el.logoutButton) {
                el.logoutButton.disabled = false;
            }
        }
    }
}

// ==========================================
// EVENT LISTENERS
// ==========================================

function setupEvents() {
    el.addButton?.addEventListener("click", openAddModal);

    getElement("closeProductModal")
        ?.addEventListener("click", closeModal);

    getElement("cancelProductModal")
        ?.addEventListener("click", closeModal);

    el.modal?.addEventListener("click", event => {
        if (event.target === el.modal) {
            closeModal();
        }
    });

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            el.modal?.classList.contains("show")
        ) {
            closeModal();
        }
    });

    el.form?.addEventListener("submit", saveProduct);

    getElement("productImage")
        ?.addEventListener("change", handleProductImageChange);

    el.search?.addEventListener("input", applyFilters);

    el.categoryFilter?.addEventListener("change", applyFilters);

    el.stockFilter?.addEventListener("change", applyFilters);

    el.refreshButton?.addEventListener("click", () => {
        loadProducts().catch(error => {
            console.error("Gagal memuat ulang produk:", error);
        });
    });

    el.tableBody?.addEventListener("click", event => {
        const editButton = event.target.closest("[data-edit-id]");
        const deleteButton = event.target.closest("[data-delete-id]");

        if (editButton) {
            openEditModal(editButton.dataset.editId);
        }

        if (deleteButton) {
            deleteProduct(deleteButton.dataset.deleteId);
        }
    });

    el.logoutButton?.addEventListener("click", handleLogout);

    el.menuToggle?.addEventListener("click", toggleSidebar);

    el.sidebarOverlay?.addEventListener("click", closeSidebar);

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
// TANGGAL
// ==========================================

function showCurrentDate() {
    const dateElement = getElement("currentDate");

    if (!dateElement) return;

    dateElement.textContent = new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());
}

// ==========================================
// INISIALISASI
// ==========================================

async function initializeProducts() {
    // Sembunyikan seluruh elemen khusus Admin
    // sebelum profil pengguna selesai diverifikasi.
    applyRoleVisibility();

    showCurrentDate();
    setupEvents();

    try {
        const authenticated = await loadUserProfile();

        if (!authenticated) return;

        await Promise.all([
            loadCategories(),
            loadProducts()
        ]);

    } catch (error) {
        console.error(
            "Inisialisasi halaman produk gagal:",
            error
        );

        if (error.message !== "Sesi login telah berakhir.") {
            showMessage(
                `Gagal memuat halaman produk: ${error.message}`
            );
        }
    }
}

document.addEventListener(
    "DOMContentLoaded",
    initializeProducts
);
