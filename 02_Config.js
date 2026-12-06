/**
 * 02_Config.gs — Pembuat Jadwal v3.0
 *
 * Membaca sheet Config berdasarkan KUNCI di kolom A, bukan alamat sel.
 * v2.1 membaca B2..B11 secara mati; menyisipkan satu baris di tengah Config
 * sudah cukup untuk merusak seluruh jadwal tanpa pesan error apa pun.
 */

/**
 * @return {{
 *   bulan: string, indexBulan: number, tahun: number, jumlahHari: number,
 *   ditetapkanTgl: Date|null, namaWasatpel: string, nipWasatpel: string,
 *   modeCetak: string,
 *   lokasiTugas: string, zonaWaktu: string,
 *   mentah: Object
 * }}
 */
function bacaConfig() {
  const barisConfig = bacaTabel(SHEET.CONFIG, { wajib: true });

  if (!barisConfig.length) {
    throw new Error('Sheet Config kosong. Pastikan baris 1 berisi header "key" dan "value".');
  }

  const mentah = {};
  barisConfig.forEach(function (baris) {
    const kunci = teks(baris.key);
    // Abaikan baris pemisah/judul bagian di sheet Config (misal "--- ... ---" atau "[...]")
    if (!kunci || /^[-=[#]/.test(kunci)) return;
    if (Object.prototype.hasOwnProperty.call(mentah, kunci)) {
      throw new Error('Config memiliki key ganda: ' + kunci);
    }
    mentah[kunci] = baris.value;
  });

  const cfg = {
    mentah: mentah,
    unitKerja: teks(mentah[KUNCI.UNIT_KERJA]) || 'BPTD Kelas I Jawa Tengah',
    tempatPengajuan: teks(mentah[KUNCI.TEMPAT_PENGAJUAN]) || 'Demak',
    folderCuti: teks(mentah[KUNCI.FOLDER_CUTI]),
    // --- TAMBAHAN UNTUK MILESTONE 2 ---
    idTemplateNota: teks(mentah[KUNCI.ID_TEMPLATE_NOTA]),
    idTemplatePermohonan: teks(mentah[KUNCI.ID_TEMPLATE_PERMOHONAN]),
    idTemplatePersetujuan: teks(mentah[KUNCI.ID_TEMPLATE_PERSETUJUAN]),
    idFolderArsip: teks(mentah[KUNCI.ID_FOLDER_ARSIP]),
    // ----------------------------------
    ditetapkanTgl:   keTanggal(mentah[KUNCI.DITETAPKAN_TGL]),
    tanggalRekap: keTanggal(mentah[KUNCI.TANGGAL_REKAP]),
    namaWasatpel:    teks(mentah[KUNCI.NAMA_WASATPEL]),
    nipWasatpel:     teks(mentah[KUNCI.NIP_WASATPEL]),
    modeCetak:       teks(mentah[KUNCI.MODE_CETAK]) || '2_halaman',
    lokasiTugas:     teks(mentah[KUNCI.LOKASI_TUGAS]) || 'Terminal Tipe A Demak',
    zonaWaktu:       teks(mentah[KUNCI.ZONA_WAKTU]) || '+07:00',
    judulDokumen:    teks(mentah[KUNCI.JUDUL_DOKUMEN]) || 'JADWAL KERJA PEGAWAI',
    jabatanPenandatangan: teks(mentah[KUNCI.JABATAN_PENANDATANGAN]) || 'Pengawas Satuan Pelayanan',
    urutanKategori:  bacaUrutanKategori(mentah),
    catatan:         bacaCatatan(mentah)
  };

  // --- Bulan: terima nama bulan atau Date ---
  const nilaiBulan = mentah[KUNCI.BULAN];
  if (nilaiBulan instanceof Date) {
    cfg.indexBulan = nilaiBulan.getMonth();
  } else {
    cfg.indexBulan = BULAN_INDO.indexOf(teks(nilaiBulan));
    if (cfg.indexBulan === -1) {
      throw new Error(
        'Nilai bulan "' + teks(nilaiBulan) + '" tidak dikenali.\n' +
        'Isi dengan nama bulan Indonesia (Januari–Desember) di sheet Config, kunci "' + KUNCI.BULAN + '".'
      );
    }
  }
  cfg.bulan = BULAN_INDO[cfg.indexBulan];

  // --- Tahun ---
  const nilaiTahun = mentah[KUNCI.TAHUN];
  cfg.tahun = nilaiTahun instanceof Date ? nilaiTahun.getFullYear() : Number(nilaiTahun);
  if (!Number.isInteger(cfg.tahun) || cfg.tahun < 2000 || cfg.tahun > 2100) {
    throw new Error('Nilai tahun tidak valid di sheet Config (kunci "' + KUNCI.TAHUN + '").');
  }

  cfg.jumlahHari = jumlahHariBulan(cfg.tahun, cfg.indexBulan);

  return cfg;
}

/** "Agustus 2026" → "2026-08". Dipakai untuk nama sheet & kunci Override. */
function kodePeriode(cfg) {
  const bln = String(cfg.indexBulan + 1);
  return cfg.tahun + '-' + (bln.length === 1 ? '0' + bln : bln);
}

/**
 * Nama sheet output. Selalu pakai tahun.
 * v2.1 memakai "Regu-Agustus" tanpa tahun, jadi Agustus 2027 akan menimpa 2026.
 */
/**
 * Satu sheet berisi seluruh kategori. Sebelumnya lapangan dan admin dipisah,
 * dan keduanya memuat blok tanda tangan — padahal dokumen resminya dicetak
 * dari HTML. Dua lembar berisi tanda tangan yang bukan dokumen resmi adalah
 * undangan untuk salah cetak.
 */
function namaSheetJadwal(cfg)   { return 'Jadwal-' + kodePeriode(cfg); }
function namaSheetRekap(cfg)    { return 'Rekap-' + kodePeriode(cfg); }

/** Nama lama, dipakai hanya untuk mendeteksi sisa sheet versi sebelumnya. */
function namaSheetLapangan(cfg) { return 'Regu-' + kodePeriode(cfg); }
function namaSheetAdmin(cfg)    { return 'Admin-' + kodePeriode(cfg); }

/**
 * Urutan kelompok pada dokumen cetak, dari kunci `urutan_kategori`.
 * Kategori yang ada di Regu_Mapping tapi tidak disebut di sini tetap
 * ditampilkan, diletakkan setelah yang disebut — supaya menambah kategori
 * baru tidak membuatnya diam-diam hilang dari cetakan.
 */
function bacaUrutanKategori(mentah) {
  const isi = teks(mentah[KUNCI.URUTAN_KATEGORI]);
  if (!isi) return ['Admin', 'Regu A', 'Regu B', 'Regu C', 'Regu D'];

  return isi.split(',')
    .map(function (p) { return p.trim(); })
    .filter(function (p) { return p; });
}

/**
 * Catatan kaki dokumen, dari kunci `catatan_1`, `catatan_2`, dan seterusnya.
 *
 * Dibaca dengan pola, bukan daftar tetap, sehingga menambah `catatan_3` di
 * sheet Config langsung memunculkannya di dokumen tanpa mengubah kode.
 */
function bacaCatatan(mentah) {
  const hasil = [];

  Object.keys(mentah).forEach(function (kunci) {
    const cocok = kunci.match(/^catatan_(\d+)$/i);
    if (!cocok) return;
    const isi = teks(mentah[kunci]);
    if (isi) hasil.push({ nomor: parseInt(cocok[1], 10), isi: isi });
  });

  hasil.sort(function (a, b) { return a.nomor - b.nomor; });
  return hasil.map(function (c) { return c.isi; });
}
