
"use strict";

// ========================================
// KONFIGURASI DAN STATE
// ========================================

const WHATSAPP_NUMBER = "6283891722404";

let products = [];
let toastTimer;
let availabilityRequestId = 0;

const state = {
    category: "Semua",
    search: "",
    cart: {},
    availabilityLoading: false
};

const fallbackImages = {
    1: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=700&q=80",
    2: "https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=700&q=80",
    3: "https://images.unsplash.com/photo-1510127034890-ba27508e9f1c?auto=format&fit=crop&w=700&q=80",
    4: "https://images.unsplash.com/photo-1617005082133-548c4dd27f35?auto=format&fit=crop&w=700&q=80",
    5: "https://images.unsplash.com/photo-1616423640778-28d1b53229bd?auto=format&fit=crop&w=700&q=80",
    6: "https://images.unsplash.com/photo-1492691527719-9d1e07e534b4?auto=format&fit=crop&w=700&q=80",
    7: "https://images.unsplash.com/photo-1492619375914-88005aa9e8fb?auto=format&fit=crop&w=700&q=80",
    8: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?auto=format&fit=crop&w=700&q=80",
    9: "https://images.unsplash.com/photo-1502982720700-bfff97f2ecac?auto=format&fit=crop&w=700&q=80",
    10: "https://images.unsplash.com/photo-1520390138845-fd2d229dd553?auto=format&fit=crop&w=700&q=80",
    11: "https://images.unsplash.com/photo-1542567455-cd733f23fbb1?auto=format&fit=crop&w=700&q=80",
    12: "https://images.unsplash.com/photo-1500634245200-e5245c7574ef?auto=format&fit=crop&w=700&q=80"
};

// ========================================
// ELEMEN HTML
// ========================================

const $ = (selector) => document.querySelector(selector);

const productGrid = $("#productGrid");
const cartModal = $("#cartModal");
const cartItems = $("#cartItems");
const cartCount = $("#cartCount");
const searchInput = $("#searchInput");
const startDateInput = $("#startDate");
const endDateInput = $("#endDate");
const toastElement = $("#toast");
const checkoutButton = $("#checkoutBtn");

// ========================================
// UTILITAS
// ========================================

const rupiah = (amount) =>
    new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(Number(amount) || 0);

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function showToast(message) {
    if (!toastElement) {
        alert(message);
        return;
    }

    toastElement.textContent = message;
    toastElement.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        toastElement.classList.remove("show");
    }, 2600);
}

function dateToLocalISO(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getRentalDays() {
    const start = startDateInput.value;
    const end = endDateInput.value;

    if (!start || !end || end <= start) {
        return 0;
    }

    const startTime = new Date(`${start}T00:00:00Z`).getTime();
    const endTime = new Date(`${end}T00:00:00Z`).getTime();

    return Math.round((endTime - startTime) / 86400000);
}

function getProduct(productId) {
    return products.find((product) => product.id === Number(productId));
}

function formatAvailability(product) {
    if (state.availabilityLoading) {
        return "Memeriksa stok...";
    }

    if (product.availableStock === null ||
        product.availableStock === undefined) {
        return "Stok belum diketahui";
    }

    if (product.availableStock <= 0) {
        return "Tidak tersedia pada tanggal ini";
    }

    return `Tersedia ${product.availableStock} unit`;
}

// ========================================
// MEMUAT PRODUK
// ========================================

async function loadProducts() {
    try {
        const response = await fetch("/api/products");
        const result = await response.json();

        if (!response.ok || !result.success ||
            !Array.isArray(result.data)) {
            throw new Error(
                result.message || "Gagal mengambil data produk."
            );
        }

        products = result.data.map((product) => ({
            ...product,
            id: Number(product.id),
            price: Number(product.price),
            stock: Number(product.stock) || 0,
            availableStock: null,
            image: product.image ||
                fallbackImages[Number(product.id)] || ""
        }));

        renderProducts();
        renderCart();

        await checkAvailability();

    } catch (error) {
        console.error("Gagal memuat produk:", error);

        productGrid.innerHTML = `
            <div class="empty-state">
                Produk gagal dimuat. Pastikan server Node.js
                dan database MySQL berjalan.
            </div>
        `;
    }
}

// ========================================
// CEK KETERSEDIAAN STOK
// ========================================

async function checkAvailability(showError = false) {
    const startDate = startDateInput.value;
    const endDate = endDateInput.value;
    const requestId = ++availabilityRequestId;

    if (!startDate || !endDate || endDate <= startDate) {
        products.forEach((product) => {
            product.availableStock = null;
        });

        renderProducts();
        renderCart();
        return false;
    }

    state.availabilityLoading = true;
    renderProducts();
    renderCart();

    try {
        const params = new URLSearchParams({
            startDate,
            endDate
        });

        const response = await fetch(
            `/api/products/availability?${params.toString()}`
        );

        const result = await response.json();

        if (!response.ok || !result.success ||
            !Array.isArray(result.data)) {
            throw new Error(
                result.message || "Gagal memeriksa ketersediaan stok."
            );
        }

        // Abaikan hasil permintaan lama jika tanggal sudah berubah.
        if (requestId !== availabilityRequestId) {
            return false;
        }

        const availabilityMap = new Map(
            result.data.map((item) => [
                Number(item.id),
                Number(item.availableStock)
            ])
        );

        products.forEach((product) => {
            product.availableStock =
                availabilityMap.has(product.id)
                    ? availabilityMap.get(product.id)
                    : null;
        });

        return true;

    } catch (error) {
        console.error("Pengecekan stok gagal:", error);

        if (requestId === availabilityRequestId) {
            products.forEach((product) => {
                product.availableStock = null;
            });

            if (showError) {
                showToast(error.message);
            }
        }

        return false;

    } finally {
        if (requestId === availabilityRequestId) {
            state.availabilityLoading = false;
            renderProducts();
            renderCart();
        }
    }
}

// ========================================
// KATALOG DAN FILTER PRODUK
// ========================================

function renderProducts() {
    if (!productGrid) return;

    const keyword = state.search.toLowerCase();

    const filteredProducts = products.filter((product) => {
        const matchesCategory =
            state.category === "Semua" ||
            product.category === state.category;

        const searchableText = [
            product.name,
            product.brand,
            product.category,
            product.description
        ]
            .map((value) => String(value ?? "").toLowerCase())
            .join(" ");

        return matchesCategory &&
            searchableText.includes(keyword);
    });

    if (filteredProducts.length === 0) {
        productGrid.innerHTML = `
            <div class="empty-state">
                Produk tidak ditemukan. Coba kata kunci lain.
            </div>
        `;
        return;
    }

    productGrid.innerHTML = filteredProducts.map((product) => {
        const available = product.availableStock;
        const canAdd = !state.availabilityLoading &&
            available !== null &&
            available !== undefined &&
            available > (state.cart[product.id] || 0);

        return `
            <article class="product-card">
                <div class="product-image-wrap">
                    <img
                        class="product-image"
                        src="${escapeHTML(product.image)}"
                        alt="${escapeHTML(product.name)}"
                        loading="lazy"
                        onerror="this.onerror=null;this.src='https://placehold.co/600x400/191919/ff6b00?text=Lensaku';"
                    >

                    <span class="product-category">
                        ${escapeHTML(product.category || "Lainnya")}
                    </span>
                </div>

                <div class="product-body">
                    <span class="product-brand">
                        ${escapeHTML(product.brand || "")}
                    </span>

                    <h3 class="product-name">
                        ${escapeHTML(product.name)}
                    </h3>

                    <p class="product-description">
                        ${escapeHTML(product.description || "")}
                    </p>

                    <p class="product-availability">
                        ${escapeHTML(formatAvailability(product))}
                    </p>

                    <div class="product-divider"></div>

                    <div class="product-bottom">
                        <div class="product-price">
                            <small>Mulai dari</small>
                            <strong>${rupiah(product.price)}</strong>
                            <small>/ hari</small>
                        </div>

                        <button
                            class="add-cart"
                            data-add="${product.id}"
                            aria-label="Tambah ${escapeHTML(product.name)} ke keranjang"
                            title="Tambah ke keranjang"
                            ${canAdd ? "" : "disabled"}
                        >+</button>
                    </div>
                </div>
            </article>
        `;
    }).join("");
}

const categoryFilters = $("#categoryFilters");

categoryFilters?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button) return;

    state.category = button.dataset.category;

    document.querySelectorAll(".filter-btn").forEach((item) => {
        item.classList.toggle("active", item === button);
    });

    renderProducts();
});

searchInput?.addEventListener("input", () => {
    state.search = searchInput.value.trim();
    renderProducts();
});

productGrid?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-add]");
    if (!button || button.disabled) return;

    addToCart(Number(button.dataset.add));
});

// ========================================
// KERANJANG SEWA
// ========================================

function addToCart(productId) {
    const product = getProduct(productId);

    if (!product) return;

    if (state.availabilityLoading ||
        product.availableStock === null ||
        product.availableStock === undefined) {
        showToast("Tunggu sampai pengecekan stok selesai.");
        return;
    }

    const currentQuantity = state.cart[productId] || 0;

    if (currentQuantity >= product.availableStock) {
        showToast("Jumlah melebihi stok yang tersedia.");
        return;
    }

    state.cart[productId] = currentQuantity + 1;

    renderProducts();
    renderCart();

    showToast(`${product.name} ditambahkan ke keranjang.`);
}

function changeQuantity(productId, change) {
    const product = getProduct(productId);
    if (!product) return;

    const current = state.cart[productId] || 0;
    const next = current + change;

    if (change > 0) {
        if (state.availabilityLoading) {
            showToast("Tunggu sampai pengecekan stok selesai.");
            return;
        }

        if (product.availableStock == null ||
            next > product.availableStock) {
            showToast("Stok tidak mencukupi untuk jumlah tersebut.");
            return;
        }
    }

    if (next <= 0) {
        delete state.cart[productId];
    } else {
        state.cart[productId] = next;
    }

    renderProducts();
    renderCart();
}

function getSubtotal() {
    return Object.entries(state.cart).reduce(
        (total, [id, quantity]) => {
            const product = getProduct(id);

            return total +
                (product ? product.price * quantity : 0);
        },
        0
    );
}

function hasInvalidCartQuantity() {
    return Object.entries(state.cart).some(([id, quantity]) => {
        const product = getProduct(id);

        return !product ||
            product.availableStock == null ||
            quantity > product.availableStock;
    });
}

function renderCart() {
    if (!cartItems || !cartCount) return;

    const entries = Object.entries(state.cart);
    const itemCount = entries.reduce(
        (sum, [, quantity]) => sum + quantity,
        0
    );

    cartCount.textContent = itemCount;
    cartItems.innerHTML = "";

    if (entries.length === 0) {
        cartItems.innerHTML = `
            <div class="empty-cart">
                Keranjangmu masih kosong.<br>
                Pilih perlengkapan dari katalog terlebih dahulu.
            </div>
        `;
    } else {
        cartItems.innerHTML = entries.map(([id, quantity]) => {
            const product = getProduct(id);
            if (!product) return "";

            const cannotAddMore =
                state.availabilityLoading ||
                product.availableStock == null ||
                quantity >= product.availableStock;

            return `
                <article class="cart-item">
                    <img
                        src="${escapeHTML(product.image)}"
                        alt="${escapeHTML(product.name)}"
                    >

                    <div>
                        <h4>${escapeHTML(product.name)}</h4>
                        <p>${rupiah(product.price)} / hari</p>

                        <div class="quantity-controls">
                            <button
                                data-change="-1"
                                data-id="${product.id}"
                                aria-label="Kurangi jumlah"
                            >−</button>

                            <span>${quantity}</span>

                            <button
                                data-change="1"
                                data-id="${product.id}"
                                aria-label="Tambah jumlah"
                                ${cannotAddMore ? "disabled" : ""}
                            >+</button>
                        </div>

                        ${
                            product.availableStock != null &&
                            quantity > product.availableStock
                                ? `<small class="stock-warning">
                                    Jumlah melebihi stok tersedia.
                                   </small>`
                                : ""
                        }
                    </div>

                    <button
                        class="remove-item"
                        data-remove="${product.id}"
                        aria-label="Hapus ${escapeHTML(product.name)}"
                    >×</button>
                </article>
            `;
        }).join("");
    }

    const days = getRentalDays();
    const subtotal = getSubtotal();
    const invalidDates = days < 1;

    $("#rentalDuration").textContent =
        invalidDates ? "-" : `${days} hari`;

    $("#subtotal").textContent = rupiah(subtotal);

    $("#grandTotal").textContent =
        rupiah(subtotal * (days || 0));

    if (checkoutButton) {
        checkoutButton.disabled =
            entries.length === 0 ||
            state.availabilityLoading ||
            invalidDates ||
            hasInvalidCartQuantity();
    }
}

cartItems?.addEventListener("click", (event) => {
    const changeButton = event.target.closest("[data-change]");
    const removeButton = event.target.closest("[data-remove]");

    if (changeButton) {
        changeQuantity(
            Number(changeButton.dataset.id),
            Number(changeButton.dataset.change)
        );
    }

    if (removeButton) {
        delete state.cart[Number(removeButton.dataset.remove)];

        renderProducts();
        renderCart();

        showToast("Produk dihapus dari keranjang.");
    }
});

// ========================================
// TANGGAL PENYEWAAN
// ========================================

function setupDates() {
    const today = new Date();
    const tomorrow = new Date(today);

    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayISO = dateToLocalISO(today);
    const tomorrowISO = dateToLocalISO(tomorrow);

    startDateInput.min = todayISO;
    endDateInput.min = tomorrowISO;

    startDateInput.value = todayISO;
    endDateInput.value = tomorrowISO;
}

startDateInput?.addEventListener("change", async () => {
    if (!startDateInput.value) return;

    const nextDay = new Date(
        `${startDateInput.value}T00:00:00`
    );

    nextDay.setDate(nextDay.getDate() + 1);

    const minimumEnd = dateToLocalISO(nextDay);

    endDateInput.min = minimumEnd;

    if (!endDateInput.value || endDateInput.value < minimumEnd) {
        endDateInput.value = minimumEnd;
    }

    renderCart();
    await checkAvailability(true);
});

endDateInput?.addEventListener("change", async () => {
    renderCart();
    await checkAvailability(true);
});

// ========================================
// BUKA DAN TUTUP KERANJANG
// ========================================

function openCart() {
    cartModal.hidden = false;
    document.body.classList.add("modal-open");

    renderCart();
}

function closeCart() {
    cartModal.hidden = true;
    document.body.classList.remove("modal-open");
}

$("#cartFab")?.addEventListener("click", openCart);

document.querySelectorAll("[data-close]").forEach((button) => {
    button.addEventListener("click", closeCart);
});

cartModal?.addEventListener("click", (event) => {
    if (event.target === cartModal) {
        closeCart();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && cartModal && !cartModal.hidden) {
        closeCart();
    }
});

// ========================================
// CHECKOUT DAN WHATSAPP
// ========================================

checkoutButton?.addEventListener("click", async () => {
    if (state.availabilityLoading) {
        showToast("Tunggu sampai pengecekan stok selesai.");
        return;
    }

    const entries = Object.entries(state.cart);

    if (entries.length === 0) {
        showToast("Keranjang masih kosong.");
        return;
    }

    const customerName = $("#customerName").value.trim();
    const note = $("#customerNote").value.trim();
    const start = startDateInput.value;
    const end = endDateInput.value;

    if (!customerName) {
        $("#customerName").focus();
        showToast("Masukkan nama penyewa terlebih dahulu.");
        return;
    }

    if (!start || !end || end <= start) {
        showToast("Pilih tanggal sewa yang valid.");
        return;
    }

    if (!WHATSAPP_NUMBER.trim()) {
        showToast("Nomor WhatsApp belum ditentukan.");
        return;
    }

    // Periksa kembali stok tepat sebelum mengirim pesanan.
    const availabilityOK = await checkAvailability(true);

    if (!availabilityOK) {
        showToast("Stok belum dapat diverifikasi. Coba lagi.");
        return;
    }

    if (hasInvalidCartQuantity()) {
        showToast(
            "Stok berubah. Sesuaikan jumlah barang di keranjang."
        );
        return;
    }

    const items = entries.map(([id, quantity]) => ({
        productId: Number(id),
        quantity: Number(quantity)
    }));

    // Buka tab terlebih dahulu agar tidak diblokir browser.
    const whatsappWindow = window.open("about:blank", "_blank");

    if (whatsappWindow) {
        whatsappWindow.opener = null;
    }

    checkoutButton.disabled = true;

    try {
        const response = await fetch("/api/orders", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                customerName,
                startDate: start,
                endDate: end,
                note,
                items
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Pesanan gagal disimpan."
            );
        }

        const order = result.data;
        const days = Number(order.rentalDays);

        const lines = [
            "*PERMINTAAN SEWA LENSAKU*",
            "",
            `Nomor pesanan: ${order.orderId}`,
            `Nama: ${customerName}`,
            `Tanggal mulai: ${start}`,
            `Tanggal selesai: ${end}`,
            `Durasi: ${days} hari`,
            "",
            "*Daftar perlengkapan:*"
        ];

        entries.forEach(([id, quantity]) => {
            const product = getProduct(id);
            if (!product) return;

            lines.push(
                `- ${product.name} x${quantity}`,
                `  ${rupiah(product.price)} x ${quantity} x ${days} hari`
            );
        });

        lines.push(
            "",
            `Subtotal per hari: ${rupiah(order.subtotalPerDay)}`,
            `*Estimasi total: ${rupiah(order.totalEstimate)}*`,
            "",
            `Catatan: ${note || "-"}`,
            "",
            "Mohon konfirmasi ketersediaan barang dan ketentuan sewa. Terima kasih."
        );

        const whatsappURL =
            `https://wa.me/${WHATSAPP_NUMBER}?text=${
                encodeURIComponent(lines.join("\n"))
            }`;

        if (whatsappWindow && !whatsappWindow.closed) {
            whatsappWindow.location.href = whatsappURL;
        } else {
            window.open(
                whatsappURL,
                "_blank",
                "noopener,noreferrer"
            );
        }

        // Kosongkan keranjang setelah pesanan tersimpan.
        state.cart = {};

        renderProducts();
        renderCart();
        closeCart();

        showToast(`Pesanan #${order.orderId} berhasil disimpan!`);

        // Perbarui stok berdasarkan pesanan terbaru.
        await checkAvailability();

    } catch (error) {
        console.error("Checkout gagal:", error);

        if (whatsappWindow && !whatsappWindow.closed) {
            whatsappWindow.close();
        }

        showToast(error.message || "Gagal memproses pesanan.");

    } finally {
        renderCart();
    }
});

// ========================================
// MENU MOBILE DAN NAVIGASI
// ========================================

const menuToggle = $("#menuToggle");
const navLinks = $("#navLinks");

menuToggle?.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("open");

    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.textContent = isOpen ? "×" : "☰";
});

navLinks?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
        navLinks.classList.remove("open");

        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.textContent = "☰";
    });
});

document.querySelectorAll("[data-footer-category]").forEach((link) => {
    link.addEventListener("click", () => {
        const category = link.dataset.footerCategory;

        state.category = category;

        document.querySelectorAll(".filter-btn").forEach((button) => {
            button.classList.toggle(
                "active",
                button.dataset.category === category
            );
        });

        renderProducts();
    });
});

$("#contactLink")?.addEventListener("click", (event) => {
    event.preventDefault();

    if (!WHATSAPP_NUMBER.trim()) {
        showToast("Nomor WhatsApp belum dikonfigurasi.");
        return;
    }

    window.open(
        `https://wa.me/${WHATSAPP_NUMBER}`,
        "_blank",
        "noopener,noreferrer"
    );
});

// ========================================
// INISIALISASI
// ========================================

const currentYear = $("#currentYear");

if (currentYear) {
    currentYear.textContent = new Date().getFullYear();
}

setupDates();
renderCart();
loadProducts();