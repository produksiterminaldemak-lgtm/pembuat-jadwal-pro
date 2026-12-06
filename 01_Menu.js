/**
 * 01_Menu.js — Pembuat Jadwal v4.0
 *
 * SATU-SATUNYA onOpen() di seluruh proyek.
 * Menu dirancang ringkas agar ramah pemula: tugas harian di atas,
 * alat teknis/admin dikelompokkan di submenu "Alat Lanjutan".
 */

function onOpen() {
  const ui = SpreadsheetApp.getUi();

  ui.createMenu('📅 Jadwal v4')
    .addItem('📋 1. Buat / Perbarui Jadwal', 'bukaDialogBuatJadwal')
    .addItem('🖨️ 2. Cetak Jadwal A4 (PDF)', 'cetakDokumenHtml')
    .addItem('📊 3. Rekap Hari & Jam Kerja', 'bukaDialogRekap')
    .addItem('🖨️ 4. Cetak Rekap A4 (PDF)', 'cetakRekapHtml')
    .addItem('🖨️ 5. Daftar Kehadiran Personil A4 (PDF)', 'cetakDaftarKehadiranPersonil')
    .addSeparator()
    .addItem('📝 6. Buat Formulir & Surat Cuti', 'bukaFormulirCuti')
    .addSeparator()
    .addItem('🔍 Cek Kesiapan Data (Preflight)', 'jalankanPreflight')
    .addItem('📖 Panduan Singkat Pemula', 'tampilkanPanduanPemula')
    .addSeparator()
    .addSubMenu(
      ui.createMenu('🔧 Alat Lanjutan (Admin)')
        .addSubMenu(
          ui.createMenu('🔄 Pola Siklus')
            .addItem('Lihat Pola & Simulasi', 'lihatPolaSiklus')
            .addItem('Ganti Pola Siklus', 'gantiPolaSiklus')
        )
        .addSubMenu(
          ui.createMenu('📤 Ekspor JSONL (Calendar)')
            .addItem('Salin ke Layar', 'eksporJsonlKeLayar')
            .addItem('Tulis ke Sheet', 'eksporJsonlKeSheet')
        )
        .addItem('Segarkan Dropdown Jadwal', 'segarkanValidasiJadwal')
        .addItem('Migrasi Snapshot Jadwal Lama', 'migrasiSnapshotJadwalLama')
        .addSeparator()
        .addItem('Pasang Sheet Referensi', 'pasangSheetReferensi')
        .addItem('Buat Ulang Sheet Config', 'buatUlangSheetConfig')
        .addItem('Lihat Info Versi', 'tampilkanInfoVersi')
    )
    .addToUi();
}

function tampilkanPanduanPemula() {
  const html =
    '<div class="item ok"><b>Langkah 1 — Atur Periode</b><br>' +
    'Di sheet <b>🏠 Beranda</b>, pilih <b>bulan</b>, isi <b>tahun</b>, dan periksa <b>ditetapkan_tgl</b>.</div>' +
    '<div class="item ok"><b>Langkah 2 — Cek Pegawai &amp; Hari Libur</b><br>' +
    'Pastikan daftar pegawai aktif di <b>Regu_Mapping</b> dan tanggal merah di <b>Jadwal_Libur</b> sudah sesuai.</div>' +
    '<div class="item ok"><b>Langkah 3 — Cek Kesiapan (Preflight)</b><br>' +
    'Jalankan <b>📅 Jadwal v4 → 🔍 Cek Kesiapan Data (Preflight)</b> untuk memastikan tidak ada data yang keliru.</div>' +
    '<div class="item ok"><b>Langkah 4 — Buat &amp; Cetak Jadwal</b><br>' +
    'Klik <b>1. Buat / Perbarui Jadwal</b>. Jika ada WFH, Dinas Luar (DL), atau Cuti, edit langsung di sheet jadwal yang terbentuk, lalu klik <b>2. Cetak Jadwal A4 (PDF)</b>.</div>' +
    '<div class="item ok"><b>Langkah 5 — Rekap &amp; Surat Cuti</b><br>' +
    'Gunakan menu <b>3. Rekap Hari &amp; Jam Kerja</b> di akhir bulan, atau <b>5. Buat Formulir &amp; Surat Cuti</b> kapan saja dibutuhkan.</div>';

  tampilkanLaporan('Panduan Singkat Pembuat Jadwal v' + VERSI_APLIKASI, html);
}

function tampilkanInfoVersi() {
  let ringkasan = '';

  try {
    const cfg = bacaConfig();
    const mesin = muatMesinJadwal();
    const pegawai = bacaPegawai();

    ringkasan =
      '<div class="item ok"><b>Periode aktif</b><br>' + cfg.bulan + ' ' + cfg.tahun +
      ' — ' + cfg.jumlahHari + ' hari<span class="lok">Sheet output: ' +
      namaSheetJadwal(cfg) + '</span></div>' +
      '<div class="item ok"><b>Siklus lapangan</b><br>' +
      mesin.pola.panjang + ' hari — ' + ringkasPola(mesin.pola, mesin.kamusShift) + '</div>' +
      '<div class="item ok"><b>Pegawai aktif</b><br>' + pegawai.length + ' orang</div>';
  } catch (e) {
    ringkasan = '<div class="item err"><b>Data belum siap</b><br>' + e.message + '</div>';
  }

  const catatan = '<div class="item ok">Versi 4.0.0: penyederhanaan menu, struktur sheet ramah pemula, dan perapihan kode.</div>';

  tampilkanLaporan('Pembuat Jadwal v' + VERSI_APLIKASI, ringkasan + catatan);
}
