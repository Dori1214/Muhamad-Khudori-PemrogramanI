
"use strict";

/* ========================================
   CONFIGURATION
======================================== */

const API_URL = "/api";

const TICKET_STATUSES = [
    "Menunggu",
    "Diproses",
    "Menunggu Balasan Pelapor",
    "Selesai",
    "Ditolak"
];

const ADMIN_GUIDES = [
    "guide-refunds",
    "guide-reports",
    "guide-settings",
    "guide-users"
];

/* ========================================
   DOM ELEMENTS
======================================== */

const elements = {
    currentDate: document.getElementById("currentDate"),

    userAvatar: document.getElementById("userAvatar"),
    userName: document.getElementById("userName"),
    userRole: document.getElementById("userRole"),

    sidebar: document.getElementById("sidebar"),
    sidebarOverlay: document.getElementById("sidebarOverlay"),
    menuToggle: document.getElementById("menuToggle"),
    logoutButton: document.getElementById("logoutButton"),

    helpSearch: document.getElementById("helpSearch"),
    helpSearchButton: document.getElementById("helpSearchButton"),

    guideGrid: document.getElementById("guideGrid"),
    guideEmptyState: document.getElementById("guideEmptyState"),

    faqList: document.getElementById("faqList"),
    faqEmptyState: document.getElementById("faqEmptyState"),

    helpReportForm: document.getElementById("helpReportForm"),
    reportFeedback: document.getElementById("reportFeedback"),
    submitReportButton: document.getElementById("submitReportButton"),

    reportCategory: document.getElementById("reportCategory"),
    reportPriority: document.getElementById("reportPriority"),
    reportSubject: document.getElementById("reportSubject"),
    reportMessage: document.getElementById("reportMessage"),

    supportHistoryTitle: document.getElementById("supportHistoryTitle"),
    supportTicketFeedback: document.getElementById("supportTicketFeedback"),
    supportTicketList: document.getElementById("supportTicketList"),
    supportTicketEmptyState: document.getElementById("supportTicketEmptyState")
};

/* ========================================
   APPLICATION STATE
======================================== */

let currentUserRole = "";
let currentUserName = "Pengguna";

let supportTickets = [];
let selectedTicketId = null;

let isLoadingTickets = false;
let shouldReloadTickets = false;

/* ========================================
   UTILITY
======================================== */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}

function normalizeText(value) {
    return String(value || "")
        .toLowerCase()
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
}

function normalizeRole(value) {
    return String(value || "").trim().toLowerCase();
}

function isAdmin() {
    return currentUserRole === "admin";
}

function formatDate(value, includeTime = true) {
    if (!value) {
        return "-";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        ...(includeTime
            ? {
                hour: "2-digit",
                minute: "2-digit"
            }
            : {})
    }).format(date);
}

function showCurrentDate() {
    if (!elements.currentDate) {
        return;
    }

    elements.currentDate.textContent =
        new Intl.DateTimeFormat("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }).format(new Date());
}

async function parseResponse(response) {
    const result = await response.json().catch(() => ({}));

    if (response.status === 401) {
        window.location.replace("/login.html");
        throw new Error("Sesi telah berakhir. Silakan login kembali.");
    }

    if (!response.ok) {
        throw new Error(
            result.message || "Terjadi kesalahan pada server."
        );
    }

    return result;
}

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "same-origin",
        ...options,
        headers: {
            Accept: "application/json",
            ...(options.body
                ? { "Content-Type": "application/json" }
                : {}),
            ...options.headers
        }
    });

    return parseResponse(response);
}

/* ========================================
   ROLE VISIBILITY
======================================== */

function setElementVisibility(element, visible) {
    if (!element) {
        return;
    }

    element.hidden = !visible;

    if (visible) {
        element.style.removeProperty("display");
    } else {
        element.style.setProperty("display", "none", "important");
    }
}

function applyRoleVisibility() {
    const admin = isAdmin();

    // Sidebar dan elemen HTML yang ditandai khusus Admin.
    document.querySelectorAll("[data-admin-only]").forEach(element => {
        setElementVisibility(element, admin);
    });

    // Panduan Admin: Refund, Laporan, Pengaturan, dan Pengguna.
    ADMIN_GUIDES.forEach(id => {
        const detail = document.getElementById(id);

        if (detail) {
            setElementVisibility(detail, admin);
        }
    });

    // Kartu panduan Admin dikenali dari target tautannya.
    document.querySelectorAll(".guide-card").forEach(card => {
        const link = card.querySelector('a[href^="#guide-"]');
        const targetId = link?.getAttribute("href")?.slice(1);

        if (ADMIN_GUIDES.includes(targetId)) {
            setElementVisibility(card, admin);
        }
    });

    if (elements.supportHistoryTitle) {
        elements.supportHistoryTitle.textContent = admin
            ? "Semua Laporan"
            : "Laporan Saya";
    }

    // Pastikan panduan yang tersisa dihitung ulang setelah role diketahui.
    searchHelp();
}

// Sembunyikan fitur Admin sebelum profil selesai diverifikasi.
applyRoleVisibility();

/* ========================================
   USER PROFILE
======================================== */

async function loadUserProfile() {
    try {
        const result = await apiRequest("/auth/me");

        const user =
            result?.data?.user ||
            result?.user ||
            result?.data ||
            result;

        if (!user || typeof user !== "object") {
            throw new Error("Data pengguna tidak ditemukan.");
        }

        const name =
            user.name ||
            user.full_name ||
            user.username ||
            "Pengguna";

        const role = normalizeRole(
            user.role || user.user_role
        );

        if (!["admin", "kasir"].includes(role)) {
            throw new Error("Role pengguna tidak valid.");
        }

        currentUserRole = role;
        currentUserName = name;

        if (elements.userName) {
            elements.userName.textContent = name;
        }

        if (elements.userRole) {
            elements.userRole.textContent = isAdmin()
                ? "Admin"
                : "Kasir";
        }

        if (elements.userAvatar) {
            const initials = name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map(part => part.charAt(0).toUpperCase())
                .join("");

            elements.userAvatar.textContent = initials || "U";
        }

        applyRoleVisibility();

        return true;
    } catch (error) {
        console.error("Gagal memuat profil pengguna:", error);

        currentUserRole = "";
        currentUserName = "Pengguna";

        applyRoleVisibility();

        if (elements.userName) {
            elements.userName.textContent = "Pengguna";
        }

        if (elements.userRole) {
            elements.userRole.textContent = "-";
        }

        if (elements.userAvatar) {
            elements.userAvatar.textContent = "U";
        }

        return false;
    }
}

/* ========================================
   SIDEBAR
======================================== */

function openSidebar() {
    elements.sidebar?.classList.add("open");
    elements.sidebarOverlay?.classList.add("show");
    elements.menuToggle?.setAttribute("aria-expanded", "true");
}

function closeSidebar() {
    elements.sidebar?.classList.remove("open");
    elements.sidebarOverlay?.classList.remove("show");
    elements.menuToggle?.setAttribute("aria-expanded", "false");
}

function initializeSidebar() {
    if (!elements.sidebar || !elements.menuToggle) {
        return;
    }

    elements.menuToggle.addEventListener("click", () => {
        const isOpen = elements.sidebar.classList.contains("open");

        if (isOpen) {
            closeSidebar();
        } else {
            openSidebar();
        }
    });

    elements.sidebarOverlay?.addEventListener("click", closeSidebar);

    elements.sidebar.querySelectorAll(".nav-link").forEach(link => {
        link.addEventListener("click", closeSidebar);
    });

    elements.sidebar.querySelector(".sidebar-help")?.addEventListener(
        "click",
        closeSidebar
    );

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeSidebar();
        }
    });

    window.addEventListener("resize", () => {
        if (window.innerWidth > 768) {
            closeSidebar();
        }
    });
}

/* ========================================
   LOGOUT
======================================== */

async function handleLogout() {
    if (!window.confirm(
        "Apakah kamu yakin ingin keluar dari UMKMFlow?"
    )) {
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
            alert(error.message || "Gagal keluar dari akun.");

            if (elements.logoutButton) {
                elements.logoutButton.disabled = false;
            }
        }
    }
}

function initializeLogout() {
    elements.logoutButton?.addEventListener("click", handleLogout);
}

/* ========================================
   HELP SEARCH
======================================== */

function searchHelp() {
    const keyword = normalizeText(elements.helpSearch?.value);

    const guideCards = elements.guideGrid
        ? Array.from(elements.guideGrid.querySelectorAll(".guide-card"))
        : [];

    const faqItems = elements.faqList
        ? Array.from(elements.faqList.querySelectorAll(".faq-item"))
        : [];

    let visibleGuides = 0;
    let visibleFaqs = 0;

    guideCards.forEach(card => {
        // Jangan tampilkan kembali kartu yang dibatasi untuk Admin.
        const link = card.querySelector('a[href^="#guide-"]');
        const targetId = link?.getAttribute("href")?.slice(1);

        const restricted = ADMIN_GUIDES.includes(targetId) && !isAdmin();

        if (restricted) {
            setElementVisibility(card, false);
            return;
        }

        const searchableText = normalizeText(
            `${card.textContent} ${card.dataset.search || ""}`
        );

        const matches = !keyword || searchableText.includes(keyword);

        setElementVisibility(card, matches);

        if (matches) {
            visibleGuides++;
        }
    });

    faqItems.forEach(item => {
        const searchableText = normalizeText(
            `${item.textContent} ${item.dataset.search || ""}`
        );

        const matches = !keyword || searchableText.includes(keyword);

        setElementVisibility(item, matches);

        if (!matches) {
            item.open = false;
        }

        if (matches) {
            visibleFaqs++;
        }
    });

    if (elements.guideEmptyState) {
        setElementVisibility(
            elements.guideEmptyState,
            visibleGuides === 0
        );
    }

    if (elements.faqEmptyState) {
        setElementVisibility(
            elements.faqEmptyState,
            visibleFaqs === 0
        );
    }

    return {
        visibleGuides,
        visibleFaqs,
        keyword
    };
}

function initializeHelpSearch() {
    if (!elements.helpSearch) {
        return;
    }

    elements.helpSearch.addEventListener("input", searchHelp);

    elements.helpSearchButton?.addEventListener("click", () => {
        const result = searchHelp();

        if (!result.keyword) {
            return;
        }

        const target = result.visibleGuides > 0
            ? document.getElementById("user-guides")
            : document.getElementById("faq");

        target?.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    });

    elements.helpSearch.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            elements.helpSearchButton?.click();
        }
    });
}

/* ========================================
   FAQ
======================================== */

function initializeFAQ() {
    const faqItems = document.querySelectorAll(".faq-item");

    faqItems.forEach(item => {
        item.addEventListener("toggle", () => {
            if (!item.open) {
                return;
            }

            faqItems.forEach(otherItem => {
                if (otherItem !== item) {
                    otherItem.open = false;
                }
            });
        });
    });
}

/* ========================================
   FEEDBACK
======================================== */

function showReportFeedback(message, type = "error") {
    if (!elements.reportFeedback) {
        return;
    }

    elements.reportFeedback.textContent = message;
    elements.reportFeedback.className = `report-feedback ${type}`;
    elements.reportFeedback.hidden = false;
}

function showTicketFeedback(message, type = "error") {
    if (!elements.supportTicketFeedback) {
        return;
    }

    elements.supportTicketFeedback.textContent = message;
    elements.supportTicketFeedback.className = `report-feedback ${type}`;
    elements.supportTicketFeedback.hidden = false;
}

function hideTicketFeedback() {
    if (!elements.supportTicketFeedback) {
        return;
    }

    elements.supportTicketFeedback.hidden = true;
    elements.supportTicketFeedback.textContent = "";
}

/* ========================================
   CREATE SUPPORT TICKET
======================================== */

function setSubmitButtonLoading(loading) {
    if (!elements.submitReportButton) {
        return;
    }

    elements.submitReportButton.disabled = loading;

    if (loading) {
        elements.submitReportButton.dataset.originalText =
            elements.submitReportButton.innerHTML;

        elements.submitReportButton.textContent = "Mengirim...";
    } else {
        elements.submitReportButton.innerHTML =
            elements.submitReportButton.dataset.originalText ||
            '<i class="bi bi-send"></i> Kirim Laporan';
    }
}

async function handleReportSubmit(event) {
    event.preventDefault();

    if (!elements.helpReportForm?.reportValidity()) {
        return;
    }

    const payload = {
        category: elements.reportCategory?.value || "",
        priority: elements.reportPriority?.value || "Normal",
        subject: elements.reportSubject?.value.trim() || "",
        message: elements.reportMessage?.value.trim() || ""
    };

    if (!payload.category || !payload.subject || !payload.message) {
        showReportFeedback(
            "Kategori, judul, dan deskripsi masalah wajib diisi.",
            "error"
        );
        return;
    }

    setSubmitButtonLoading(true);

    try {
        const result = await apiRequest("/support", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        showReportFeedback(
            result.message || "Laporan berhasil dikirim.",
            "success"
        );

        elements.helpReportForm.reset();

        if (elements.reportPriority) {
            elements.reportPriority.value = "Normal";
        }

        await loadSupportTickets();

        document.getElementById("support-history")?.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    } catch (error) {
        console.error("Gagal mengirim laporan:", error);

        showReportFeedback(
            error.message || "Gagal mengirim laporan. Silakan coba lagi.",
            "error"
        );
    } finally {
        setSubmitButtonLoading(false);
    }
}

function initializeReportForm() {
    elements.helpReportForm?.addEventListener(
        "submit",
        handleReportSubmit
    );
}

/* ========================================
   SUPPORT TICKET STATUS
======================================== */

function getStatusClass(status) {
    const statusClasses = {
        "Menunggu": "waiting",
        "Diproses": "processing",
        "Menunggu Balasan Pelapor": "awaiting",
        "Selesai": "completed",
        "Ditolak": "rejected"
    };

    return statusClasses[status] || "waiting";
}

function getPriorityClass(priority) {
    const priorityClasses = {
        "Rendah": "low",
        "Normal": "normal",
        "Tinggi": "high",
        "Mendesak": "urgent"
    };

    return priorityClasses[priority] || "normal";
}

/* ========================================
   LOAD SUPPORT TICKETS
======================================== */

function renderTicketLoading() {
    if (!elements.supportTicketList) {
        return;
    }

    elements.supportTicketList.innerHTML = `
        <div class="ticket-loading">
            <span class="ticket-loading-spinner"></span>
            <p>Memuat riwayat laporan...</p>
        </div>
    `;

    if (elements.supportTicketEmptyState) {
        elements.supportTicketEmptyState.hidden = true;
    }
}

function renderTicketError(message) {
    if (!elements.supportTicketList) {
        return;
    }

    elements.supportTicketList.innerHTML = `
        <div class="ticket-error">
            <p>${escapeHTML(message)}</p>
            <button
                type="button"
                class="ticket-retry-button"
                id="retryTicketButton">
                Coba Lagi
            </button>
        </div>
    `;

    document.getElementById("retryTicketButton")?.addEventListener(
        "click",
        loadSupportTickets
    );
}

async function loadSupportTickets() {
    if (!elements.supportTicketList) {
        return;
    }

    if (isLoadingTickets) {
        shouldReloadTickets = true;
        return;
    }

    isLoadingTickets = true;

    try {
        do {
            shouldReloadTickets = false;

            hideTicketFeedback();
            renderTicketLoading();

            try {
                const result = await apiRequest("/support", {
                    method: "GET"
                });

                const tickets = result?.data?.tickets ??
                    result?.data ??
                    result?.tickets ??
                    [];

                supportTickets = Array.isArray(tickets)
                    ? tickets
                    : [];

                renderSupportTickets();
            } catch (error) {
                console.error("Gagal memuat laporan:", error);

                if (error.message.includes("Sesi telah berakhir")) {
                    return;
                }

                renderTicketError(
                    error.message || "Gagal memuat riwayat laporan."
                );
            }
        } while (shouldReloadTickets);
    } finally {
        isLoadingTickets = false;
    }
}

/* ========================================
   RENDER SUPPORT TICKETS
======================================== */

function renderSupportTickets() {
    if (!elements.supportTicketList) {
        return;
    }

    if (!supportTickets.length) {
        elements.supportTicketList.innerHTML = "";

        if (elements.supportTicketEmptyState) {
            elements.supportTicketEmptyState.hidden = false;
        }

        return;
    }

    if (elements.supportTicketEmptyState) {
        elements.supportTicketEmptyState.hidden = true;
    }

    elements.supportTicketList.innerHTML = `
        <div class="ticket-toolbar">
            <div class="ticket-total">
                <strong>${supportTickets.length}</strong>
                <span>laporan ditemukan</span>
            </div>

            <div class="ticket-filter">
                <label for="ticketStatusFilter">Filter status</label>
                <select id="ticketStatusFilter">
                    <option value="">Semua Status</option>
                    ${TICKET_STATUSES.map(status => `
                        <option value="${escapeHTML(status)}">
                            ${escapeHTML(status)}
                        </option>
                    `).join("")}
                </select>
            </div>
        </div>

        <div class="ticket-items" id="ticketItems">
            ${supportTickets.map(renderTicketCard).join("")}
        </div>
    `;

    document.getElementById("ticketStatusFilter")?.addEventListener(
        "change",
        event => filterSupportTickets(event.target.value)
    );

    elements.supportTicketList
        .querySelectorAll("[data-ticket-detail]")
        .forEach(button => {
            button.addEventListener("click", () => {
                openTicketDetail(button.dataset.ticketDetail);
            });
        });
}

function renderTicketCard(ticket) {
    const id = escapeHTML(ticket.id);
    const subject = escapeHTML(ticket.subject);
    const category = escapeHTML(ticket.category);
    const status = escapeHTML(ticket.status);
    const priority = escapeHTML(ticket.priority);

    const reporter = escapeHTML(
        ticket.reporter_name || currentUserName
    );

    const createdAt = escapeHTML(formatDate(ticket.created_at));

    return `
        <article class="ticket-card"
            data-ticket-status="${status}">

            <div class="ticket-card-main">

                <div class="ticket-card-heading">
                    <span class="ticket-number">
                        Laporan #${id}
                    </span>

                    <span class="ticket-status ${getStatusClass(ticket.status)}">
                        ${status}
                    </span>
                </div>

                <h3 class="ticket-subject">${subject}</h3>

                <p class="ticket-message-preview">
                    ${escapeHTML(ticket.message)}
                </p>

                <div class="ticket-meta">
                    <span>
                        <i class="bi bi-folder2"></i>
                        ${category}
                    </span>

                    <span class="ticket-priority ${getPriorityClass(ticket.priority)}">
                        <i class="bi bi-flag"></i>
                        ${priority}
                    </span>

                    ${isAdmin() ? `
                        <span>
                            <i class="bi bi-person"></i>
                            ${reporter}
                        </span>
                    ` : ""}
                </div>

                <div class="ticket-card-footer">
                    <span class="ticket-date">
                        <i class="bi bi-calendar3"></i>
                        ${createdAt}
                    </span>

                    <button
                        type="button"
                        class="ticket-detail-button"
                        data-ticket-detail="${id}">
                        Lihat Detail
                        <i class="bi bi-arrow-right"></i>
                    </button>
                </div>

            </div>
        </article>
    `;
}

function filterSupportTickets(status) {
    const cards = elements.supportTicketList?.querySelectorAll(
        ".ticket-card"
    );

    if (!cards) {
        return;
    }

    let visibleCount = 0;

    cards.forEach(card => {
        const matches = !status ||
            card.dataset.ticketStatus === status;

        card.hidden = !matches;

        if (matches) {
            visibleCount++;
        }
    });

    let emptyFilter = document.getElementById("ticketFilterEmpty");

    if (!emptyFilter) {
        emptyFilter = document.createElement("p");
        emptyFilter.id = "ticketFilterEmpty";
        emptyFilter.className = "ticket-filter-empty";
        emptyFilter.textContent =
            "Tidak ada laporan dengan status tersebut.";

        elements.supportTicketList
            .querySelector("#ticketItems")
            ?.appendChild(emptyFilter);
    }

    emptyFilter.hidden = visibleCount > 0;
}

/* ========================================
   TICKET DETAIL MODAL
======================================== */

function createTicketModal() {
    let modal = document.getElementById("supportTicketModal");

    if (modal) {
        return modal;
    }

    modal = document.createElement("dialog");
    modal.id = "supportTicketModal";
    modal.className = "support-ticket-modal";

    modal.innerHTML = `
        <div class="ticket-modal-content">

            <div class="ticket-modal-header">
                <div>
                    <span class="ticket-modal-eyebrow">PUSAT BANTUAN</span>
                    <h2 id="ticketModalTitle">Detail Laporan</h2>
                </div>

                <button
                    type="button"
                    class="ticket-modal-close"
                    id="closeTicketModal"
                    aria-label="Tutup detail laporan">
                    <i class="bi bi-x-lg"></i>
                </button>
            </div>

            <div class="ticket-modal-body" id="ticketModalBody">
                <p>Memuat detail laporan...</p>
            </div>

        </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector("#closeTicketModal")?.addEventListener(
        "click",
        closeTicketModal
    );

    modal.addEventListener("click", event => {
        if (event.target === modal) {
            closeTicketModal();
        }
    });

    modal.addEventListener("close", () => {
        selectedTicketId = null;
    });

    return modal;
}

function closeTicketModal() {
    const modal = document.getElementById("supportTicketModal");

    if (modal?.open) {
        modal.close();
    }

    selectedTicketId = null;
}

async function openTicketDetail(ticketId) {
    if (!ticketId) {
        return;
    }

    selectedTicketId = String(ticketId);

    const modal = createTicketModal();
    const modalBody = document.getElementById("ticketModalBody");

    modalBody.innerHTML = `
        <div class="ticket-loading">
            <span class="ticket-loading-spinner"></span>
            <p>Memuat detail laporan...</p>
        </div>
    `;

    if (!modal.open) {
        modal.showModal();
    }

    try {
        const result = await apiRequest(
            `/support/${encodeURIComponent(ticketId)}`
        );

        if (selectedTicketId !== String(ticketId)) {
            return;
        }

        const ticket = result?.data?.ticket ??
            result?.data ??
            result?.ticket;

        renderTicketDetail(ticket);
    } catch (error) {
        console.error("Gagal mengambil detail laporan:", error);

        if (selectedTicketId !== String(ticketId)) {
            return;
        }

        modalBody.innerHTML = `
            <div class="ticket-error">
                <p>${escapeHTML(error.message)}</p>
            </div>
        `;
    }
}

/* ========================================
   RENDER TICKET DETAIL
======================================== */

function renderTicketDetail(ticket) {
    const modalBody = document.getElementById("ticketModalBody");

    if (!modalBody || !ticket) {
        return;
    }

    const id = escapeHTML(ticket.id);
    const subject = escapeHTML(ticket.subject);
    const category = escapeHTML(ticket.category);
    const priority = escapeHTML(ticket.priority);
    const status = escapeHTML(ticket.status);
    const message = escapeHTML(ticket.message);

    const reporter = escapeHTML(
        ticket.reporter_name || currentUserName
    );

    const adminResponse = ticket.admin_response
        ? escapeHTML(ticket.admin_response)
        : "";

    const createdAt = escapeHTML(formatDate(ticket.created_at));
    const respondedAt = escapeHTML(formatDate(ticket.responded_at));

    modalBody.innerHTML = `
        <div class="ticket-detail-content">

            <div class="ticket-detail-top">
                <span class="ticket-number">Laporan #${id}</span>

                <span class="ticket-status ${getStatusClass(ticket.status)}">
                    ${status}
                </span>
            </div>

            <h3 class="ticket-detail-subject">${subject}</h3>

            <div class="ticket-detail-meta">
                <div>
                    <span>Kategori</span>
                    <strong>${category}</strong>
                </div>

                <div>
                    <span>Prioritas</span>
                    <strong class="ticket-priority ${getPriorityClass(ticket.priority)}">
                        ${priority}
                    </strong>
                </div>

                <div>
                    <span>Tanggal Laporan</span>
                    <strong>${createdAt}</strong>
                </div>

                ${isAdmin() ? `
                    <div>
                        <span>Pelapor</span>
                        <strong>${reporter}</strong>
                    </div>
                ` : ""}
            </div>

            <div class="ticket-detail-section">
                <h4>Deskripsi Masalah</h4>
                <div class="ticket-detail-message">${message}</div>
            </div>

            <div class="ticket-response-section">
                <h4>Balasan Admin</h4>

                ${adminResponse
                    ? `
                        <div class="ticket-admin-response">
                            <div class="ticket-response-heading">
                                <strong>
                                    <i class="bi bi-shield-check"></i>
                                    ${escapeHTML(ticket.responder_name || "Admin")}
                                </strong>
                                <span>${respondedAt}</span>
                            </div>

                            <p>${adminResponse}</p>
                        </div>
                    `
                    : `
                        <div class="ticket-no-response">
                            <i class="bi bi-chat-left-text"></i>
                            <span>Belum ada balasan dari Admin.</span>
                        </div>
                    `
                }
            </div>

            ${isAdmin() ? renderAdminTicketActions(ticket) : ""}

        </div>
    `;

    if (isAdmin()) {
        initializeAdminTicketActions(ticket.id);
    }
}

/* ========================================
   ADMIN TICKET ACTIONS
======================================== */

function renderAdminTicketActions(ticket) {
    if (!isAdmin()) {
        return "";
    }

    return `
        <div class="ticket-admin-actions" data-admin-only>

            <div class="ticket-detail-section">
                <h4>Balas Laporan</h4>

                <form id="adminTicketReplyForm">
                    <textarea
                        id="adminTicketResponse"
                        name="response"
                        rows="4"
                        maxlength="5000"
                        placeholder="Tuliskan tanggapan untuk pelapor..."
                        required></textarea>

                    <button
                        type="submit"
                        class="ticket-action-button"
                        id="sendTicketReplyButton">
                        <i class="bi bi-send"></i>
                        Kirim Balasan
                    </button>
                </form>
            </div>

            <div class="ticket-detail-section">
                <h4>Perbarui Status</h4>

                <form id="adminTicketStatusForm">
                    <select id="adminTicketStatus" name="status">
                        ${TICKET_STATUSES.map(status => `
                            <option
                                value="${escapeHTML(status)}"
                                ${status === ticket.status ? "selected" : ""}>
                                ${escapeHTML(status)}
                            </option>
                        `).join("")}
                    </select>

                    <button
                        type="submit"
                        class="ticket-action-button secondary"
                        id="updateTicketStatusButton">
                        <i class="bi bi-arrow-repeat"></i>
                        Perbarui Status
                    </button>
                </form>
            </div>

            <div
                id="adminTicketActionFeedback"
                class="report-feedback"
                role="status"
                aria-live="polite"
                hidden>
            </div>

        </div>
    `;
}

function showAdminActionFeedback(message, type = "error") {
    const feedback = document.getElementById(
        "adminTicketActionFeedback"
    );

    if (!feedback) {
        return;
    }

    feedback.textContent = message;
    feedback.className = `report-feedback ${type}`;
    feedback.hidden = false;
}

function initializeAdminTicketActions(ticketId) {
    if (!isAdmin()) {
        return;
    }

    const replyForm = document.getElementById("adminTicketReplyForm");
    const statusForm = document.getElementById("adminTicketStatusForm");

    replyForm?.addEventListener("submit", async event => {
        event.preventDefault();

        if (!isAdmin()) {
            return;
        }

        const responseInput = document.getElementById(
            "adminTicketResponse"
        );

        const button = document.getElementById(
            "sendTicketReplyButton"
        );

        const responseText = responseInput?.value.trim() || "";

        if (!responseText) {
            showAdminActionFeedback(
                "Balasan tidak boleh kosong.",
                "error"
            );
            return;
        }

        button.disabled = true;
        button.textContent = "Mengirim...";

        try {
            const result = await apiRequest(
                `/support/${encodeURIComponent(ticketId)}/reply`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        response: responseText
                    })
                }
            );

            await loadSupportTickets();
            await openTicketDetail(ticketId);

            showAdminActionFeedback(
                result.message || "Balasan berhasil dikirim.",
                "success"
            );
        } catch (error) {
            console.error("Gagal mengirim balasan:", error);

            showAdminActionFeedback(
                error.message || "Gagal mengirim balasan.",
                "error"
            );

            button.disabled = false;
            button.innerHTML = `
                <i class="bi bi-send"></i>
                Kirim Balasan
            `;
        }
    });

    statusForm?.addEventListener("submit", async event => {
        event.preventDefault();

        if (!isAdmin()) {
            return;
        }

        const statusInput = document.getElementById(
            "adminTicketStatus"
        );

        const button = document.getElementById(
            "updateTicketStatusButton"
        );

        const status = statusInput?.value || "";

        if (!TICKET_STATUSES.includes(status)) {
            showAdminActionFeedback(
                "Status laporan tidak valid.",
                "error"
            );
            return;
        }

        button.disabled = true;
        button.textContent = "Memperbarui...";

        try {
            const result = await apiRequest(
                `/support/${encodeURIComponent(ticketId)}/status`,
                {
                    method: "PATCH",
                    body: JSON.stringify({ status })
                }
            );

            await loadSupportTickets();
            await openTicketDetail(ticketId);

            showAdminActionFeedback(
                result.message || "Status berhasil diperbarui.",
                "success"
            );
        } catch (error) {
            console.error("Gagal memperbarui status:", error);

            showAdminActionFeedback(
                error.message || "Gagal memperbarui status.",
                "error"
            );

            button.disabled = false;
            button.innerHTML = `
                <i class="bi bi-arrow-repeat"></i>
                Perbarui Status
            `;
        }
    });
}

/* ========================================
   INITIALIZATION
======================================== */

document.addEventListener("DOMContentLoaded", async () => {
    showCurrentDate();

    initializeSidebar();
    initializeLogout();

    initializeHelpSearch();
    initializeFAQ();
    initializeReportForm();

    const profileLoaded = await loadUserProfile();

    if (profileLoaded) {
        await loadSupportTickets();
    }
});
