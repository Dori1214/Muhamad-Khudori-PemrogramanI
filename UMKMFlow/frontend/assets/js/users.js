
"use strict";

/* =========================================
   CONFIGURATION & STATE
========================================= */

const API_URL = "/api";

const userState = {
    users: [],
    filteredUsers: [],
    currentUser: null,
    processingUsers: new Set()
};

const elements = {
    table: document.getElementById("usersTableBody"),
    search: document.getElementById("userSearch"),
    roleFilter: document.getElementById("userRoleFilter"),
    statusFilter: document.getElementById("userStatusFilter"),
    modal: document.getElementById("userModal"),
    form: document.getElementById("userForm"),
    passwordModal: document.getElementById("passwordModal"),
    passwordForm: document.getElementById("passwordForm"),
    saveButton: document.getElementById("saveUserButton"),
    savePasswordButton: document.getElementById("savePasswordButton"),
    refreshButton: document.getElementById("refreshUsersButton")
};

let previousFocusedElement = null;

/* =========================================
   HELPER FUNCTIONS
========================================= */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function normalizeId(value) {
    return String(value ?? "").trim();
}

function isValidId(value) {
    const id = normalizeId(value);

    if (!/^[1-9]\d*$/.test(id) || id.length > 20) {
        return false;
    }

    try {
        return BigInt(id) <= 18446744073709551615n;
    } catch {
        return false;
    }
}

function sameId(first, second) {
    return normalizeId(first) === normalizeId(second);
}

function isValidPassword(password) {
    if (typeof password !== "string") {
        return false;
    }

    if (password.length < 12) {
        return false;
    }

    return new TextEncoder().encode(password).length <= 72;
}

function normalizeRole(role) {
    return String(role ?? "").trim().toLowerCase();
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
        year: "numeric"
    }).format(date);
}

function isActive(user) {
    return (
        user?.is_active === 1 ||
        user?.is_active === true ||
        user?.is_active === "1"
    );
}

function showDate() {
    const dateElement = document.getElementById("currentDate");

    if (!dateElement) return;

    dateElement.textContent = new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());
}

function showMessage(message) {
    alert(String(message));
}

function getUserName(user) {
    return String(user?.name || "Pengguna");
}

function getElement(id) {
    return document.getElementById(id);
}

function addEvent(element, eventName, handler) {
    element?.addEventListener(eventName, handler);
}

/* =========================================
   API REQUEST
========================================= */

async function apiRequest(endpoint, options = {}) {
    const headers = {
        Accept: "application/json",
        ...(options.body
            ? { "Content-Type": "application/json" }
            : {}),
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
            "Sesi berakhir. Silakan login kembali."
        );
    }

    if (!response.ok) {
        throw new Error(
            result.message ||
            result.error ||
            `Permintaan gagal (${response.status}).`
        );
    }

    return result;
}

/* =========================================
   RESPONSE HANDLING
========================================= */

function getUserFromResponse(result) {
    const user =
        result?.data?.user ||
        result?.user ||
        result?.data ||
        null;

    if (
        !user ||
        typeof user !== "object" ||
        Array.isArray(user)
    ) {
        throw new Error(
            "Data pengguna dari server tidak valid."
        );
    }

    return user;
}

function getUsersFromResponse(result) {
    const candidates = [
        result?.data,
        result?.users,
        result?.data?.users,
        result?.data?.data,
        result?.data?.items
    ];

    const users = candidates.find(Array.isArray);

    if (!users) {
        throw new Error(
            "Format daftar pengguna dari server tidak valid."
        );
    }

    return users;
}

/* =========================================
   CURRENT USER / AUTHENTICATION
========================================= */

async function loadCurrentUser() {
    const result = await apiRequest("/auth/me");
    const user = getUserFromResponse(result);

    if (
        !isValidId(user.id) ||
        normalizeRole(user.role) !== "admin"
    ) {
        showMessage(
            "Halaman ini hanya dapat diakses Administrator."
        );

        window.location.replace("/");
        return false;
    }

    userState.currentUser = user;

    const nameElement = getElement("userName");
    const roleElement = getElement("userRole");
    const avatarElement = getElement("userAvatar");

    const name = getUserName(user);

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

/* =========================================
   LOAD USERS
========================================= */

async function loadUsers() {
    if (!elements.table) return false;

    elements.table.innerHTML = `
        <tr>
            <td colspan="6" class="users-empty">
                Memuat data pengguna...
            </td>
        </tr>
    `;

    if (elements.refreshButton) {
        elements.refreshButton.disabled = true;
    }

    try {
        const result = await apiRequest("/users");

        userState.users = getUsersFromResponse(result);

        updateStatistics();
        applyFilters();

        return true;
    } catch (error) {
        console.error("Load users error:", error);

        elements.table.innerHTML = `
            <tr>
                <td colspan="6" class="users-empty">
                    ${escapeHTML(error.message)}
                </td>
            </tr>
        `;

        const countElement = getElement("usersCount");

        if (countElement) {
            countElement.textContent = "Gagal memuat data";
        }

        return false;
    } finally {
        if (elements.refreshButton) {
            elements.refreshButton.disabled = false;
        }
    }
}

/* =========================================
   STATISTICS
========================================= */

function updateStatistics() {
    const users = userState.users;

    const statistics = {
        totalUsers: users.length,

        totalAdmins: users.filter(
            user => normalizeRole(user.role) === "admin"
        ).length,

        totalCashiers: users.filter(
            user => normalizeRole(user.role) === "kasir"
        ).length,

        activeUsers: users.filter(isActive).length
    };

    Object.entries(statistics).forEach(([id, value]) => {
        const element = getElement(id);

        if (element) {
            element.textContent = value.toLocaleString("id-ID");
        }
    });
}

/* =========================================
   FILTER USERS
========================================= */

function applyFilters() {
    if (
        !elements.search ||
        !elements.roleFilter ||
        !elements.statusFilter
    ) {
        return;
    }

    const keyword = elements.search.value.trim().toLowerCase();
    const role = elements.roleFilter.value;
    const status = elements.statusFilter.value;

    userState.filteredUsers = userState.users.filter(user => {
        const searchText = [
            user.name || "",
            user.email || ""
        ].join(" ").toLowerCase();

        const matchesKeyword = searchText.includes(keyword);

        const matchesRole =
            !role || normalizeRole(user.role) === role;

        const matchesStatus =
            status === "" ||
            String(Number(isActive(user))) === status;

        return (
            matchesKeyword &&
            matchesRole &&
            matchesStatus
        );
    });

    renderUsers();
}

/* =========================================
   RENDER USERS TABLE
========================================= */

function renderUsers() {
    if (!elements.table) return;

    const users = userState.filteredUsers;

    if (!users.length) {
        elements.table.innerHTML = `
            <tr>
                <td colspan="6" class="users-empty">
                    Tidak ada pengguna yang ditemukan.
                </td>
            </tr>
        `;

        const countElement = getElement("usersCount");

        if (countElement) {
            countElement.textContent = "Menampilkan 0 pengguna";
        }

        return;
    }

    elements.table.innerHTML = users.map(user => {
        const active = isActive(user);
        const userId = normalizeId(user.id);
        const role = normalizeRole(user.role);

        const isCurrentUser = sameId(
            user.id,
            userState.currentUser?.id
        );

        const name = getUserName(user);

        const roleLabel = role === "admin"
            ? "Administrator"
            : "Kasir";

        return `
            <tr>
                <td>
                    <div class="user-table-profile">

                        <div class="user-table-avatar">
                            ${escapeHTML(name.charAt(0).toUpperCase())}
                        </div>

                        <span class="user-table-name">
                            ${escapeHTML(name)}
                            ${isCurrentUser ? "<small>(Anda)</small>" : ""}
                        </span>

                    </div>
                </td>

                <td>${escapeHTML(user.email || "-")}</td>

                <td>
                    <span class="user-role-badge ${role === "admin" ? "admin" : "kasir"}">
                        ${roleLabel}
                    </span>
                </td>

                <td>
                    ${escapeHTML(formatDate(user.created_at))}
                </td>

                <td>
                    <span class="user-status-badge ${active ? "active" : "inactive"}">
                        ${active ? "Aktif" : "Nonaktif"}
                    </span>
                </td>

                <td>
                    <div class="user-actions">

                        <button
                            type="button"
                            class="user-action-button"
                            data-action="edit"
                            data-id="${escapeHTML(userId)}"
                            title="Edit pengguna"
                            aria-label="Edit ${escapeHTML(name)}"
                        >
                            <i class="bi bi-pencil-square"></i>
                        </button>

                        <button
                            type="button"
                            class="user-action-button"
                            data-action="password"
                            data-id="${escapeHTML(userId)}"
                            title="Ganti password"
                            aria-label="Ganti password ${escapeHTML(name)}"
                        >
                            <i class="bi bi-key"></i>
                        </button>

                        ${!isCurrentUser ? `
                            <button
                                type="button"
                                class="user-action-button danger"
                                data-action="deactivate"
                                data-id="${escapeHTML(userId)}"
                                title="Nonaktifkan akun"
                                aria-label="Nonaktifkan ${escapeHTML(name)}"
                                ${active ? "" : "disabled"}
                            >
                                <i class="bi bi-person-x"></i>
                            </button>
                        ` : ""}

                    </div>
                </td>
            </tr>
        `;
    }).join("");

    const countElement = getElement("usersCount");

    if (countElement) {
        countElement.textContent =
            `Menampilkan ${users.length} dari ${userState.users.length} pengguna`;
    }
}

/* =========================================
   MODAL MANAGEMENT
========================================= */

function updateBodyScroll() {
    const anyModalOpen =
        elements.modal?.classList.contains("show") ||
        elements.passwordModal?.classList.contains("show");

    document.body.style.overflow = anyModalOpen ? "hidden" : "";
}

function openModal(modal, focusElement = null) {
    if (!modal) return;

    previousFocusedElement = document.activeElement;

    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");

    updateBodyScroll();

    if (focusElement) {
        requestAnimationFrame(() => {
            focusElement.focus();
        });
    }
}

function closeModal(modal, form = null) {
    if (!modal?.classList.contains("show")) return;

    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");

    if (form) {
        form.reset();
    }

    updateBodyScroll();

    if (previousFocusedElement?.isConnected) {
        previousFocusedElement.focus();
    }

    previousFocusedElement = null;
}

/* =========================================
   ADD / EDIT USER
========================================= */

function openUserModal(user = null) {
    if (!elements.form || !elements.modal) return;

    elements.form.reset();

    const editing = Boolean(user);

    const idInput = getElement("userId");
    const nameInput = getElement("userFullName");
    const emailInput = getElement("userEmail");
    const roleInput = getElement("userRoleSelect");

    const passwordField = getElement("passwordField");
    const passwordInput = getElement("userPassword");

    const statusField = getElement("userStatusField");
    const statusInput = getElement("userActiveStatus");

    const titleElement = getElement("userModalTitle");
    const descriptionElement = getElement("userModalDescription");

    const requiredFields = [
        idInput,
        nameInput,
        emailInput,
        roleInput,
        passwordField,
        passwordInput,
        statusField,
        statusInput
    ];

    if (requiredFields.some(element => !element)) {
        showMessage("Elemen formulir pengguna tidak lengkap.");
        return;
    }

    idInput.value = editing ? normalizeId(user.id) : "";
    nameInput.value = user?.name || "";
    emailInput.value = user?.email || "";
    roleInput.value = normalizeRole(user?.role) || "kasir";

    if (titleElement) {
        titleElement.textContent = editing
            ? "Edit Pengguna"
            : "Tambah Pengguna";
    }

    if (descriptionElement) {
        descriptionElement.textContent = editing
            ? "Perbarui informasi akun pengguna."
            : "Masukkan informasi akun pengguna baru.";
    }

    passwordField.hidden = editing;
    passwordInput.required = !editing;
    passwordInput.value = "";

    statusField.hidden = !editing;

    statusInput.value = user
        ? (isActive(user) ? "1" : "0")
        : "1";

    const isCurrentUser = editing && sameId(
        user.id,
        userState.currentUser?.id
    );

    roleInput.disabled = Boolean(isCurrentUser);
    statusInput.disabled = Boolean(isCurrentUser);

    openModal(elements.modal, nameInput);
}

function closeUserModal() {
    closeModal(elements.modal, elements.form);

    const roleInput = getElement("userRoleSelect");
    const statusInput = getElement("userActiveStatus");
    const passwordInput = getElement("userPassword");

    if (roleInput) {
        roleInput.disabled = false;
    }

    if (statusInput) {
        statusInput.disabled = false;
    }

    if (passwordInput) {
        passwordInput.required = false;
    }
}

/* =========================================
   SAVE USER
========================================= */

async function saveUser(event) {
    event.preventDefault();

    if (!elements.form?.reportValidity()) return;

    const id = normalizeId(
        getElement("userId")?.value
    );

    const nameInput = getElement("userFullName");
    const emailInput = getElement("userEmail");

    if (!nameInput || !emailInput) {
        showMessage("Formulir pengguna tidak lengkap.");
        return;
    }

    const payload = {
        name: nameInput.value.trim(),
        email: emailInput.value.trim()
    };

    if (id && !isValidId(id)) {
        showMessage("ID pengguna tidak valid.");
        return;
    }

    if (!id) {
        payload.password =
            getElement("userPassword")?.value ?? "";

        payload.role =
            normalizeRole(getElement("userRoleSelect")?.value);

        if (!isValidPassword(payload.password)) {
            showMessage(
                "Password minimal 12 karakter dan maksimal 72 byte UTF-8."
            );
            return;
        }

        if (!["admin", "kasir"].includes(payload.role)) {
            showMessage("Role pengguna tidak valid.");
            return;
        }
    } else {
        const targetUser = userState.users.find(
            user => sameId(user.id, id)
        );

        if (!targetUser) {
            showMessage("Data pengguna tidak ditemukan.");
            return;
        }

        const isCurrentUser = sameId(
            id,
            userState.currentUser?.id
        );

        if (!isCurrentUser) {
            payload.role =
                normalizeRole(getElement("userRoleSelect")?.value);

            payload.isActive =
                getElement("userActiveStatus")?.value === "1";

            if (!["admin", "kasir"].includes(payload.role)) {
                showMessage("Role pengguna tidak valid.");
                return;
            }
        }
    }

    if (!elements.saveButton) return;

    const originalButtonHTML = elements.saveButton.innerHTML;

    elements.saveButton.disabled = true;
    elements.saveButton.textContent = "Menyimpan...";

    try {
        const result = await apiRequest(
            id ? `/users/${encodeURIComponent(id)}` : "/users",
            {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(payload)
            }
        );

        closeUserModal();

        showMessage(
            result.message ||
            (
                id
                    ? "Data pengguna berhasil diperbarui."
                    : "Pengguna berhasil ditambahkan."
            )
        );

        await loadUsers();
    } catch (error) {
        console.error("Save user error:", error);

        showMessage(
            `Gagal menyimpan pengguna: ${error.message}`
        );
    } finally {
        elements.saveButton.disabled = false;
        elements.saveButton.innerHTML = originalButtonHTML;
    }
}

/* =========================================
   RESET PASSWORD
========================================= */

function openPasswordModal(userId) {
    if (!isValidId(userId)) {
        showMessage("ID pengguna tidak valid.");
        return;
    }

    const targetUser = userState.users.find(
        user => sameId(user.id, userId)
    );

    if (!targetUser) {
        showMessage("Data pengguna tidak ditemukan.");
        return;
    }

    if (!elements.passwordForm || !elements.passwordModal) return;

    const idInput = getElement("passwordUserId");
    const passwordInput = getElement("newUserPassword");

    if (!idInput || !passwordInput) {
        showMessage("Formulir penggantian password tidak lengkap.");
        return;
    }

    elements.passwordForm.reset();

    idInput.value = normalizeId(userId);

    openModal(
        elements.passwordModal,
        passwordInput
    );
}

function closePasswordModal() {
    closeModal(
        elements.passwordModal,
        elements.passwordForm
    );
}

/* =========================================
   SAVE PASSWORD
========================================= */

async function savePassword(event) {
    event.preventDefault();

    if (!elements.passwordForm?.reportValidity()) return;

    const userId = normalizeId(
        getElement("passwordUserId")?.value
    );

    const password =
        getElement("newUserPassword")?.value ?? "";

    if (!isValidId(userId)) {
        showMessage("ID pengguna tidak valid.");
        return;
    }

    if (!isValidPassword(password)) {
        showMessage(
            "Password minimal 12 karakter dan maksimal 72 byte UTF-8."
        );
        return;
    }

    const targetUser = userState.users.find(
        user => sameId(user.id, userId)
    );

    if (!targetUser) {
        showMessage("Data pengguna tidak ditemukan.");
        return;
    }

    const isCurrentUser = sameId(
        userId,
        userState.currentUser?.id
    );

    if (!elements.savePasswordButton) return;

    const originalButtonHTML =
        elements.savePasswordButton.innerHTML;

    elements.savePasswordButton.disabled = true;
    elements.savePasswordButton.textContent = "Menyimpan...";

    try {
        const result = await apiRequest(
            `/users/${encodeURIComponent(userId)}/password`,
            {
                method: "PATCH",
                body: JSON.stringify({ password })
            }
        );

        closePasswordModal();

        if (isCurrentUser) {
            showMessage(
                "Password berhasil diubah. Silakan login kembali."
            );

            window.location.replace("/login.html");
            return;
        }

        showMessage(
            result.message || "Password berhasil diperbarui."
        );

        await loadUsers();
    } catch (error) {
        console.error("Save password error:", error);

        showMessage(
            `Gagal mengganti password: ${error.message}`
        );
    } finally {
        elements.savePasswordButton.disabled = false;
        elements.savePasswordButton.innerHTML = originalButtonHTML;
    }
}

/* =========================================
   DEACTIVATE USER
========================================= */

async function deactivateUser(userId, button = null) {
    const id = normalizeId(userId);

    if (!isValidId(id)) {
        showMessage("ID pengguna tidak valid.");
        return;
    }

    if (userState.processingUsers.has(id)) return;

    const user = userState.users.find(
        item => sameId(item.id, id)
    );

    if (!user || !isActive(user)) return;

    if (sameId(id, userState.currentUser?.id)) {
        showMessage(
            "Anda tidak dapat menonaktifkan akun sendiri."
        );
        return;
    }

    const confirmed = confirm(
        `Nonaktifkan akun ${getUserName(user)}?\n\n` +
        "Pengguna tersebut tidak akan dapat login setelah dinonaktifkan."
    );

    if (!confirmed) return;

    userState.processingUsers.add(id);

    if (button) {
        button.disabled = true;
    }

    try {
        const result = await apiRequest(
            `/users/${encodeURIComponent(id)}/deactivate`,
            {
                method: "PATCH"
            }
        );

        showMessage(
            result.message || "Akun berhasil dinonaktifkan."
        );

        await loadUsers();
    } catch (error) {
        console.error("Deactivate user error:", error);

        showMessage(
            `Gagal menonaktifkan akun: ${error.message}`
        );
    } finally {
        userState.processingUsers.delete(id);

        if (button?.isConnected) {
            button.disabled = false;
        }
    }
}

/* =========================================
   LOGOUT
========================================= */

async function logout() {
    const confirmed = confirm(
        "Apakah kamu yakin ingin keluar?"
    );

    if (!confirmed) return;

    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        window.location.replace("/login.html");
    } catch (error) {
        console.error("Logout error:", error);

        showMessage(
            `Gagal logout: ${error.message}`
        );
    }
}

/* =========================================
   SIDEBAR
========================================= */

function closeSidebar() {
    const sidebar = getElement("sidebar");
    const overlay = getElement("sidebarOverlay");
    const toggle = getElement("menuToggle");

    sidebar?.classList.remove("active");
    overlay?.classList.remove("active");

    toggle?.setAttribute("aria-expanded", "false");
}

function toggleSidebar() {
    const sidebar = getElement("sidebar");
    const overlay = getElement("sidebarOverlay");
    const toggle = getElement("menuToggle");

    if (!sidebar || !overlay) return;

    const isOpen = sidebar.classList.toggle("active");

    overlay.classList.toggle("active", isOpen);

    toggle?.setAttribute(
        "aria-expanded",
        String(isOpen)
    );
}

/* =========================================
   EVENT LISTENERS
========================================= */

function setupEvents() {
    addEvent(
        getElement("addUserButton"),
        "click",
        () => openUserModal()
    );

    addEvent(
        getElement("closeUserModal"),
        "click",
        closeUserModal
    );

    addEvent(
        getElement("cancelUserModal"),
        "click",
        closeUserModal
    );

    addEvent(
        getElement("closePasswordModal"),
        "click",
        closePasswordModal
    );

    addEvent(
        getElement("cancelPasswordModal"),
        "click",
        closePasswordModal
    );

    addEvent(
        elements.refreshButton,
        "click",
        loadUsers
    );

    addEvent(
        elements.form,
        "submit",
        saveUser
    );

    addEvent(
        elements.passwordForm,
        "submit",
        savePassword
    );

    addEvent(
        elements.search,
        "input",
        applyFilters
    );

    addEvent(
        elements.roleFilter,
        "change",
        applyFilters
    );

    addEvent(
        elements.statusFilter,
        "change",
        applyFilters
    );

    // Event delegation untuk tombol aksi pada tabel.
    addEvent(elements.table, "click", event => {
        const button = event.target.closest("[data-action]");

        if (!button || button.disabled) return;

        const userId = normalizeId(button.dataset.id);
        const action = button.dataset.action;

        if (!isValidId(userId)) return;

        const user = userState.users.find(
            item => sameId(item.id, userId)
        );

        if (!user) return;

        if (action === "edit") {
            openUserModal(user);
        } else if (action === "password") {
            openPasswordModal(userId);
        } else if (action === "deactivate") {
            deactivateUser(userId, button);
        }
    });

    // Tutup modal ketika area luar diklik.
    addEvent(elements.modal, "click", event => {
        if (event.target === elements.modal) {
            closeUserModal();
        }
    });

    addEvent(elements.passwordModal, "click", event => {
        if (event.target === elements.passwordModal) {
            closePasswordModal();
        }
    });

    // Tutup modal menggunakan tombol Escape.
    addEvent(document, "keydown", event => {
        if (event.key === "Escape") {
            closeUserModal();
            closePasswordModal();
            closeSidebar();
        }
    });

    addEvent(
        getElement("logoutButton"),
        "click",
        logout
    );

    addEvent(
        getElement("menuToggle"),
        "click",
        toggleSidebar
    );

    addEvent(
        getElement("sidebarOverlay"),
        "click",
        closeSidebar
    );
}

/* =========================================
   INITIALIZATION
========================================= */

async function initializeUsers() {
    showDate();

    const requiredElements = [
        elements.table,
        elements.search,
        elements.roleFilter,
        elements.statusFilter,
        elements.modal,
        elements.form,
        elements.passwordModal,
        elements.passwordForm,
        elements.saveButton,
        elements.savePasswordButton,
        elements.refreshButton
    ];

    if (requiredElements.some(element => !element)) {
        console.error(
            "Elemen HTML halaman pengguna tidak lengkap."
        );

        showMessage(
            "Elemen HTML halaman Manajemen Pengguna belum lengkap."
        );

        return;
    }

    setupEvents();

    try {
        const allowed = await loadCurrentUser();

        if (!allowed) return;

        await loadUsers();
    } catch (error) {
        console.error(
            "Initialize users error:",
            error
        );

        showMessage(
            `Tidak dapat membuka Manajemen Pengguna: ${error.message}`
        );

        window.location.replace("/login.html");
    }
}

document.addEventListener(
    "DOMContentLoaded",
    initializeUsers
);
