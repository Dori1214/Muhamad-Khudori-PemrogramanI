
"use strict";

const API_URL = "/api";

const state = {
    customers: [],
    filteredCustomers: [],
    currentUser: null,
    role: null,
    editingId: null,
    processing: false,
    loading: false
};

const el = {
    tableBody: document.getElementById("customerTableBody"),
    search: document.getElementById("customerSearch"),
    totalCustomers: document.getElementById("totalCustomers"),
    registeredCustomers: document.getElementById("registeredCustomers"),
    customerCount: document.getElementById("customerCount"),
    modal: document.getElementById("customerModal"),
    form: document.getElementById("customerForm"),
    modalTitle: document.getElementById("modalTitle"),
    customerId: document.getElementById("customerId"),
    name: document.getElementById("customerName"),
    phone: document.getElementById("customerPhone"),
    email: document.getElementById("customerEmail"),
    address: document.getElementById("customerAddress"),
    saveButton: document.getElementById("saveCustomerButton"),
    addButton: document.getElementById("addCustomerButton"),
    refreshButton: document.getElementById("refreshButton"),
    currentDate: document.getElementById("currentDate"),
    userName: document.getElementById("userName"),
    userRole: document.getElementById("userRole"),
    userAvatar: document.getElementById("userAvatar"),
    sidebar: document.getElementById("sidebar"),
    sidebarOverlay: document.getElementById("sidebarOverlay"),
    menuToggle: document.getElementById("menuToggle"),
    logoutButton: document.getElementById("logoutButton")
};

// =========================================
// ROLE DAN AKSES
// =========================================

function isAdmin() {
    return state.role === "admin";
}

function applyRoleVisibility() {
    document.querySelectorAll("[data-admin-only]").forEach(item => {
        item.hidden = !isAdmin();
    });
}

function setUnauthorizedPage(message) {
    if (el.tableBody) {
        el.tableBody.innerHTML = `
            <tr>
                <td colspan="6" class="table-message">
                    ${escapeHTML(message)}
                </td>
            </tr>
        `;
    }

    if (el.customerCount) {
        el.customerCount.textContent = message;
    }

    if (el.addButton) {
        el.addButton.disabled = true;
    }

    if (el.refreshButton) {
        el.refreshButton.disabled = true;
    }
}

// Sembunyikan menu Admin sebelum profil diverifikasi.
document.querySelectorAll("[data-admin-only]").forEach(item => {
    item.hidden = true;
});

// =========================================
// HELPER
// =========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function getCustomerId(customer) {
    const id = customer?.id ?? customer?.customer_id;
    return id == null ? "" : String(id);
}

function getCustomerName(customer) {
    return customer?.name ?? customer?.customer_name ?? "Tanpa nama";
}

function getCustomerPhone(customer) {
    return customer?.phone ?? customer?.phone_number ?? "";
}

function getCustomerEmail(customer) {
    return customer?.email ?? "";
}

function getCustomerAddress(customer) {
    return customer?.address ?? "";
}

function getCustomerArray(result) {
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.data)) return result.data;
    if (Array.isArray(result?.customers)) return result.customers;
    if (Array.isArray(result?.data?.customers)) return result.data.customers;
    return null;
}

function formatDate(value) {
    if (!value) return "-";

    let date;

    // Hindari pergeseran tanggal untuk format YYYY-MM-DD.
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [year, month, day] = value.split("-").map(Number);
        date = new Date(year, month - 1, day);
    } else {
        date = new Date(value);
    }

    if (Number.isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(date);
}

function showMessage(message) {
    window.alert(String(message));
}

function setTableMessage(message) {
    if (!el.tableBody) return;

    el.tableBody.innerHTML = `
        <tr>
            <td colspan="6" class="table-message">
                ${escapeHTML(message)}
            </td>
        </tr>
    `;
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
        typeof options.body === "string" &&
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

        const error = new Error("Sesi login telah berakhir.");
        error.status = 401;
        throw error;
    }

    if (response.status === 403) {
        const error = new Error(
            result.message || "Kamu tidak memiliki izin untuk melakukan tindakan ini."
        );
        error.status = 403;
        throw error;
    }

    if (!response.ok || result?.success === false) {
        const error = new Error(
            result?.message || `Permintaan gagal (${response.status}).`
        );
        error.status = response.status;
        throw error;
    }

    return result;
}

// =========================================
// PROFIL PENGGUNA
// =========================================

async function loadUserProfile() {
    const result = await apiRequest("/auth/me");

    const user =
        result?.data?.user ||
        result?.user ||
        result?.data ||
        null;

    const role = String(user?.role ?? "")
        .trim()
        .toLowerCase();

    const userId = user?.id ?? user?.user_id;

    if (
        !user ||
        userId == null ||
        !["admin", "kasir"].includes(role)
    ) {
        throw new Error("Profil pengguna atau role tidak valid.");
    }

    state.currentUser = user;
    state.role = role;

    const name = String(
        user.name ||
        user.full_name ||
        user.username ||
        "Pengguna"
    );

    if (el.userName) {
        el.userName.textContent = name;
    }

    if (el.userRole) {
        el.userRole.textContent = isAdmin() ? "Admin" : "Kasir";
    }

    if (el.userAvatar) {
        el.userAvatar.textContent = name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part.charAt(0).toUpperCase())
            .join("") || "U";
    }

    applyRoleVisibility();

    return true;
}

// =========================================
// MEMUAT DATA PELANGGAN
// =========================================

async function loadCustomers() {
    if (state.loading || !state.role) return false;

    state.loading = true;

    if (el.tableBody) {
        setTableMessage("Memuat data pelanggan...");
    }

    if (el.refreshButton) {
        el.refreshButton.disabled = true;
    }

    try {
        const result = await apiRequest("/customers");
        const customers = getCustomerArray(result);

        if (!customers) {
            throw new Error("Format data pelanggan tidak valid.");
        }

        state.customers = customers;

        updateStatistics();
        applySearch();

        return true;

    } catch (error) {
        console.error("Load Customers Error:", error);

        setTableMessage(error.message);

        if (el.customerCount) {
            el.customerCount.textContent = "Data pelanggan gagal dimuat.";
        }

        return false;

    } finally {
        state.loading = false;

        if (el.refreshButton) {
            el.refreshButton.disabled = false;
        }
    }
}

// =========================================
// STATISTIK
// =========================================

function updateStatistics() {
    const total = state.customers.length;

    const registered = state.customers.filter(customer => {
        return Boolean(
            String(getCustomerPhone(customer)).trim() ||
            String(getCustomerEmail(customer)).trim()
        );
    }).length;

    if (el.totalCustomers) {
        el.totalCustomers.textContent = total.toLocaleString("id-ID");
    }

    if (el.registeredCustomers) {
        el.registeredCustomers.textContent = registered.toLocaleString("id-ID");
    }
}

// =========================================
// PENCARIAN
// =========================================

function applySearch() {
    const keyword = String(el.search?.value ?? "")
        .trim()
        .toLowerCase();

    state.filteredCustomers = state.customers.filter(customer => {
        const searchable = [
            getCustomerName(customer),
            getCustomerPhone(customer),
            getCustomerEmail(customer),
            getCustomerAddress(customer)
        ].join(" ").toLowerCase();

        return searchable.includes(keyword);
    });

    renderCustomers();
}

// =========================================
// TABEL PELANGGAN
// =========================================

function renderCustomers() {
    if (!el.tableBody) return;

    if (!state.filteredCustomers.length) {
        setTableMessage(
            state.customers.length
                ? "Pelanggan tidak ditemukan."
                : "Belum ada data pelanggan."
        );

        if (el.customerCount) {
            el.customerCount.textContent = "Menampilkan 0 pelanggan";
        }

        return;
    }

    el.tableBody.innerHTML = state.filteredCustomers.map(customer => {
        const id = getCustomerId(customer);
        const name = String(getCustomerName(customer));
        const initial = name.trim().charAt(0).toUpperCase() || "P";

        const editButton = id
            ? `
                <button
                    type="button"
                    class="customer-action-button edit"
                    data-edit-id="${escapeHTML(id)}"
                    title="Edit pelanggan"
                    aria-label="Edit ${escapeHTML(name)}">
                    <i class="bi bi-pencil"></i>
                </button>
            `
            : "";

        const deleteButton = isAdmin() && id
            ? `
                <button
                    type="button"
                    class="customer-action-button delete"
                    data-delete-id="${escapeHTML(id)}"
                    title="Hapus pelanggan"
                    aria-label="Hapus ${escapeHTML(name)}">
                    <i class="bi bi-trash"></i>
                </button>
            `
            : "";

        return `
            <tr>
                <td>
                    <div class="customer-name-cell">
                        <div class="customer-avatar">${escapeHTML(initial)}</div>
                        <span class="customer-name-text">${escapeHTML(name)}</span>
                    </div>
                </td>

                <td>${escapeHTML(getCustomerPhone(customer) || "-")}</td>
                <td>${escapeHTML(getCustomerEmail(customer) || "-")}</td>
                <td>${escapeHTML(getCustomerAddress(customer) || "-")}</td>

                <td>
                    ${escapeHTML(formatDate(
                        customer.created_at ?? customer.createdAt
                    ))}
                </td>

                <td>
                    <div class="customer-action-group">
                        ${editButton}
                        ${deleteButton}
                    </div>
                </td>
            </tr>
        `;
    }).join("");

    if (el.customerCount) {
        el.customerCount.textContent =
            `Menampilkan ${state.filteredCustomers.length} dari ${state.customers.length} pelanggan`;
    }
}

// =========================================
// MODAL
// =========================================

function openModal() {
    if (!el.modal) return;

    el.modal.classList.add("show");
    el.modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
}

function openAddModal() {
    if (state.processing || !state.role) return;

    state.editingId = null;

    el.form?.reset();

    if (el.customerId) el.customerId.value = "";
    if (el.modalTitle) el.modalTitle.textContent = "Tambah Pelanggan";

    if (el.saveButton) {
        el.saveButton.innerHTML = '<i class="bi bi-check-lg"></i> Simpan Pelanggan';
    }

    openModal();
    el.name?.focus();
}

function openEditModal(id) {
    if (state.processing || !state.role) return;

    const customer = state.customers.find(
        item => getCustomerId(item) === String(id)
    );

    if (!customer) {
        showMessage("Data pelanggan tidak ditemukan.");
        return;
    }

    state.editingId = getCustomerId(customer);

    if (el.customerId) el.customerId.value = state.editingId;
    if (el.name) el.name.value = getCustomerName(customer);
    if (el.phone) el.phone.value = getCustomerPhone(customer);
    if (el.email) el.email.value = getCustomerEmail(customer);
    if (el.address) el.address.value = getCustomerAddress(customer);

    if (el.modalTitle) el.modalTitle.textContent = "Edit Pelanggan";

    if (el.saveButton) {
        el.saveButton.innerHTML = '<i class="bi bi-check-lg"></i> Simpan Perubahan';
    }

    openModal();
    el.name?.focus();
}

function closeModal() {
    if (state.processing || !el.modal) return;

    el.modal.classList.remove("show");
    el.modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";

    state.editingId = null;
    el.form?.reset();
}

// =========================================
// VALIDASI FORM
// =========================================

function validateCustomerForm() {
    const name = String(el.name?.value ?? "").trim();
    const phone = String(el.phone?.value ?? "").trim();
    const email = String(el.email?.value ?? "").trim().toLowerCase();
    const address = String(el.address?.value ?? "").trim();

    if (!name) {
        showMessage("Nama pelanggan wajib diisi.");
        el.name?.focus();
        return null;
    }

    if (name.length > 150) {
        showMessage("Nama pelanggan maksimal 150 karakter.");
        el.name?.focus();
        return null;
    }

    if (phone.length > 30) {
        showMessage("Nomor telepon maksimal 30 karakter.");
        el.phone?.focus();
        return null;
    }

    if (phone && !/^[0-9+\-()\s]+$/.test(phone)) {
        showMessage("Format nomor telepon tidak valid.");
        el.phone?.focus();
        return null;
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showMessage("Format email tidak valid.");
        el.email?.focus();
        return null;
    }

    if (email.length > 150) {
        showMessage("Email maksimal 150 karakter.");
        el.email?.focus();
        return null;
    }

    if (address.length > 500) {
        showMessage("Alamat maksimal 500 karakter.");
        el.address?.focus();
        return null;
    }

    return { name, phone, email, address };
}

// =========================================
// SIMPAN PELANGGAN
// =========================================

async function saveCustomer(event) {
    event.preventDefault();

    if (state.processing || !state.role) return;

    const payload = validateCustomerForm();
    if (!payload) return;

    const editingId = state.editingId;
    const isEditing = editingId !== null;

    const endpoint = isEditing
        ? `/customers/${encodeURIComponent(editingId)}`
        : "/customers";

    const originalButtonContent = el.saveButton?.innerHTML || "";

    state.processing = true;

    if (el.saveButton) {
        el.saveButton.disabled = true;
        el.saveButton.textContent = "Menyimpan...";
    }

    try {
        await apiRequest(endpoint, {
            method: isEditing ? "PUT" : "POST",
            body: JSON.stringify(payload)
        });

        el.modal?.classList.remove("show");
        el.modal?.setAttribute("aria-hidden", "true");
        document.body.style.overflow = "";

        state.editingId = null;
        el.form?.reset();

        showMessage(
            isEditing
                ? "Data pelanggan berhasil diperbarui."
                : "Pelanggan berhasil ditambahkan."
        );

        await loadCustomers();

    } catch (error) {
        console.error("Save Customer Error:", error);
        showMessage(`Gagal menyimpan pelanggan: ${error.message}`);

    } finally {
        state.processing = false;

        if (el.saveButton) {
            el.saveButton.disabled = false;
            el.saveButton.innerHTML = originalButtonContent ||
                '<i class="bi bi-check-lg"></i> Simpan Pelanggan';
        }
    }
}

// =========================================
// HAPUS PELANGGAN - ADMIN SAJA
// =========================================

async function deleteCustomer(id) {
    if (!isAdmin() || state.processing) return;

    const customer = state.customers.find(
        item => getCustomerId(item) === String(id)
    );

    if (!customer) return;

    const confirmed = window.confirm(
        `Hapus pelanggan "${getCustomerName(customer)}"?\n\n` +
        "Pelanggan yang memiliki riwayat transaksi mungkin tidak dapat dihapus."
    );

    if (!confirmed) return;

    state.processing = true;

    try {
        await apiRequest(`/customers/${encodeURIComponent(id)}`, {
            method: "DELETE"
        });

        showMessage("Pelanggan berhasil dihapus.");
        await loadCustomers();

    } catch (error) {
        console.error("Delete Customer Error:", error);

        if (error.status === 409) {
            showMessage(
                "Pelanggan tidak dapat dihapus karena masih memiliki riwayat transaksi."
            );
        } else {
            showMessage(`Gagal menghapus pelanggan: ${error.message}`);
        }

    } finally {
        state.processing = false;
    }
}

// =========================================
// LOGOUT
// =========================================

async function logout() {
    if (!window.confirm("Apakah kamu yakin ingin keluar?")) return;

    if (el.logoutButton) {
        el.logoutButton.disabled = true;
    }

    try {
        await apiRequest("/auth/logout", { method: "POST" });
        window.location.replace("/login.html");

    } catch (error) {
        if (error.status !== 401) {
            showMessage(error.message);

            if (el.logoutButton) {
                el.logoutButton.disabled = false;
            }
        }
    }
}

// =========================================
// SIDEBAR
// =========================================

function setupSidebar() {
    if (!el.sidebar || !el.sidebarOverlay || !el.menuToggle) return;

    function closeSidebar() {
        el.sidebar.classList.remove("open");
        el.sidebar.classList.remove("active");
        el.sidebarOverlay.classList.remove("show");
        el.menuToggle.setAttribute("aria-expanded", "false");
    }

    el.menuToggle.addEventListener("click", () => {
        const isOpen =
            el.sidebar.classList.contains("open") ||
            el.sidebar.classList.contains("active");

        el.sidebar.classList.toggle("open", !isOpen);
        el.sidebar.classList.toggle("active", !isOpen);
        el.sidebarOverlay.classList.toggle("show", !isOpen);
        el.menuToggle.setAttribute("aria-expanded", String(!isOpen));
    });

    el.sidebarOverlay.addEventListener("click", closeSidebar);

    el.sidebar.querySelectorAll(".nav-link, .sidebar-help").forEach(link => {
        link.addEventListener("click", closeSidebar);
    });

    window.addEventListener("resize", () => {
        if (window.innerWidth > 768) {
            closeSidebar();
        }
    });
}

// =========================================
// TANGGAL
// =========================================

function showCurrentDate() {
    if (!el.currentDate) return;

    el.currentDate.textContent = new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());
}

// =========================================
// EVENTS
// =========================================

function setupEvents() {
    el.addButton?.addEventListener("click", openAddModal);

    document.getElementById("closeModalButton")
        ?.addEventListener("click", closeModal);

    document.getElementById("cancelModalButton")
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

    el.form?.addEventListener("submit", saveCustomer);
    el.search?.addEventListener("input", applySearch);
    el.refreshButton?.addEventListener("click", loadCustomers);
    el.logoutButton?.addEventListener("click", logout);

    el.tableBody?.addEventListener("click", event => {
        const editButton = event.target.closest("[data-edit-id]");
        const deleteButton = event.target.closest("[data-delete-id]");

        if (editButton) {
            openEditModal(editButton.dataset.editId);
            return;
        }

        if (deleteButton && isAdmin()) {
            deleteCustomer(deleteButton.dataset.deleteId);
        }
    });

    setupSidebar();
}

// =========================================
// INITIALIZATION
// =========================================

async function initializeCustomers() {
    showCurrentDate();
    setupEvents();

    try {
        await loadUserProfile();
        await loadCustomers();

    } catch (error) {
        console.error("Initialize Customers Error:", error);

        state.currentUser = null;
        state.role = null;

        applyRoleVisibility();

        if (error.status === 401) return;

        setUnauthorizedPage(
            "Gagal memverifikasi akun. Silakan login kembali."
        );

        window.setTimeout(() => {
            window.location.replace("/login.html");
        }, 1200);
    }
}

document.addEventListener("DOMContentLoaded", initializeCustomers);
