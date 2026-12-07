"use strict";

// ========================================
// KONFIGURASI DAN STATE
// ========================================

const WHATSAPP_NUMBER = "6283891722404";

let products = JSON.parse(localStorage.getItem("lensaku_products"));

if (!products || products.length < 40) {
    products = [
        // ================= KAMERA (10 PRODUK) =================
        {
            id: 1,
            name: "Sony ZV-E10",
            brand: "Sony",
            category: "Kamera",
            price: 250000,
            stock: 5,
            description: "Kamera mirrorless andalan kreator konten dan vlogger dengan autofokus cepat.",
            image: "images/kamera/sony zv-e10.jpg",
            specs: ["Sensor APS-C 24.2 MP", "Video 4K, Layar Fully Articulating Touchscreen", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap, Tas"]
        },
        {
            id: 2,
            name: "Canon EOS R50",
            brand: "Canon",
            category: "Kamera",
            price: 120000,
            stock: 5,
            description: "Kamera mirrorless pemula modern dengan sistem pelacakan subjek berbasis AI.",
            image: "images/kamera/canon eos r50.jpg",
            specs: ["Sensor APS-C 24.2 MP", "Dual Pixel CMOS AF II, Video 4K tanpa crop", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 3,
            name: "Sony Alpha A6400",
            brand: "Sony",
            category: "Kamera",
            price: 140000,
            stock: 4,
            description: "Kamera tangguh berbalut aloi magnesium untuk street photography dan videografi.",
            image: "images/kamera/sony alpha a6400.jpg",
            specs: ["Sensor APS-C 24.2 MP", "Video 4K 30fps, 425 titik Phase-Detection AF", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 4,
            name: "Fujifilm X-M5",
            brand: "Fujifilm",
            category: "Kamera",
            price: 175000,
            stock: 5,
            description: "Kamera ringkas berpenampilan estetik dengan fitur simulasi film khas Fujifilm.",
            image: "images/kamera/fujifilm x-m5.jpg",
            specs: ["Sensor 26.1 MP X-Trans APS-C", "Video hingga 6.2K, X-Processor 5", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 5,
            name: "Nikon Z30",
            brand: "Nikon",
            category: "Kamera",
            price: 105000,
            stock: 5,
            description: "Kamera ramah anggaran ber-grip nyaman khusus vlogging dan dokumentasi harian.",
            image: "images/kamera/nikon z30.jpg",
            specs: ["Sensor APS-C 20.9 MP", "Video 4K, Layar Putar Penuh", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 6,
            name: "Canon EOS R100",
            brand: "Canon",
            category: "Kamera",
            price: 150000,
            stock: 5,
            description: "Pilihan mirrorless RF-mount paling ekonomis untuk pelajar dan traveler.",
            image: "images/kamera/canon eos r100.jpg",
            specs: ["Sensor APS-C 24.1 MP", "DIGIC 8, Video Full HD & 4K Crop", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 7,
            name: "Canon EOS M200",
            brand: "Canon",
            category: "Kamera",
            price: 170000,
            stock: 4,
            description: "Kamera super tipis dan ringan yang sangat mudah dioperasikan pemula.",
            image: "images/kamera/canon eos m200.jpg",
            specs: ["Sensor APS-C 24.1 MP", "Layar sentuh lipat 180 derajat", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 8,
            name: "Panasonic Lumix GX9",
            brand: "Panasonic",
            category: "Kamera",
            price: 180000,
            stock: 3,
            description: "Kamera gaya retro ringkas dilengkapi stabilisasi gambar di dalam bodi (IBIS).",
            image: "images/kamera/lumix gx9.jpg",
            specs: ["Sensor Micro Four Thirds 20.3 MP", "Built-in IBIS, Viewfinder bisa ditekuk", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 9,
            name: "Fujifilm X-A7",
            brand: "Fujifilm",
            category: "Kamera",
            price: 170000,
            stock: 4,
            description: "Kamera entry-level dengan layar sentuh besar yang responsif dan warna natural.",
            image: "images/kamera/ax-7.jpg",
            specs: ["Sensor APS-C 24.2 MP", "Layar sentuh besar 3.5 inci, Video 4K", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },
        {
            id: 10,
            name: "Sony Alpha A6100",
            brand: "Sony",
            category: "Kamera",
            price: 105000,
            stock: 3,
            description: "Kamera andal dengan sistem autofokus cepat dan akurat untuk penggunaan umum.",
            image: "images/kamera/ag100.jpg",
            specs: ["Sensor APS-C 24.2 MP", "Autofokus 425 titik dengan Real-time Tracking", "Kelengkapan: Body, Lensa Kit, Baterai, Charger, Strap"]
        },

        // ================= LENSA (5 PRODUK) =================
        {
            id: 11,
            name: "Sigma 30mm f/1.4 DC DN",
            brand: "Sigma",
            category: "Lensa",
            price: 60000,
            stock: 4,
            description: "Lensa prime bukaan besar untuk efek bokeh indah dan performa minim cahaya.",
            image: "images/lensa/sigma 30mm.jpg",
            specs: ["Focal Length 30mm", "Bukaan diafragma f/1.4", "Kelengkapan: Lensa, Cap Depan/Belakang, Hood"]
        },
        {
            id: 12,
            name: "Canon RF 50mm f/1.8 STM",
            brand: "Canon",
            category: "Lensa",
            price: 50000,
            stock: 5,
            description: "Lensa ringkas berbobot ringan khusus ekosistem mirrorless Canon EOS R.",
            image: "images/lensa/canon rf50mm.jpg",
            specs: ["Focal Length 50mm", "Bukaan f/1.8, Motor STM halus", "Kelengkapan: Lensa, Cap Depan/Belakang"]
        },
        {
            id: 13,
            name: "Tamron 17-28mm f/2.8 Di III RXD",
            brand: "Tamron",
            category: "Lensa",
            price: 125000,
            stock: 3,
            description: "Lensa zoom sudut lebar konstan untuk lanskap, arsitektur, dan vlogging.",
            image: "images/lensa/tamron 17-28mm.jpg",
            specs: ["Focal Length 17-28mm", "Bukaan f/2.8 konstan, Tahan cipratan air", "Kelengkapan: Lensa, Cap Depan/Belakang, Hood"]
        },
        {
            id: 14,
            name: "Sony E 50mm f/1.8 OSS",
            brand: "Sony",
            category: "Lensa",
            price: 55000,
            stock: 4,
            description: "Lensa potret APS-C dengan penstabil gambar optik bawaan.",
            image: "images/lensa/sony e 50mm.jpg",
            specs: ["Focal Length 50mm", "Bukaan f/1.8 dengan OSS (Optical SteadyShot)", "Kelengkapan: Lensa, Cap Depan/Belakang, Hood"]
        },
        {
            id: 15,
            name: "Fujifilm Fujinon XF 35mm f/1.4 R",
            brand: "Fujifilm",
            category: "Lensa",
            price: 100000,
            stock: 3,
            description: "Lensa legendaris berkarakter optik klasik tajam dengan ring diafragma manual.",
            image: "images/lensa/fujinon xf 35mm.jpg",
            specs: ["Focal Length 35mm (setara 53mm)", "Bukaan f/1.4", "Kelengkapan: Lensa, Cap Depan/Belakang, Hood"]
        },

        // ================= VIDEO (5 PRODUK) =================
        {
            id: 16,
            name: "DJI Osmo Pocket 3",
            brand: "DJI",
            category: "Video",
            price: 125000,
            stock: 4,
            description: "Kamera saku gimbal 3-sumbu dengan sensor 1 inci dan layar putar fleksibel.",
            image: "images/video/osmo pocket 3.jpg",
            specs: ["Video 4K/120fps", "Stabilisasi mekanis 3-sumbu, Layar putar", "Kelengkapan: Unit Pocket 3, Kabel Type-C, Protective Cover"]
        },
        {
            id: 17,
            name: "Sony ZV-1",
            brand: "Sony",
            category: "Video",
            price: 110000,
            stock: 3,
            description: "Kamera compact vlogging praktis dengan lensa zoom terang dan audio jernih.",
            image: "images/video/sony zv-1.jpg",
            specs: ["Sensor 1 inci 20.1 MP", "Lensa ZEISS 24-70mm f/1.8-2.8, Video 4K HDR", "Kelengkapan: Kamera, Baterai, Kabel, Wind Screen"]
        },
        {
            id: 18,
            name: "DJI Osmo Action 4",
            brand: "DJI",
            category: "Video",
            price: 85000,
            stock: 5,
            description: "Action camera tangguh tahan air dengan performa low-light yang luar biasa.",
            image: "images/video/somo action 6.jpg",
            specs: ["Sensor 1/1.3 inci, Video 4K/120fps", "RockSteady 3.0, Tahan air hingga 18m", "Kelengkapan: Unit Kamera, Baterai, Quick-Release Mount, Kabel"]
        },
        {
            id: 19,
            name: "Insta360 Ace Pro",
            brand: "Insta360",
            category: "Video",
            price: 100000,
            stock: 3,
            description: "Action camera hasil kolaborasi optik Leica dengan kemampuan rekam video super tajam.",
            image: "images/video/insta 360 ace pro.jpg",
            specs: ["Sensor 1/1.3 inci, Rekam video hingga 8K", "Layar sentuh lipat fleksibel", "Kelengkapan: Unit Kamera, Baterai, Mount, Kabel Type-C"]
        },
        {
            id: 20,
            name: "GoPro Hero 12 Black",
            brand: "GoPro",
            category: "Video",
            price: 85000,
            stock: 4,
            description: "Action camera andal untuk aktivitas ekstrem dengan stabilisasi kelas atas.",
            image: "images/video/gopro hero 12.jpg",
            specs: ["Video HDR 5.3K dan 4K", "HyperSmooth 6.0 dengan Horizon Lock", "Kelengkapan: Unit GoPro, Baterai, Curved Mount, Kabel"]
        },

        // ================= AUDIO (5 PRODUK) =================
        {
            id: 21,
            name: "Hollyland Lark M2",
            brand: "Hollyland",
            category: "Audio",
            price: 40000,
            stock: 6,
            description: "Mic wireless sekecil kancing baju dengan peredam bising lingkungan.",
            image: "images/audio/hollyland lark m2.jpg",
            specs: ["Desain kancing ringan & tidak mencolok", "Jangkauan hingga 300m, ENC Noise Cancellation", "Kelengkapan: Transmitter, Receiver, Charging Case, Aksesoris"]
        },
        {
            id: 22,
            name: "Rode Wireless ME",
            brand: "Rode",
            category: "Audio",
            price: 50000,
            stock: 5,
            description: "Mikrofon nirkabel pintar dengan fitur GainAssist otomatis perata suara.",
            image: "images/audio/rode wireless me.jpg",
            specs: ["Transmisi 2.4 GHz Series IV", "Built-in mic di transmitter & receiver", "Kelengkapan: Transmitter, Receiver, Kabel Set, Windshield"]
        },
        {
            id: 23,
            name: "DJI Mic 2",
            brand: "DJI",
            category: "Audio",
            price: 75000,
            stock: 4,
            description: "Mic wireless kelas profesional dengan perekaman internal aman anti-pecah.",
            image: "images/audio/dji mic 2.jpg",
            specs: ["32-bit Float Internal Recording", "Layar sentuh OLED interaktif, Noise Cancelling", "Kelengkapan: Charging Case, TX, RX, Magnet Mount, Kabel"]
        },
        {
            id: 24,
            name: "Saramonic Blink 500 Pro X Q20",
            brand: "Saramonic",
            category: "Audio",
            price: 55000,
            stock: 3,
            description: "Paket mic wireless dual channel jernih untuk wawancara dua orang.",
            image: "images/audio/saramonic blink 500 pro.jpg",
            specs: ["2 Transmitter, 1 Receiver", "Layar OLED pemantau baterai & volume", "Kelengkapan: Unit Mic Lengkap, Kabel, Pouch"]
        },
        {
            id: 25,
            name: "Ulanzi AM18 U-Mic",
            brand: "Ulanzi",
            category: "Audio",
            price: 50000,
            stock: 4,
            description: "Mic wireless dual-channel terjangkau dengan penyimpanan internal untuk cadangan.",
            image: "images/audio/ulanzi am18.jpg",
            specs: ["Jangkauan hingga 100 meter", "Onboard recording & kontrol gain langsung", "Kelengkapan: Charging Case, 2 TX, 1 RX, Kabel Set"]
        },

        // ================= AKSESORIS (5 PRODUK) =================
        {
            id: 26,
            name: "DJI RS 4 Gimbal Stabilizer",
            brand: "DJI",
            category: "Aksesoris",
            price: 125000,
            stock: 3,
            description: "Stabilizer motorik 3-sumbu andal untuk kamera mirrorless dan videografi profesional.",
            image: "images/aksesoris/dji rs4 gimbal.jpg",
            specs: ["Payload muatan hingga 3 kg", "Layar sentuh OLED, Baterai hingga 14 jam", "Kelengkapan: Gimbal RS 4, Tripod Grip, Quick-Release Plate, Kabel"]
        },
        {
            id: 27,
            name: "Manfrotto MT055XPRO3 Aluminum Tripod",
            brand: "Manfrotto",
            category: "Aksesoris",
            price: 100000,
            stock: 4,
            description: "Tripod aluminium kokoh dengan kolom tengah fleksibel untuk sudut overhead.",
            image: "images/aksesoris/Manfrotto MT055XPRO3 Tripod.jpg",
            specs: ["Kapasitas beban hingga 9 kg", "Kolom tengah 90 derajat yang fleksibel", "Kelengkapan: Unit Tripod"]
        },
        {
            id: 28,
            name: "Aputure Amaran 100d S LED Light",
            brand: "Aputure",
            category: "Aksesoris",
            price: 75000,
            stock: 3,
            description: "Lampu studio continuous terang benderang untuk podcast dan wawancara.",
            image: "images/aksesoris/Aputure Amaran 100d S.jpg",
            specs: ["Daya 100W Daylight (5600K)", "Akurasi warna tinggi, Kontrol aplikasi", "Kelengkapan: Unit Lampu, Reflector, Kabel Power"]
        },
        {
            id: 29,
            name: "Aputure MC Pro RGB LED Light Panel",
            brand: "Aputure",
            category: "Aksesoris",
            price: 70000,
            stock: 4,
            description: "Lampu panel LED mini saku RGB untuk aksen warna sinematik latar belakang.",
            image: "images/aksesoris/aputure mc pro.jpg",
            specs: ["Rentang warna luas 2000K-10000K", "Bodi tahan cuaca IP65 dengan magnet internal", "Kelengkapan: Unit Lampu, Kabel USB-C, Diffuser, Pouch"]
        },
        {
            id: 30,
            name: "Nanlite PavoTube II 6C RGB LED Tube",
            brand: "Nanlite",
            category: "Aksesoris",
            price: 60000,
            stock: 5,
            description: "Lampu tabung portabel penunjang estetika video klip dan konten kreatif.",
            image: "images/aksesoris/nanlite pavotube.jpg",
            specs: ["Panjang 25 cm, Mode warna RGB & CCT", "Baterai isi ulang port USB-C", "Kelengkapan: Unit Tabung, Kabel, Wrist Strap, Pouch"]
        },

        // ================= HANDPHONE (10 PRODUK) =================
        {
            id: 31,
            name: "Samsung Galaxy S26 Ultra 5G",
            brand: "Samsung",
            category: "Handphone",
            price: 250000,
            stock: 3,
            description: "Flagship premium bertenaga AI mutakhir dengan kamera zoom profesional.",
            image: "images/handphone/samsung s26.jpg",
            specs: ["Snapdragon 8 Elite Gen 5 for Galaxy", "Kamera 200MP, Layar 6.9 inci AMOLED 120Hz", "Kelengkapan: Unit HP, S-Pen, Kabel Type-C"]
        },
        {
            id: 32,
            name: "Apple iPhone 17 Pro Max",
            brand: "Apple",
            category: "Handphone",
            price: 300000,
            stock: 2,
            description: "Pilihan utama pembuat film dan kreator konten untuk hasil video sinematik terbaik.",
            image: "images/handphone/ip 17 pro max.jpg",
            specs: ["Bodi titanium ringan, Chipset Apple terbaru", "Sistem kamera pro dengan perekaman video sinematik", "Kelengkapan: Unit iPhone, Kabel Type-C"]
        },
        {
            id: 33,
            name: "Oppo Find X9 Ultra",
            brand: "Oppo",
            category: "Handphone",
            price: 260000,
            stock: 2,
            description: "Ponsel fotografi seluler kelas atas hasil kolaborasi optik bersama Hasselblad.",
            image: "images/handphone/oppo fin x9.jpg",
            specs: ["Kamera ganda 200MP Hasselblad", "Baterai 7050 mAh dengan SuperVOOC 100W", "Kelengkapan: Unit HP, Charger 100W, Case"]
        },
        {
            id: 34,
            name: "Xiaomi 16 Ultra",
            brand: "Xiaomi",
            category: "Handphone",
            price: 230000,
            stock: 3,
            description: "Ponsel dengan sensor kamera utama 1 inci berlisensi Leica untuk hasil foto natural.",
            image: "images/handphone/xiaomi 16 ultra.jpg",
            specs: ["Sensor utama 1 inci berlisensi Leica", "Performa dapur pacu kelas atas", "Kelengkapan: Unit HP, Fast Charger, Case"]
        },
        {
            id: 35,
            name: "Vivo X200 Pro",
            brand: "Vivo",
            category: "Handphone",
            price: 200000,
            stock: 3,
            description: "Andalan fotografi konser dan malam hari berkat optik Zeiss telephoto.",
            image: "images/handphone/vivo x200 pro.jpg",
            specs: ["Sistem optik Zeiss & Chip pencitraan khusus", "Layar lengkung AMOLED tajam", "Kelengkapan: Unit HP, Charger, Case"]
        },
        {
            id: 36,
            name: "Google Pixel 10 Pro",
            brand: "Google",
            category: "Handphone",
            price: 200000,
            stock: 3,
            description: "Ponsel pintar dengan integrasi kecerdasan buatan Google untuk edit foto instan.",
            image: "images/handphone/pixel 10 pro.jpg",
            specs: ["Google Tensor generasi baru", "Pemrosesan foto komputasi AI otomatis", "Kelengkapan: Unit HP, Kabel USB-C"]
        },
        {
            id: 37,
            name: "OnePlus 14",
            brand: "OnePlus",
            category: "Handphone",
            price: 180000,
            stock: 3,
            description: "Ponsel berperforma tinggi untuk multitasking lancar dan pengisian daya kilat.",
            image: "images/handphone/oneplus 14.jpg",
            specs: ["Performa tanpa kompromi", "Layar responsif tinggi & fast charging", "Kelengkapan: Unit HP, Charger, Case"]
        },
        {
            id: 38,
            name: "Huawei Mate 80 Pro",
            brand: "Huawei",
            category: "Handphone",
            price: 210000,
            stock: 2,
            description: "Ponsel tangguh berteknologi pencitraan XMAGE untuk penggunaan lapangan.",
            image: "images/handphone/mate 80 pro.jpg",
            specs: ["Teknologi pencitraan XMAGE", "Durabilitas bodi tinggi", "Kelengkapan: Unit HP, Charger, Case"]
        },
        {
            id: 39,
            name: "Sony Xperia 1 VII",
            brand: "Sony",
            category: "Handphone",
            price: 220000,
            stock: 2,
            description: "Ponsel impian videografer dengan kontrol manual kamera profesional ala seri Alpha.",
            image: "images/handphone/xperia 1.jpg",
            specs: ["Layar 4K HDR rasio sinematik 21:9", "Aplikasi Photo Pro & Video Pro", "Kelengkapan: Unit HP, Kabel Data"]
        },
        {
            id: 40,
            name: "Asus ROG Phone 10",
            brand: "Asus",
            category: "Handphone",
            price: 190000,
            stock: 3,
            description: "Ponsel gaming monster dengan performa stabil dan sistem pendingin canggih.",
            image: "images/handphone/rog phone 10.jpg",
            specs: ["Layar AMOLED 165Hz ultra-halus", "AirTriggers & sistem pendingin eksternal", "Kelengkapan: Unit HP, Cooler Fan, Charger, Case"]
        }
    ];

    localStorage.setItem("lensaku_products", JSON.stringify(products));
}

let toastTimer;

const state = {
    category: "Semua",
    search: "",
    cart: JSON.parse(localStorage.getItem("lensaku_cart")) || {} 
};

function saveCart() {
    localStorage.setItem("lensaku_cart", JSON.stringify(state.cart));
}

// ELEMEN HTML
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
const historyModal = $("#historyModal");
const historyNavBtn = $("#historyNavBtn");
const historyItemsList = $("#historyItemsList");
const navLinks = $("#navLinks");

// UTILITAS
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
    return `Tersedia ${product.stock} unit`;
}

// MEMUAT PRODUK
function loadProducts() {
    const savedProducts = JSON.parse(localStorage.getItem("lensaku_products"));
    if (savedProducts) {
        products = savedProducts;
    }

    checkExpiredRentals();
    renderProducts();
    renderCart();
}

// RIWAYAT PENYEWAAN
function renderHistory() {
    if (!historyItemsList) return;

    const orderHistory = JSON.parse(localStorage.getItem("lensaku_history")) || [];

    if (orderHistory.length === 0) {
        historyItemsList.innerHTML = `
            <div class="empty-cart">
                Belum ada riwayat penyewaan di perangkat ini.
            </div>
        `;
        return;
    }

    historyItemsList.innerHTML = orderHistory.map(order => `
        <div style="padding: 16px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface-2); margin-bottom: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">
                <strong style="font-size: 13px; color: var(--text);">Pesanan #${order.orderId}</strong>
                <span style="color: var(--muted); font-size: 11px;">${order.createdAt || order.date || '-'}</span>
            </div>
            <div style="font-size: 11px; color: var(--muted); margin-bottom: 8px;">
                <div>Periode: <span style="color: var(--text);">${order.startDate} s/d ${order.endDate}</span> (${order.days} hari)</div>
            </div>
            <div style="font-size: 11px; margin-bottom: 10px;">
                <div style="color: var(--muted); margin-bottom: 4px;">Perlengkapan:</div>
                <ul style="padding-left: 15px; color: #eee;">
                    ${order.items.map(i => `<li>${i.name} (x${i.quantity})</li>`).join("")}
                </ul>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: bold; border-top: 1px solid var(--border); padding-top: 8px;">
                <span style="color: var(--muted);">Total Estimasi:</span>
                <span style="color: var(--orange); font-size: 14px;">${rupiah(order.total)}</span>
            </div>
        </div>
    `).join("");
}

function openHistory() {
    if (historyModal) {
        historyModal.hidden = false;
        document.body.classList.add("modal-open");
        renderHistory();
    }
}

function closeHistory() {
    if (historyModal) {
        historyModal.hidden = true;
        document.body.classList.remove("modal-open");
    }
}

historyNavBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    openHistory();
    navLinks?.classList.remove("open");
});

historyModal?.addEventListener("click", (event) => {
    if (event.target === historyModal) {
        closeHistory();
    }
});

// KATALOG DAN FILTER PRODUK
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

        return matchesCategory && searchableText.includes(keyword);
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
        return `
            <article class="product-card">
                <div class="product-image-wrap">
                    <img
                        class="product-image"
                        src="${escapeHTML(product.image)}"
                        alt="${escapeHTML(product.name)}"
                        loading="lazy"
                        onerror="this.onerror=null;this.src='https://placehold.co/600x400/191919/0066ff?text=Lensaku';"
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
    if (!button) return;

    addToCart(Number(button.dataset.add));
});

// KERANJANG SEWA
function addToCart(productId) {
    const product = getProduct(productId);
    if (!product) return;

    const currentQuantity = state.cart[productId] || 0;

    if (currentQuantity >= product.stock) {
        showToast("Jumlah melebihi stok yang tersedia.");
        return;
    }

    state.cart[productId] = currentQuantity + 1;
    saveCart();

    renderProducts();
    renderCart();

    showToast(`${product.name} ditambahkan ke keranjang.`);
}

function changeQuantity(productId, change) {
    const product = getProduct(productId);
    if (!product) return;

    const current = state.cart[productId] || 0;
    const next = current + change;

    if (change > 0 && next > product.stock) {
        showToast("Stok tidak mencukupi untuk jumlah tersebut.");
        return;
    }

    if (next <= 0) {
        delete state.cart[productId];
    } else {
        state.cart[productId] = next;
    }

    saveCart();

    renderProducts();
    renderCart();
}

function getSubtotal() {
    return Object.entries(state.cart).reduce(
        (total, [id, quantity]) => {
            const product = getProduct(id);
            return total + (product ? product.price * quantity : 0);
        },
        0
    );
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

            const cannotAddMore = quantity >= product.stock;

            return `
                <article class="cart-item">
                    <img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}">
                    <div>
                        <h4>${escapeHTML(product.name)}</h4>
                        <p>${rupiah(product.price)} / hari</p>

                        <div class="quantity-controls">
                            <button data-change="-1" data-id="${product.id}" aria-label="Kurangi jumlah">−</button>
                            <span>${quantity}</span>
                            <button data-change="1" data-id="${product.id}" aria-label="Tambah jumlah" ${cannotAddMore ? "disabled" : ""}>+</button>
                        </div>
                    </div>
                    <button class="remove-item" data-remove="${product.id}" aria-label="Hapus ${escapeHTML(product.name)}">×</button>
                </article>
            `;
        }).join("");
    }

    const days = getRentalDays();
    const subtotal = getSubtotal();
    const invalidDates = days < 1;

    $("#rentalDuration").textContent = invalidDates ? "-" : `${days} hari`;
    $("#subtotal").textContent = rupiah(subtotal);
    $("#grandTotal").textContent = rupiah(subtotal * (days || 0));

    if (checkoutButton) {
        checkoutButton.disabled = entries.length === 0 || invalidDates;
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
        saveCart();
        renderProducts();
        renderCart();
        showToast("Produk dihapus dari keranjang.");
    }
});

// TANGGAL PENYEWAAN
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

startDateInput?.addEventListener("change", () => {
    if (!startDateInput.value) return;

    const nextDay = new Date(`${startDateInput.value}T00:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    const minimumEnd = dateToLocalISO(nextDay);

    endDateInput.min = minimumEnd;

    if (!endDateInput.value || endDateInput.value < minimumEnd) {
        endDateInput.value = minimumEnd;
    }

    renderCart();
});

endDateInput?.addEventListener("change", () => {
    renderCart();
});

// BUKA DAN TUTUP KERANJANG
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

cartModal?.addEventListener("click", (event) => {
    if (event.target === cartModal) {
        closeCart();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && cartModal && !cartModal.hidden) {
        closeCart();
    }
    if (event.key === "Escape" && historyModal && !historyModal.hidden) {
        closeHistory();
    }
});

// CHECKOUT DAN WHATSAPP
checkoutButton?.addEventListener("click", () => {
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

    const days = getRentalDays();
    const subtotalPerDay = getSubtotal();
    const grandTotal = subtotalPerDay * days;
    const randomOrderNumber = Math.floor(1000 + Math.random() * 9000);

    const cartItemsData = entries.map(([id, quantity]) => {
        const product = getProduct(id);
        return {
            id: Number(id),
            name: product ? product.name : "Produk",
            price: product ? product.price : 0,
            quantity: Number(quantity)
        };
    });

    const lines = [
        "*PERMINTAAN SEWA LENSAKU*",
        "",
        `Nomor pesanan: #${randomOrderNumber}`,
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
        `Subtotal per hari: ${rupiah(subtotalPerDay)}`,
        `*Estimasi total: ${rupiah(grandTotal)}*`,
        "",
        `Catatan: ${note || "-"}`,
        "",
        "Mohon konfirmasi ketersediaan barang dan ketentuan sewa. Terima kasih."
    );

    const whatsappURL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;

    const newOrder = {
        orderId: randomOrderNumber,
        customerName: customerName,
        startDate: start,
        endDate: end,
        days: days,
        items: cartItemsData,
        total: grandTotal,
        status: "pending", 
        createdAt: new Date().toLocaleDateString("id-ID")
    };

    let orderHistory = JSON.parse(localStorage.getItem("lensaku_history")) || [];
    orderHistory.unshift(newOrder);
    if (orderHistory.length > 20) orderHistory.pop();
    localStorage.setItem("lensaku_history", JSON.stringify(orderHistory));

    window.open(whatsappURL, "_blank", "noopener,noreferrer");

    state.cart = {};
    saveCart();

    document.getElementById("customerName").value = "";
    document.getElementById("customerNote").value = "";
    setupDates();

    renderProducts();
    renderCart();
    closeCart();

    showToast("Pesanan berhasil dibuat, mengalihkan ke WhatsApp...");
});

document.addEventListener("click", (event) => {
    if (navLinks.classList.contains("open") && 
        !navLinks.contains(event.target) && 
        !menuToggle.contains(event.target)) {
        
        navLinks.classList.remove("open");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.textContent = "☰";
    }
});

navLinks?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
        navLinks.classList.remove("open");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.textContent = "MENU";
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
    window.open(`https://wa.me/${WHATSAPP_NUMBER}`, "_blank", "noopener,noreferrer");
});

// INISIALISASI
const currentYear = $("#currentYear");
if (currentYear) {
    currentYear.textContent = new Date().getFullYear();
}

function checkExpiredRentals() {
    const activeRentals = JSON.parse(localStorage.getItem("lensaku_active_rentals")) || [];
    let orderHistory = JSON.parse(localStorage.getItem("lensaku_history")) || [];
    const today = dateToLocalISO(new Date());
    let dataChanged = false;

    const remainingRentals = activeRentals.filter(rental => {
        if (rental.endDate < today) {
            rental.items.forEach(item => {
                const product = getProduct(item.id);
                if (product) {
                    product.stock += item.quantity;
                }
            });
            
            const targetOrder = orderHistory.find(o => o.orderId === rental.orderId);
            if (targetOrder) targetOrder.status = "completed";
            
            dataChanged = true;
            return false; 
        }
        return true; 
    });

    if (dataChanged) {
        localStorage.setItem("lensaku_active_rentals", JSON.stringify(remainingRentals));
        localStorage.setItem("lensaku_history", JSON.stringify(orderHistory));
        localStorage.setItem("lensaku_products", JSON.stringify(products));
    }
}

setupDates();
loadProducts();

// DETAIL PRODUK (MODAL)
const productDetailModal = $("#productDetailModal");
const detailProductImage = $("#detailProductImage");
const detailProductBrand = $("#detailProductBrand");
const detailProductName = $("#detailProductName");
const detailProductCategory = $("#detailProductCategory");
const detailProductPrice = $("#detailProductPrice");
const detailProductDescription = $("#detailProductDescription");
const detailProductStock = $("#detailProductStock");
const detailAddToCartBtn = $("#detailAddToCartBtn");

let activeDetailProductId = null;

function openProductDetail(productId) {
    const product = getProduct(productId);
    if (!product) return;

    activeDetailProductId = product.id;

    detailProductImage.src = product.image;
    detailProductBrand.textContent = (product.brand || "").toUpperCase();
    detailProductName.textContent = product.name;
    detailProductCategory.textContent = product.category || "Lainnya";
    detailProductPrice.textContent = `${rupiah(product.price)} / hari`;
    detailProductDescription.textContent = product.description || "Tidak ada deskripsi.";
    detailProductStock.textContent = formatAvailability(product);

    const specsContainer = $("#detailProductSpecs");
    if (specsContainer) {
        const specsList = product.specs || [
            "Kondisi fisik: Mulus 98% (Normal & Siap Pakai)",
            "Kelengkapan: Unit, Baterai Original, & Charger",
            "Garansi fungsi 1x24 jam setelah barang diterima"
        ];
        specsContainer.innerHTML = specsList.map(spec => `<li>${spec}</li>`).join("");
    }

    productDetailModal.hidden = false;
    document.body.classList.add("modal-open");
}

function closeProductDetail() {
    productDetailModal.hidden = true;
    document.body.classList.remove("modal-open");
    activeDetailProductId = null;
}

productGrid?.addEventListener("click", (event) => {
    const addButton = event.target.closest("[data-add]");
    if (addButton) return;

    const card = event.target.closest(".product-card");
    if (!card) return;

    const addBtnInside = card.querySelector("[data-add]");
    if (addBtnInside) {
        openProductDetail(Number(addBtnInside.dataset.add));
    }
});

detailAddToCartBtn?.addEventListener("click", () => {
    if (activeDetailProductId !== null) {
        addToCart(activeDetailProductId);
        closeProductDetail();
    }
});

productDetailModal?.addEventListener("click", (event) => {
    if (event.target === productDetailModal) {
        closeProductDetail();
    }
});

document.querySelectorAll("[data-close]").forEach((button) => {
    button.addEventListener("click", () => {
        closeCart();
        closeHistory();
        closeProductDetail();
    });
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && productDetailModal && !productDetailModal.hidden) {
        closeProductDetail();
    }
});

window.addEventListener("scroll", () => {
    let current = "";
    const sections = document.querySelectorAll("section[id]");

    sections.forEach((section) => {
        const sectionTop = section.offsetTop;
        if (scrollY >= sectionTop - 100) { 
            current = section.getAttribute("id");
        }
    });

    document.querySelectorAll(".nav-link").forEach((link) => {
        link.classList.remove("active");
        if (link.getAttribute("href") === `#${current}`) {
            link.classList.add("active");
        }
    });
});