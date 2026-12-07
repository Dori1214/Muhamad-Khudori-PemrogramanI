
"use strict";

// ==========================================
// ELEMEN HTML
// ==========================================

const loginForm = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const passwordToggle = document.getElementById("passwordToggle");
const loginButton = document.getElementById("loginButton");
const loginMessage = document.getElementById("loginMessage");

const API_URL = "/api";

const defaultButtonContent = `
    <span>Masuk ke Dashboard</span>
    <i class="bi bi-arrow-right" aria-hidden="true"></i>
`;

// ==========================================
// PESAN LOGIN
// ==========================================

function showMessage(message, type = "error") {
    if (!loginMessage) return;

    loginMessage.textContent = message;
    loginMessage.className = `login-message ${type}`;
    loginMessage.hidden = false;
}

function clearMessage() {
    if (!loginMessage) return;

    loginMessage.textContent = "";
    loginMessage.className = "login-message";
    loginMessage.hidden = true;
}

// ==========================================
// STATUS TOMBOL LOGIN
// ==========================================

function setLoginLoading(isLoading) {
    if (!loginButton) return;

    loginButton.disabled = isLoading;
    loginButton.setAttribute("aria-busy", String(isLoading));

    if (isLoading) {
        loginButton.innerHTML = `
            <span>Memproses login...</span>
            <i class="bi bi-arrow-repeat" aria-hidden="true"></i>
        `;
    } else {
        loginButton.innerHTML = defaultButtonContent;
    }
}

// ==========================================
// TOMBOL TAMPILKAN PASSWORD
// ==========================================

passwordToggle?.addEventListener("click", () => {
    if (!passwordInput) return;

    const isPassword = passwordInput.type === "password";

    passwordInput.type = isPassword ? "text" : "password";

    passwordToggle.innerHTML = isPassword
        ? '<i class="bi bi-eye-slash" aria-hidden="true"></i>'
        : '<i class="bi bi-eye" aria-hidden="true"></i>';

    passwordToggle.setAttribute(
        "aria-label",
        isPassword ? "Sembunyikan password" : "Tampilkan password"
    );

    passwordToggle.setAttribute(
        "aria-pressed",
        String(isPassword)
    );
});

// ==========================================
// PEMERIKSAAN SESI
// ==========================================

async function checkExistingSession() {
    try {
        const response = await fetch(`${API_URL}/auth/me`, {
            method: "GET",
            credentials: "same-origin",
            headers: {
                Accept: "application/json"
            }
        });

        if (!response.ok) return;

        const result = await response.json();

        if (
            result?.success &&
            result.user &&
            result.user.id != null &&
            result.user.role
        ) {
            window.location.replace("/");
        }
    } catch (error) {
        // Jika pemeriksaan sesi gagal, pengguna tetap dapat mencoba login.
        console.warn("Pemeriksaan sesi tidak dapat dilakukan.");
    }
}

// ==========================================
// PROSES LOGIN
// ==========================================

async function handleLogin(event) {
    event.preventDefault();

    if (!emailInput || !passwordInput || !loginButton) {
        return;
    }

    if (loginButton.disabled) return;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    clearMessage();

    // Validasi input
    if (!email || !password) {
        showMessage("Email dan password wajib diisi.");
        return;
    }

    if (!emailInput.checkValidity()) {
        showMessage("Format alamat email tidak valid.");
        emailInput.focus();
        return;
    }

    setLoginLoading(true);

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json",
                Accept: "application/json"
            },
            body: JSON.stringify({
                email,
                password
            })
        });

        const result = await response.json().catch(() => null);

        if (!result || typeof result !== "object") {
            throw new Error("Respons server tidak valid. Silakan coba lagi.");
        }

        if (!response.ok || !result.success) {
            const allowedMessages = [
                "Email atau password salah.",
                "Akun tidak aktif.",
                "Email dan password wajib diisi."
            ];

            const serverMessage = String(result.message || "");

            const errorMessage = allowedMessages.includes(serverMessage)
                ? serverMessage
                : "Login gagal. Periksa email dan password Anda.";

            throw new Error(errorMessage);
        }

        showMessage(
            "Login berhasil. Mengalihkan ke dashboard...",
            "success"
        );

        // Memberi kesempatan browser menampilkan pesan sukses.
        window.location.replace("/");

    } catch (error) {
        showMessage(
            error.message || "Terjadi kesalahan saat login.",
            "error"
        );

        setLoginLoading(false);
    }
}

// ==========================================
// EVENT FORM LOGIN
// ==========================================

if (loginForm) {
    loginForm.addEventListener("submit", handleLogin);
}

// ==========================================
// INISIALISASI
// ==========================================

clearMessage();
checkExistingSession();
