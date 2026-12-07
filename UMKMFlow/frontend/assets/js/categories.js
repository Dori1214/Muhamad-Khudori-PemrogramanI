
"use strict";

// ==========================================
// CONFIGURATION
// ==========================================

const API_URL = "/api";

// ==========================================
// DOM ELEMENTS
// ==========================================

const tableBody = document.getElementById("categoriesTableBody");
const categoryForm = document.getElementById("categoryForm");
const categoryModal = document.getElementById("categoryModal");
const searchInput = document.getElementById("searchCategory");

const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");

const addCategoryButton = document.getElementById("addCategoryButton");

// ==========================================
// STATE
// ==========================================

const state = {
    categories: [],
    currentUser: null,
    isSaving: false,
    isLoading: false,
    isDeleting: false
};

// ==========================================
// HELPER FUNCTIONS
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

function normalizeRole(role) {
    return String(role || "").trim().toLowerCase();
}

function getCategoryId(category) {
    return category?.id ?? category?.category_id ?? null;
}

function getProductCount(category) {
    const count = Number(
        category?.product_count ??
        category?.productCount ??
        category?.total_products ??
        0
    );

    return Number.isFinite(count) && count >= 0 ? count : 0;
}

function getCategoryName(category) {
    return category?.name || category?.category_name || "Tanpa nama";
}

function getCategoryDescription(category) {
    return category?.description || "";
}

function getCategoryData(result) {
    if (Array.isArray(result)) {
        return result;
    }

    if (Array.isArray(result?.data)) {
        return result.data;
    }

    if (Array.isArray(result?.categories)) {
        return result.categories;
    }

    if (Array.isArray(result?.data?.categories)) {
        return result.data.categories;
    }

    return [];
}

function isAdmin() {
    return normalizeRole(state.currentUser?.role) === "admin";
}

function getUserName(user) {
    return (
        user?.name ||
        user?.full_name ||
        user?.username ||
        "Pengguna"
    );
}

function showCategoryMessage(message, type = "error") {
    const element = getElement("categoryFormMessage");

    if (!element) return;

    element.textContent = message;
    element.className = `category-form-message show ${type}`;
}

function clearCategoryMessage() {
    const element = getElement("categoryFormMessage");

    if (!element) return;

    element.textContent = "";
    element.className = "category-form-message";
}

// ==========================================
// ROLE VISIBILITY
// ==========================================

function setElementVisibility(element, visible) {
    if (!element) return;

    element.hidden = !visible;

    if (visible) {
        element.style.removeProperty("display");
    } else {
        element.style.setProperty("display", "none", "important");
    }
}

function applyRoleVisibility() {
    const admin = isAdmin();

    document.querySelectorAll("[data-admin-only]").forEach(element => {
        setElementVisibility(element, admin);
    });

    // Tombol tambah kategori hanya untuk Admin.
    setElementVisibility(addCategoryButton, admin);

    // Modal tidak boleh dibuka oleh Kasir.
    if (!admin) {
        categoryModal?.classList.remove("show");
    }
}

// ==========================================
// API REQUEST
// ==========================================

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
            "Kamu tidak memiliki izin untuk melakukan tindakan ini."
        );
    }

    if (!response.ok || result.success === false) {
        throw new Error(
            result.message ||
            "Terjadi kesalahan pada server."
        );
    }

    return result;
}

// ==========================================
// USER PROFILE
// ==========================================

async function loadUserProfile() {
    try {
        const result = await apiRequest("/auth/me");

        const user =
            result?.data?.user ||
            result?.user ||
            result?.data ||
            null;

        const role = normalizeRole(user?.role);
        const userId = user?.id ?? user?.user_id;

        if (
            userId == null ||
            !["admin", "kasir"].includes(role)
        ) {
            throw new Error(
                "Informasi pengguna atau role tidak valid."
            );
        }

        state.currentUser = {
            ...user,
            role
        };

        const name = getUserName(user);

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

        applyRoleVisibility();

        return true;

    } catch (error) {
        state.currentUser = null;
        applyRoleVisibility();

        console.error(
            "Gagal memuat profil pengguna:",
            error
        );

        throw error;
    }
}

// ==========================================
// LOAD CATEGORIES
// ==========================================

async function loadCategories() {
    if (state.isLoading) return;

    state.isLoading = true;

    if (tableBody) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="4" class="category-empty">
                    Memuat kategori...
                </td>
            </tr>
        `;
    }

    try {
        const result = await apiRequest("/categories");

        state.categories = getCategoryData(result);

        renderCategories();
        updateStatistics();

    } catch (error) {
        state.categories = [];

        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="4" class="category-empty">
                        ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        const countElement = getElement("categoryCount");

        if (countElement) {
            countElement.textContent = "Kategori gagal dimuat.";
        }

        updateStatistics();

        throw error;

    } finally {
        state.isLoading = false;
    }
}

// ==========================================
// RENDER CATEGORIES
// ==========================================

function renderCategories() {
    if (!tableBody) return;

    const keyword = searchInput?.value.trim().toLowerCase() || "";

    const filteredCategories = state.categories.filter(category => {
        const name = getCategoryName(category).toLowerCase();
        const description = getCategoryDescription(category).toLowerCase();

        return (
            name.includes(keyword) ||
            description.includes(keyword)
        );
    });

    const admin = isAdmin();

    // Sembunyikan kolom aksi sesuai role.
    const actionHeader = document.querySelector(
        ".category-table thead th[data-admin-only]"
    );

    setElementVisibility(actionHeader, admin);

    if (filteredCategories.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="${admin ? 4 : 3}" class="category-empty">
                    ${keyword
                        ? "Tidak ada kategori yang ditemukan."
                        : "Belum ada kategori."
                    }
                </td>
            </tr>
        `;

        const countElement = getElement("categoryCount");

        if (countElement) {
            countElement.textContent =
                keyword
                    ? "Tidak ada kategori yang cocok."
                    : "Belum ada kategori.";
        }

        return;
    }

    tableBody.innerHTML = filteredCategories.map(category => {
        const categoryId = getCategoryId(category);
        const productCount = getProductCount(category);
        const categoryName = getCategoryName(category);
        const description = getCategoryDescription(category);

        const actionCell = admin
            ? `
                <td data-admin-only>
                    <div class="category-actions">
                        <button
                            type="button"
                            data-action="edit"
                            data-id="${escapeHTML(categoryId)}"
                            title="Edit kategori"
                            aria-label="Edit kategori ${escapeHTML(categoryName)}"
                        >
                            <i class="bi bi-pencil"></i>
                        </button>

                        <button
                            type="button"
                            class="delete"
                            data-action="delete"
                            data-id="${escapeHTML(categoryId)}"
                            title="Hapus kategori"
                            aria-label="Hapus kategori ${escapeHTML(categoryName)}"
                        >
                            <i class="bi bi-trash"></i>
                        </button>
                    </div>
                </td>
            `
            : "";

        return `
            <tr>
                <td>
                    <div class="category-name">
                        <div class="category-name-icon">
                            <i class="bi bi-tag"></i>
                        </div>

                        <strong>
                            ${escapeHTML(categoryName)}
                        </strong>
                    </div>
                </td>

                <td>
                    <span class="category-product-count">
                        ${productCount.toLocaleString("id-ID")}
                    </span>
                </td>

                <td>
                    <div
                        class="category-description"
                        title="${escapeHTML(description || "-")}"
                    >
                        ${escapeHTML(
                            description || "Tidak ada deskripsi"
                        )}
                    </div>
                </td>

                ${actionCell}
            </tr>
        `;
    }).join("");

    const countElement = getElement("categoryCount");

    if (countElement) {
        countElement.textContent =
            `Menampilkan ${filteredCategories.length} dari ${state.categories.length} kategori`;
    }
}

// ==========================================
// UPDATE STATISTICS
// ==========================================

function updateStatistics() {
    const totalProducts = state.categories.reduce(
        (total, category) => total + getProductCount(category),
        0
    );

    const totalCategoriesElement = getElement("totalCategories");
    const totalProductsElement = getElement("totalCategoryProducts");

    if (totalCategoriesElement) {
        totalCategoriesElement.textContent =
            state.categories.length.toLocaleString("id-ID");
    }

    if (totalProductsElement) {
        totalProductsElement.textContent =
            totalProducts.toLocaleString("id-ID");
    }
}

// ==========================================
// CATEGORY MODAL
// ==========================================

function openCategoryModal(category = null) {
    if (!isAdmin()) {
        window.alert("Hanya Admin yang dapat mengelola kategori.");
        return;
    }

    if (!categoryForm || !categoryModal) return;

    categoryForm.reset();
    clearCategoryMessage();

    const categoryIdElement = getElement("categoryId");
    const categoryNameElement = getElement("categoryName");
    const categoryDescriptionElement = getElement("categoryDescription");
    const modalTitle = getElement("categoryModalTitle");

    if (categoryIdElement) {
        categoryIdElement.value = getCategoryId(category) ?? "";
    }

    if (categoryNameElement) {
        categoryNameElement.value = category
            ? getCategoryName(category)
            : "";
    }

    if (categoryDescriptionElement) {
        categoryDescriptionElement.value =
            getCategoryDescription(category);
    }

    if (modalTitle) {
        modalTitle.textContent =
            category ? "Edit Kategori" : "Tambah Kategori";
    }

    categoryModal.classList.add("show");
    categoryNameElement?.focus();
}

function closeCategoryModal() {
    if (state.isSaving || !categoryModal || !isAdmin()) return;

    categoryModal.classList.remove("show");
}

// ==========================================
// SAVE CATEGORY
// ==========================================

async function saveCategory(event) {
    event.preventDefault();

    if (state.isSaving) return;

    if (!isAdmin()) {
        showCategoryMessage(
            "Hanya Admin yang dapat mengelola kategori."
        );
        return;
    }

    const categoryId =
        getElement("categoryId")?.value.trim() || "";

    const payload = {
        name: getElement("categoryName")?.value.trim() || "",
        description:
            getElement("categoryDescription")?.value.trim() || ""
    };

    if (!payload.name) {
        showCategoryMessage("Nama kategori wajib diisi.");
        return;
    }

    if (payload.name.length > 100) {
        showCategoryMessage(
            "Nama kategori maksimal 100 karakter."
        );
        return;
    }

    if (payload.description.length > 5000) {
        showCategoryMessage(
            "Deskripsi maksimal 5.000 karakter."
        );
        return;
    }

    const saveButton = getElement("saveCategoryButton");
    const originalContent = saveButton?.innerHTML || "";

    state.isSaving = true;

    if (saveButton) {
        saveButton.disabled = true;
        saveButton.textContent = "Menyimpan...";
    }

    try {
        const endpoint = categoryId
            ? `/categories/${encodeURIComponent(categoryId)}`
            : "/categories";

        await apiRequest(endpoint, {
            method: categoryId ? "PUT" : "POST",
            body: JSON.stringify(payload)
        });

        categoryModal?.classList.remove("show");
        categoryForm?.reset();
        clearCategoryMessage();

        await loadCategories();

        window.alert(
            categoryId
                ? "Kategori berhasil diperbarui."
                : "Kategori berhasil ditambahkan."
        );

    } catch (error) {
        console.error("Gagal menyimpan kategori:", error);
        showCategoryMessage(error.message);

    } finally {
        state.isSaving = false;

        if (saveButton) {
            saveButton.disabled = false;
            saveButton.innerHTML = originalContent;
        }
    }
}

// ==========================================
// EDIT AND DELETE CATEGORY
// ==========================================

async function handleCategoryAction(event) {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    if (!isAdmin()) {
        window.alert(
            "Hanya Admin yang dapat mengelola kategori."
        );
        return;
    }

    const categoryId = button.dataset.id;
    const action = button.dataset.action;

    if (!categoryId) return;

    const category = state.categories.find(
        item => String(getCategoryId(item)) === String(categoryId)
    );

    if (!category) return;

    if (action === "edit") {
        openCategoryModal(category);
        return;
    }

    if (action !== "delete" || state.isDeleting) return;

    const confirmed = window.confirm(
        `Yakin ingin menghapus kategori "${getCategoryName(category)}"?`
    );

    if (!confirmed) return;

    state.isDeleting = true;
    button.disabled = true;

    try {
        await apiRequest(
            `/categories/${encodeURIComponent(categoryId)}`,
            {
                method: "DELETE"
            }
        );

        await loadCategories();

        window.alert("Kategori berhasil dihapus.");

    } catch (error) {
        console.error("Gagal menghapus kategori:", error);
        window.alert(error.message);

        button.disabled = false;

    } finally {
        state.isDeleting = false;
    }
}

// ==========================================
// SEARCH
// ==========================================

function handleSearch() {
    renderCategories();
}

// ==========================================
// SIDEBAR MOBILE
// ==========================================

function closeSidebar() {
    sidebar?.classList.remove("active");
    sidebarOverlay?.classList.remove("show");

    getElement("menuToggle")?.setAttribute(
        "aria-expanded",
        "false"
    );
}

function toggleSidebar() {
    const isOpen = sidebar?.classList.contains("active");

    sidebar?.classList.toggle("active", !isOpen);
    sidebarOverlay?.classList.toggle("show", !isOpen);

    getElement("menuToggle")?.setAttribute(
        "aria-expanded",
        String(!isOpen)
    );
}

// ==========================================
// LOGOUT
// ==========================================

async function handleLogout() {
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
            window.alert(error.message);

            if (button) {
                button.disabled = false;
            }
        }
    }
}

// ==========================================
// DATE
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
    categoryForm?.addEventListener(
        "submit",
        saveCategory
    );

    tableBody?.addEventListener(
        "click",
        handleCategoryAction
    );

    addCategoryButton?.addEventListener("click", () => {
        openCategoryModal();
    });

    getElement("closeCategoryModal")?.addEventListener(
        "click",
        closeCategoryModal
    );

    getElement("cancelCategoryButton")?.addEventListener(
        "click",
        closeCategoryModal
    );

    categoryModal?.addEventListener("click", event => {
        if (event.target === categoryModal) {
            closeCategoryModal();
        }
    });

    document.addEventListener("keydown", event => {
        if (
            event.key === "Escape" &&
            categoryModal?.classList.contains("show")
        ) {
            closeCategoryModal();
        }
    });

    searchInput?.addEventListener(
        "input",
        handleSearch
    );

    getElement("menuToggle")?.addEventListener(
        "click",
        toggleSidebar
    );

    sidebarOverlay?.addEventListener(
        "click",
        closeSidebar
    );

    sidebar?.querySelectorAll(".nav-link").forEach(link => {
        link.addEventListener("click", closeSidebar);
    });

    getElement("logoutButton")?.addEventListener(
        "click",
        handleLogout
    );

    window.addEventListener("resize", () => {
        if (window.innerWidth > 768) {
            closeSidebar();
        }
    });
}

// ==========================================
// INITIALIZATION
// ==========================================

async function initializeCategoriesPage() {
    // Default deny: fitur Admin disembunyikan sebelum profil diverifikasi.
    state.currentUser = null;
    applyRoleVisibility();

    showCurrentDate();
    setupEvents();

    try {
        await loadUserProfile();
        await loadCategories();

    } catch (error) {
        console.error(
            "Gagal menginisialisasi halaman kategori:",
            error
        );

        if (error.message !== "Sesi login telah berakhir.") {
            if (tableBody) {
                tableBody.innerHTML = `
                    <tr>
                        <td colspan="4" class="category-empty">
                            ${escapeHTML(error.message)}
                        </td>
                    </tr>
                `;
            }

            const countElement = getElement("categoryCount");

            if (countElement) {
                countElement.textContent = "Halaman gagal dimuat.";
            }
        }
    }
}

document.addEventListener(
    "DOMContentLoaded",
    initializeCategoriesPage
);
