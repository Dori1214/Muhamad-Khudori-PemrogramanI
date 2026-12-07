#11DATA LOADING
# 1. Mengimpor library (alat bantu)
import pandas as pd           # Untuk mengolah data dalam bentuk tabel
import seaborn as sns         # Untuk membuat visualisasi/grafik yang cantik
import numpy as np            # Untuk operasi matematika tingkat lanjut
import matplotlib.pyplot as plt # Dasar untuk membuat grafik
import scipy.stats as stats   # Untuk melakukan uji statistik

# Membuka file CSV dan menyimpannya ke dalam variabel 'df' (singkatan dari DataFrame)
df = pd.read_csv("synthetic_food_delivery_transactions.csv")




#22DATA WRANGLING
#2.1Data Gathering
# 3. Menampilkan hasil ke layar
# Print memberi perintah kepada komputer untuk menulis teks ke layar
print("\n--- 5 Baris Pertama ---")

# df.head() adalah fungsi khusus untuk mengambil 5 baris teratas dari data
print(df.head())

# Menampilkan informasi ringkas mengenai struktur dataset
print("\n--- Ringkasan Struktur Data ---")
df.info()

#untuk mengetahui jumlah baris dan colum
df.shape

#2.2Data Assessing
# Check missing values
missing_values = df.isna().sum()
print(missing_values)

# df.duplicated() : Mengecek setiap baris, apakah ada baris yang sama persis (duplikat)
# .sum()        : Menjumlahkan berapa banyak baris yang terdeteksi sebagai duplikat (True)

num_duplicates = df.duplicated().sum()
print(f"Jumlah baris duplikat: {num_duplicates}")

# df.describe() : Memberikan ringkasan statistik deskriptif untuk kolom numerik (seperti count, mean, std, min, max, dll.)
# Ini sangat membantu untuk melihat distribusi data dan mendeteksi apakah ada nilai yang tidak masuk akal (outlier).
print(df.describe())

# Describe all columns including categorical ones
description = df.describe(include='all')
print(description)

#2.3Data Cleaning
# 1. Daftar nama kolom yang berisi data tanggal
date_columns = [
    "order_timestamp", 
    "delivery_timestamp"
]

# 2. Melakukan perulangan (looping) untuk setiap kolom di atas
for col in date_columns:
    # 3. pd.to_datetime() mengubah teks (contoh: "2023-01-01") menjadi objek datetime Python
    df[col] = pd.to_datetime(df[col])

# 4. Mengecek kembali struktur data untuk memastikan tipe data kolom sudah berubah
df.info()

# 1. Menghitung Q1 (kuartil bawah/persentil ke-25) dan Q3 (kuartil atas/persentil ke-75)
Q1 = df["total_amount"].quantile(0.25)
Q3 = df["total_amount"].quantile(0.75)

# 2. Menghitung IQR (selisih antara Q3 dan Q1) untuk menentukan rentang data normal
IQR = Q3 - Q1

# 3. Menentukan batas bawah dan batas atas
# Nilai di bawah lower_bound atau di atas upper_bound akan dianggap sebagai outlier
lower_bound = Q1 - 1.5 * IQR
upper_bound = Q3 + 1.5 * IQR

# 4. Menyaring data: mengambil semua baris yang nilai "Sales"-nya di luar rentang normal
outliers_sales = df[(df["total_amount"] < lower_bound) | (df["total_amount"] > upper_bound)]

# 5. Melihat ada berapa banyak data yang terdeteksi sebagai outlier
outliers_sales.shape

# Memberikan ringkasan statistik untuk kolom 'total_amount'
# Ini akan membantu Anda melihat rata-rata pengeluaran pelanggan, 
# nilai transaksi terkecil, dan nilai transaksi terbesar.
df["total_amount"].describe()

Q1 = df["tip"].quantile(0.25)
Q3 = df["tip"].quantile(0.75)
IQR = Q3 - Q1

lower_bound = Q1 - 1.5 * IQR
upper_bound = Q3 + 1.5 * IQR

outliers_profit = df[(df["tip"] < lower_bound) |
                              (df["tip"] > upper_bound)]

outliers_profit.shape

df["tip"].describe()

# df['menu_item_category']    : Memilih kolom yang bernama 'menu_item_category'
# .value_counts()   : Menghitung berapa kali setiap nilai unik muncul dalam kolom tersebut
#                    dan mengurutkannya dari yang terbanyak ke yang tersedikit secara default.

df['menu_item_category'].value_counts()
df['restaurant_cuisine'].value_counts()
df['customer_loyalty_tier'].value_counts()

#33EDA
# --- LIBRARI DASAR ---
import matplotlib.pyplot as plt # Library untuk membuat grafik
import seaborn as sns           # Library untuk membuat grafik yang lebih menarik dan informatif

# Mengatur tema tampilan grafik agar terlihat bersih (whitegrid)
sns.set_theme(style="whitegrid")

# --- 1. ANALISIS GEOGRAFIS (CITY PERFORMANCE) ---
# Tujuan: Mengetahui kota mana yang paling banyak menghasilkan keuntungan
# Kita kelompokkan (groupby) data berdasarkan kota, lalu jumlahkan total profitnya
plt.figure(figsize=(10, 6))
city_profit = df.groupby('restaurant_city')['profit'].sum().sort_values(ascending=False).reset_index()

# Membuat Barplot (Grafik Batang)
# Kita taruh 'profit' di sumbu X dan 'restaurant_city' di sumbu Y agar nama kota mudah dibaca
sns.barplot(x='profit', y='restaurant_city', data=city_profit, palette='viridis')
plt.title('Total Profit per Kota') # Judul grafik
plt.xlabel('Total Profit (USD)')    # Label sumbu X
plt.ylabel('Kota')                  # Label sumbu Y
plt.show() # Menampilkan grafik

# --- 2. ANALISIS PRODUK (MENU POPULARITY) ---
# Tujuan: Mengetahui kategori makanan apa yang paling sering dipesan
plt.figure(figsize=(10, 6))

# Countplot menghitung jumlah kemunculan setiap kategori secara otomatis
# Kita urutkan berdasarkan kategori yang paling banyak muncul (value_counts)
sns.countplot(y='menu_item_category', data=df, 
              order=df['menu_item_category'].value_counts().index, 
              palette='magma')

plt.title('Kategori Makanan Terpopuler')
plt.xlabel('Jumlah Transaksi')
plt.ylabel('Kategori Menu')
plt.show()

# --- 3. ANALISIS KORELASI (RATING VS PROFIT) ---
# Tujuan: Apakah restoran dengan rating tinggi selalu memberikan profit tinggi?
# Scatterplot digunakan untuk melihat hubungan antara dua variabel numerik
plt.figure(figsize=(8, 6))

# 'alpha=0.5' membuat titik terlihat transparan (untuk menghindari tumpang tindih data)
sns.scatterplot(x='restaurant_rating', y='profit', data=df, alpha=0.5)

plt.title('Hubungan Rating Restoran dengan Profit')
plt.xlabel('Rating Restoran')
plt.ylabel('Profit (USD)')
plt.show()

# --- 4. ANALISIS DURASI PENGIRIMAN (LOGISTIK) ---
# Tujuan: Melihat seberapa sering keterlambatan terjadi (Durasi Aktual - Estimasi)
# Membuat kolom selisih durasi
df['delay'] = df['delivery_duration_actual'] - df['delivery_duration_estimated']

plt.figure(figsize=(8, 5))
# Histogram untuk melihat distribusi keterlambatan
sns.histplot(df['delay'].dropna(), kde=True, color='red') # kde=True untuk menambah garis lengkung distribusi
plt.title('Distribusi Keterlambatan Pengiriman (Dalam Menit)')
plt.xlabel('Menit Keterlambatan')
plt.ylabel('Frekuensi')
plt.show()