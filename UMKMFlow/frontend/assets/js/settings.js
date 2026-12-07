
"use strict";

const API_URL = "/api";

const form = document.getElementById("settingsForm");
const saveButton = document.getElementById("saveSettingsButton");
const resetButton = document.getElementById("resetSettingsButton");

let originalSettings = {};
let currentUser = null;
let isSaving = false;

// =========================================
// VALIDASI ELEMEN
// =========================================

function validateElements() {
    const requiredElements = [
        "settingsForm",
        "saveSettingsButton",
        "resetSettingsButton",
        "storeName",
        "storeAddress",
        "storeDescription",
        "storeCurrency",
        "taxPercentage",
        "lowStockNotification",
        "userName",
        "userRole",
        "userAvatar",
        "logoutButton",
        "menuToggle",
        "sidebar",
        "sidebarOverlay",
        "currentDate"
    ];

    const missing = requiredElements.filter(
        id => !document.getElementById(id)
    );

    if (missing.length > 0) {
        throw new Error(
            `Elemen HTML tidak ditemukan: ${missing.join(", ")}`
        );
    }
}

// =========================================
// HELPER
// =========================================

function getElement(id) {
    return document.getElementById(id);
}

function showMessage(message) {
    window.alert(message);
}

function getUserName(user) {
    return user?.name || user?.full_name || "Pengguna";
}

function getSettingsData(result) {
    return (
        result?.data?.settings ||
        result?.settings ||
        result?.data ||
        result
    );
}

function normalizeRole(role) {
    return String(role || "").trim().toLowerCase();
}

function parseBoolean(value) {
    return (
        value === true ||
        value === 1 ||
        value === "1" ||
        value === "true"
    );
}

function isAdmin() {
    return normalizeRole(currentUser?.role) === "admin";
}

// =========================================
// API REQUEST
// =========================================

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "same-origin",
        ...options,
        headers: {
            Accept: "application/json",
            ...(options.body
                ? { "Content-Type": "application/json" }
                : {}),
            ...(options.headers || {})
        }
    });

    const result = await response.json().catch(() => ({}));

    if (response.status === 401) {
        window.location.replace("/login.html");
        throw new Error("Sesi login telah berakhir.");
    }

    if (response.status === 403) {
        throw new Error(
            result.message ||
            "Kamu tidak memiliki akses ke fitur ini."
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
// PROFIL PENGGUNA
// =========================================

async function loadUserProfile() {
    try {
        const result = await apiRequest("/auth/me");

        currentUser =
            result?.data?.user ||
            result?.user ||
            result?.data ||
            result;

        const userId = currentUser?.id ?? currentUser?.user_id;

        if (userId == null || !currentUser?.role) {
            throw new Error("Data pengguna tidak ditemukan.");
        }

        const role = normalizeRole(currentUser.role);
        const name = getUserName(currentUser);

        if (!["admin", "kasir"].includes(role)) {
            throw new Error("Role pengguna tidak dikenali.");
        }

        getElement("userName").textContent = name;

        getElement("userRole").textContent =
            role === "admin" ? "Admin" : "Kasir";

        getElement("userAvatar").textContent =
            name.charAt(0).toUpperCase();

        if (role !== "admin") {
            showMessage(
                "Halaman pengaturan hanya dapat diakses oleh Admin."
            );

            window.location.replace("/");
            return false;
        }

        return true;

    } catch (error) {
        console.error(
            "Gagal memuat profil pengguna:",
            error
        );

        if (error.message !== "Sesi login telah berakhir.") {
            window.location.replace("/login.html");
        }

        return false;
    }
}

// =========================================
// HAK AKSES
// =========================================

function setPermissionMode() {
    const admin = isAdmin();

    const editableFields = [
        "storeAddress",
        "storeDescription",
        "storeCurrency",
        "taxPercentage",
        "lowStockNotification"
    ];

    editableFields.forEach(id => {
        const element = getElement(id);

        if (element) {
            element.disabled = !admin;
        }
    });

    saveButton.hidden = !admin;
    resetButton.hidden = !admin;

    document.querySelectorAll("[data-admin-only]").forEach(element => {
        element.hidden = !admin;
    });
}

// =========================================
// MENERAPKAN PENGATURAN
// =========================================

function applySettings(settings) {
    if (!settings || typeof settings !== "object") {
        throw new Error("Data pengaturan toko tidak valid.");
    }

    getElement("storeName").value =
        settings.store_name ||
        settings.name ||
        "UMKMFlow Store";

    getElement("storeAddress").value =
        settings.store_address ??
        settings.address ??
        "";

    getElement("storeDescription").value =
        settings.description ??
        settings.store_description ??
        "";

    const currency = String(
        settings.currency || "IDR"
    ).toUpperCase();

    getElement("storeCurrency").value =
        ["IDR", "USD"].includes(currency)
            ? currency
            : "IDR";

    const tax = Number(settings.tax_percentage ?? 0);

    getElement("taxPercentage").value =
        Number.isFinite(tax) ? tax : 0;

    getElement("lowStockNotification").checked =
        parseBoolean(settings.low_stock_notification);
}

// =========================================
// MENYIMPAN KONDISI AWAL
// =========================================

function saveOriginalSettings() {
    originalSettings = {
        storeAddress: getElement("storeAddress").value,
        storeDescription: getElement("storeDescription").value,
        currency: getElement("storeCurrency").value,
        taxPercentage: getElement("taxPercentage").value,
        lowStockNotification:
            getElement("lowStockNotification").checked
    };
}

// =========================================
// MEMUAT PENGATURAN
// =========================================

async function loadSettings() {
    try {
        const result = await apiRequest("/settings");
        const settings = getSettingsData(result);

        applySettings(settings);
        saveOriginalSettings();

        return true;

    } catch (error) {
        console.error(
            "Gagal memuat pengaturan:",
            error
        );

        if (error.message !== "Sesi login telah berakhir.") {
            showMessage(
                `Gagal memuat pengaturan: ${error.message}`
            );
        }

        return false;
    }
}

// =========================================
// RESET PENGATURAN
// =========================================

function resetSettings() {
    if (!isAdmin()) return;

    if (!Object.keys(originalSettings).length) {
        showMessage(
            "Belum ada data pengaturan yang dapat dipulihkan."
        );
        return;
    }

    getElement("storeAddress").value =
        originalSettings.storeAddress;

    getElement("storeDescription").value =
        originalSettings.storeDescription;

    getElement("storeCurrency").value =
        originalSettings.currency;

    getElement("taxPercentage").value =
        originalSettings.taxPercentage;

    getElement("lowStockNotification").checked =
        originalSettings.lowStockNotification;
}

// =========================================
// VALIDASI PENGATURAN
// =========================================

function getSettingsPayload() {
    const address =
        getElement("storeAddress").value.trim();

    const description =
        getElement("storeDescription").value.trim();

    const currency =
        getElement("storeCurrency").value;

    const rawTax =
        getElement("taxPercentage").value.trim();

    if (address.length > 1000) {
        throw new Error(
            "Alamat toko maksimal 1000 karakter."
        );
    }

    if (description.length > 5000) {
        throw new Error(
            "Deskripsi toko maksimal 5000 karakter."
        );
    }

    if (!["IDR", "USD"].includes(currency)) {
        throw new Error(
            "Mata uang yang dipilih tidak valid."
        );
    }

    if (rawTax === "") {
        throw new Error(
            "Persentase pajak wajib diisi."
        );
    }

    const taxPercentage = Number(rawTax);

    if (
        !Number.isFinite(taxPercentage) ||
        taxPercentage < 0 ||
        taxPercentage > 100 ||
        !/^\d{1,3}(\.\d{1,2})?$/.test(rawTax)
    ) {
        throw new Error(
            "Persentase pajak harus 0 sampai 100 dengan maksimal 2 angka desimal."
        );
    }

    return {
        store_address: address,
        description,
        currency,
        tax_percentage: taxPercentage,
        low_stock_notification:
            getElement("lowStockNotification").checked ? 1 : 0
    };
}

// =========================================
// SIMPAN PENGATURAN
// =========================================

async function saveSettings(event) {
    event.preventDefault();

    if (isSaving) return;

    if (!isAdmin()) {
        showMessage(
            "Hanya Admin yang dapat mengubah pengaturan."
        );
        return;
    }

    let payload;

    try {
        payload = getSettingsPayload();

    } catch (error) {
        showMessage(error.message);
        return;
    }

    const originalButtonContent = saveButton.innerHTML;

    isSaving = true;

    saveButton.disabled = true;
    resetButton.disabled = true;

    saveButton.innerHTML =
        '<i class="bi bi-arrow-repeat"></i> Menyimpan...';

    try {
        const result = await apiRequest("/settings", {
            method: "PUT",
            body: JSON.stringify(payload)
        });

        const savedSettings = getSettingsData(result);

        if (
            savedSettings &&
            typeof savedSettings === "object" &&
            (
                savedSettings.store_address !== undefined ||
                savedSettings.address !== undefined ||
                savedSettings.currency !== undefined ||
                savedSettings.tax_percentage !== undefined ||
                savedSettings.description !== undefined ||
                savedSettings.store_description !== undefined
            )
        ) {
            applySettings(savedSettings);
        }

        saveOriginalSettings();

        showMessage(
            "Pengaturan toko berhasil disimpan."
        );

    } catch (error) {
        console.error(
            "Gagal menyimpan pengaturan:",
            error
        );

        showMessage(
            `Gagal menyimpan pengaturan: ${error.message}`
        );

    } finally {
        isSaving = false;

        saveButton.disabled = false;
        resetButton.disabled = false;

        saveButton.innerHTML = originalButtonContent;
    }
}

// =========================================
// LOGOUT
// =========================================

async function logoutUser() {
    if (!window.confirm("Apakah kamu yakin ingin keluar?")) {
        return;
    }

    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        window.location.replace("/login.html");

    } catch (error) {
        showMessage(error.message);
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

    menuToggle.addEventListener("click", () => {
        const isOpen = sidebar.classList.toggle("open");

        overlay.classList.toggle("show", isOpen);

        menuToggle.setAttribute(
            "aria-expanded",
            String(isOpen)
        );
    });

    overlay.addEventListener("click", closeSidebar);

    document.querySelectorAll(".sidebar-nav .nav-link").forEach(link => {
        link.addEventListener("click", closeSidebar);
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeSidebar();
        }
    });
}

// =========================================
// TANGGAL
// =========================================

function showCurrentDate() {
    getElement("currentDate").textContent =
        new Intl.DateTimeFormat("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }).format(new Date());
}

// =========================================
// EVENT LISTENERS
// =========================================

function setupEvents() {
    form.addEventListener("submit", saveSettings);

    resetButton.addEventListener("click", event => {
        event.preventDefault();
        resetSettings();
    });

    getElement("logoutButton").addEventListener(
        "click",
        logoutUser
    );

    setupSidebar();
}

// =========================================
// INISIALISASI
// =========================================

async function initializeSettings() {
    try {
        validateElements();

        showCurrentDate();
        setupEvents();

        const loggedIn = await loadUserProfile();

        if (!loggedIn) return;

        setPermissionMode();

        await loadSettings();

    } catch (error) {
        console.error(
            "Inisialisasi pengaturan gagal:",
            error
        );

        showMessage(
            `Halaman pengaturan gagal dimuat: ${error.message}`
        );
    }
}

document.addEventListener(
    "DOMContentLoaded",
    initializeSettings
);
