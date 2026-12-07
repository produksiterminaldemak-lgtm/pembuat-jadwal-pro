# 📅 Pembuat Jadwal 4.0 (Google Sheets + Apps Script)

Aplikasi manajemen jadwal kerja pegawai, rekapitulasi jam kerja, pemeriksaan log mesin absensi biometrik (lintas hari & lintas bulan), cetak dokumen A4 resmi, dan pembuatan surat/formulir cuti berbasis **Google Sheets** dan **Google Apps Script**.

Dirancang agar mudah dipakai oleh pegawai nonteknis dengan tampilan dashboard bergaya SIMPEG.

---

## ✨ Fitur Utama

1. **Dashboard `🏠 Beranda` & Pengaturan Terpusat**
   - Menggabungkan pengaturan bulanan, identitas penanda tangan, ringkasan KPI pegawai aktif, panduan 5 langkah, navigasi antar-sheet, dan kamus kode jadwal.
2. **Generate Jadwal Otomatis (`📋 1. Buat / Perbarui Jadwal`)**
   - Dialog 1-klik untuk memilih Bulan, Tahun, dan Tanggal Penetapan.
   - Rotasi regu lapangan dihitung otomatis dari sheet **`Jangkar`** dan **`Pola_Siklus`** (tidak perlu cek manual bulan sebelumnya).
   - Mendukung hari libur nasional & cuti bersama dari sheet **`Jadwal_Libur`**.
   - Perubahan manual di lembar kerja (`WFH`, `DL`, `CT`, `SK`, `SKC`, tukar shift) otomatis tervalidasi dan diwarnai.
3. **Dokumen Cetak Jadwal A4 Landscape (`🖨️ 2. Cetak Jadwal A4 (PDF)`)**
   - Menghasilkan berkas `.html` siap cetak PDF A4 Landscape (mendukung mode 1 halaman atau 2 halaman).
4. **Rekap Hari & Jam Kerja + Cek Absensi Mesin (`📊 3. Rekap Hari & Jam Kerja`)**
   - Menghitung total hari masuk, jam kerja efektif, dan rata-rata jam per minggu.
   - **Upload Log Mesin Absensi (`.txt`)**:
     - Menggunakan algoritma *Shift-Anchored Dynamic Window* yang **tahan lintas hari** (misal Shift Malam `23.00–07.00` yang pulang pukul `07.01` keesokan harinya) dan **lintas akhir bulan** (tgl 30/31 ke tgl 1).
     - Tanpa toleransi keterlambatan (`0 menit`), menghitung akumulasi menit **Lambat Datang** dan **Pulang Cepat**, serta jumlah hari **Lupa Absen Datang**, **Lupa Absen Pulang**, dan **Tidak Hadir**.
     - Menampilkan **Matriks Kalender Absensi** di bawah sheet `Rekap-YYYY-MM` dengan simbol (`✓`, `T25`, `PC25`, `?D`, `?P`, `!`, `-`) dan detail jam Masuk/Pulang di **Note sel**.
     - **Bisa diedit manual** di sheet `Rekap-YYYY-MM` (misalnya ubah `!` menjadi `✓` saat pemadaman listrik/mesin rusak); cetakan PDF otomatis mengikuti isi matriks terbaru.
5. **Cetak Rekapitulasi Kehadiran A4 (`🖨️ 4. Cetak Rekap A4 (PDF)`)**
   - Mengisi otomatis kolom keterlambatan (menit), pulang cepat (menit), lupa absen (hari), sakit, cuti, dan keterangan Dinas Luar.
   - Dilengkapi logika anti-tanda-tangan-sendirian (otomatis membawa minimal 3 pegawai terbawah ke halaman berikutnya bila tidak muat 1 halaman, tanpa mengecilkan huruf).
6. **Cetak Daftar Kehadiran Personil per Orang (`🖨️ 5. Daftar Kehadiran Personil A4 (PDF)`)**
   - **1 Personil = 1 Halaman A4 Portrait** lengkap dengan **Kop Surat Resmi**, identitas (`NIP` untuk PNS, `NIPPP` untuk PPPK/PPPK PW), dan tabel harian tanggal 1 s.d. akhir bulan.
7. **Formulir & Surat Cuti Otomatis (`📝 6. Buat Formulir & Surat Cuti`)**
   - Menghitung hari kerja cuti otomatis dan membuat Nota Dinas, Permohonan, serta Persetujuan Cuti dari template Google Docs.

---

## 📁 Struktur Proyek

- `00_Konstanta.js` — Konstanta global, ID aset Drive (`ID_LOGO_REKAP`, `ID_KOP_PERSONIL`), dan data awal (*seed*) sheet referensi.
- `01_Menu.js` — Menu kustom `📅 Jadwal v4` dan dialog panduan pemula.
- `02_Config.js` — Pembacaan konfigurasi berbasis `key` pada sheet `🏠 Beranda`.
- `03_KamusKode.js` – `12_Format.js` — Kamus kode shift/pelapis, pembacaan pegawai, pola siklus, builder jadwal, integritas struktur, dan validasi format.
- `13_Rekap.js` — Perhitungan dan pembuatan sheet `Rekap-YYYY-MM`.
- `14_Cek_Absensi.js` — Parser log mesin `.txt`, evaluasi lintas hari, dan matriks kalender absensi.
- `15_Util.js` — Utilitas umum, cache eksekusi, dan dialog cetak bersama.
- `16_Ekspor.js` — Ekspor JSONL untuk Google Calendar.
- `17_Cetak_Html.js`, `18_Cetak_Rekap_Html.js`, `21_Cetak_Kehadiran_Personil.js` — Generator dokumen cetak A4 HTML/PDF.
- `20_Formulir_Cuti.js` — Generator formulir & nota dinas cuti.
- `90_Setup.js` — Inisialisasi sheet referensi, *Preflight check*, dan trigger `onEdit`.
- `*.html` — Template dialog UI & stylesheet cetak.
- `assets/kop_surat.png` — Lampiran gambar Kop Surat Resmi (`1006 × 174 px`).

---

## 🚀 Panduan Instalasi (Dari Nol untuk Pengguna Baru)

### Langkah 1 — Siapkan Google Spreadsheet
1. Buat Google Spreadsheet baru di Google Drive Anda (atau duplikasi template spreadsheet jika sudah ada).
2. Buka **Ekstensi → Apps Script** untuk membuka editor Apps Script yang terikat dengan spreadsheet tersebut.

### Langkah 2 — Upload Lampiran Kop Surat & Logo ke Google Drive
1. Upload file **`assets/kop_surat.png`** (tersedia di repositori ini) ke Google Drive Anda.
2. Upload juga file **Logo Instansi** (jika memakai cetak rekap berlogo) ke Google Drive Anda.
3. Klik kanan masing-masing file di Drive → **Bagikan (Share)** → pastikan akun pembuat jadwal memiliki akses (minimal *Viewer*), lalu salin **File ID**-nya dari URL:
   ```text
   https://drive.google.com/file/d/<FILE_ID_DI_SINI>/view
   ```
4. Buka file **`00_Konstanta.js`** di kode proyek, lalu sesuaikan 2 konstanta berikut dengan ID milik Anda:
   ```javascript
   const ID_LOGO_REKAP   = 'ID_FILE_LOGO_DRIVE_ANDA';
   const ID_KOP_PERSONIL = 'ID_FILE_KOP_SURAT_DRIVE_ANDA';
   ```

### Langkah 3 — Pasang Kode Apps Script ke Spreadsheet

#### Cara A: Menggunakan `clasp` (Direkomendasikan)
1. Pastikan **Node.js** sudah terpasang, lalu install `clasp`:
   ```bash
   npm install -g @google/clasp
   clasp login
   ```
2. Aktifkan **Google Apps Script API** di https://script.google.com/home/usersettings (`ON`).
3. Clone repo ini, salin `.clasp.json.example` menjadi `.clasp.json`, lalu isi `scriptId` dari **Setelan Proyek (⚙️)** di editor Apps Script spreadsheet Anda:
   ```bash
   cp .clasp.json.example .clasp.json
   # Edit .clasp.json dan masukkan scriptId Anda
   clasp push
   ```

#### Cara B: Copy-Paste Manual
Salin seluruh file `.js` (sebagai `.gs`) dan `.html` serta `appsscript.json` ke dalam editor **Apps Script** di browser, lalu simpan.

### Langkah 4 — Setup Sheet Otomatis
1. **Refresh** halaman Google Spreadsheet Anda; menu **`📅 Jadwal v4`** akan muncul di bilah menu atas.
2. Klik **`📅 Jadwal v4 → 🔧 Alat Lanjutan (Admin) → Pasang Sheet Referensi`**.
   - Sistem akan membuatkan sheet master secara otomatis (`Kode_Shift`, `Kode_Pelapis`, `Jenis_Pegawai`, `Pola_Siklus`, `Jangkar`, `Regu_Mapping`, `Jadwal_Libur`, `Pejabat_Cuti`).
3. Pastikan sheet pengaturan utama bernama **`🏠 Beranda`** (atau sesuai nilai `SHEET.CONFIG` di `00_Konstanta.js`) dan berisi kolom `key`, `value`, `keterangan`.

### Langkah 5 — Konfigurasi Awal (`🏠 Beranda` & Master Data)
1. **Pengaturan Bulanan & Identitas (`🏠 Beranda`)**:
   - Isi `bulan`, `tahun`, `ditetapkan_tgl`, `tanggal_rekap`, `nama_wasatpel`, `nip_wasatpel`, `jabatan_penandatangan`, `lokasi_tugas`, `unit_kerja`.
   - *(Opsional untuk fitur Cuti)*: Buat salinan template Google Docs untuk Nota Dinas, Permohonan, dan Persetujuan Cuti serta folder Arsip di Drive, lalu masukkan ID-nya ke `id_template_nota`, `id_template_permohonan`, `id_template_persetujuan`, dan `id_folder_arsip`.
2. **Data Pegawai (`Regu_Mapping`)**:
   - Isi data pegawai (`Nama`, `Kategori` = `Admin` / `Regu A`–`D`, centang `Ketua` tepat 1 per regu, centang `Aktif`, `Jenis` = `PNS` / `PPPK` / `PPPK PW`, `NIP`, `Jabatan`, `Golongan`, `TMT Kerja`, `Tanggal Lahir`, `Jenis Kelamin`, `Telp`, `Alamat`).
   - Kolom `ID` bersifat opsional (jika kosong otomatis memakai `NIP`).
3. **Hari Libur (`Jadwal_Libur`)**:
   - Isi daftar tanggal merah `Libur Nasional` dan `Cuti Bersama`.
4. **Pejabat Cuti (`Pejabat_Cuti`)**:
   - Isi pemetaan `Jabatan Pegawai` + `Jenis Pegawai` (`PNS`, `PPPK`, `PPPK PW`, atau `SEMUA`) beserta atasan langsung dan pejabat berwenangnya.
5. **Uji Kesiapan**:
   - Jalankan **`📅 Jadwal v4 → 🔍 Cek Kesiapan Data (Preflight)`** hingga seluruh pemeriksaan berstatus hijau/siap.

---

## 📖 Alur Penggunaan Bulanan

1. **Buat Jadwal**: Klik **`📅 Jadwal v4 → 📋 1. Buat / Perbarui Jadwal`**, pilih Bulan & Tahun → klik **Buat**.
2. **Edit Manual (jika ada)**: Ketik/pilih langsung `WFH`, `DL` *(tambahkan Note lokasi di sel)*, `CT`, `SK`, `SKC`, atau tukar shift di sheet `Jadwal-YYYY-MM`.
3. **Cetak Jadwal**: Klik **`🖨️ 2. Cetak Jadwal A4 (PDF)`** → *Simpan sebagai HTML* → buka di Chrome → `Ctrl+P`/`Cmd+P` (**Landscape, A4, Background graphics ON**).
4. **Rekap & Cek Mesin Absensi**: Klik **`📊 3. Rekap Hari & Jam Kerja`**, unggah file `.txt` unduhan mesin absensi *(sertakan tanggal 1 bulan berikutnya agar pulang Shift Malam akhir bulan terbaca)*.
   - Jika ada pemadaman listrik/mesin rusak, edit langsung sel pada **Matriks Absensi** di sheet `Rekap-YYYY-MM` (misal ubah `!` menjadi `✓`).
5. **Cetak Rekap & Kehadiran Per Orang**:
   - **`🖨️ 4. Cetak Rekap A4 (PDF)`** untuk rekapitulasi gabungan (Landscape).
   - **`🖨️ 5. Daftar Kehadiran Personil A4 (PDF)`** untuk rincian per personil ber-Kop Surat Resmi (Portrait, 1 halaman per orang).

---

## 🔄 Panduan Mutasi, Pegawai Masuk, & Pegawai Keluar Pertengahan Bulan

Gunakan sheet **`Mutasi_Bulan`** untuk menangani perubahan status atau pindah regu yang terjadi di tengah bulan tanpa perlu mengedit sel jadwal satu per satu:

| NIP atau Nama | Periode | Dari Tgl | Sampai Tgl | Pindah Ke | Keterangan |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `199...` | `2026-11` | `1` | `15` | `NONAKTIF` | Pegawai baru masuk tanggal 16 |
| `198...` | `2026-11` | `16` | `30` | `NONAKTIF` | Mutasi keluar / pensiun per 16 |
| `197...` | `2026-11` | `16` | `30` | `Regu C` | Pindah dari Regu A ke Regu C |

- **`NONAKTIF`**: Pada tanggal tersebut sel otomatis terisi `-`, jam kerja `0`, tidak dihitung hadir/libur, dan tidak ditagih tap mesin di Cek Absensi.
- **`Regu A`–`D` / `Admin`**: Pada tanggal tersebut mesin otomatis mengambil pola shift dari regu/admin tujuan.
- Untuk bulan berikutnya, perbarui status permanen pegawai di **`Regu_Mapping`** (`Kategori` atau centang `Aktif`).
