/**
 * 90_Setup.gs — Pembuat Jadwal v4.0
 *
 * Pemasangan sheet referensi (idempoten), migrasi, dan preflight.
 * Aman dijalankan berkali-kali: sheet yang sudah ada tidak pernah ditimpa.
 */

// ------------------------------------------------------------------
// PASANG SHEET REFERENSI
// ------------------------------------------------------------------

function pasangSheetReferensi() {
  const catatan = [];

  /**
   * Tiap langkah dijalankan terpisah.
   *
   * Sebelumnya satu kesalahan kecil di langkah pertama membuat seluruh
   * Setup berhenti tanpa satu pun sheet terpasang, dan pesan errornya tidak
   * menyebut langkah mana yang bermasalah. Sekarang kegagalan satu langkah
   * dilaporkan sebagai satu baris, sisanya tetap berjalan.
   */
  function langkah(nama, fungsi) {
    try {
      catatan.push(fungsi());
    } catch (e) {
      catatan.push({ kelas: 'err', pesan: '<b>' + nama + '</b> gagal: ' + e.message });
    }
  }

  langkah('Struktur dasar', pasangStrukturDasar_);
  langkah('Config',        lengkapiConfig);
  langkah('Kode_Shift',    function () { return pasangSatuSheet(SHEET.KODE_SHIFT,    BENIH.KODE_SHIFT); });
  langkah('Pola_Siklus',   function () { return pasangSatuSheet(SHEET.POLA_SIKLUS,   BENIH.POLA_SIKLUS); });
  langkah('Kode_Pelapis',  function () { return pasangSatuSheet(SHEET.KODE_PELAPIS,  BENIH.KODE_PELAPIS); });
  langkah('Jenis_Pegawai', function () { return pasangSatuSheet(SHEET.JENIS_PEGAWAI, BENIH.JENIS_PEGAWAI); });
  langkah('Jangkar',       function () { return pasangSatuSheet(SHEET.JANGKAR,       BENIH.JANGKAR); });
  langkah('Migrasi label_sel',  migrasiLabelSel);
  langkah('Migrasi jam_kerja',  migrasiJamKerja);
  langkah('Migrasi Jangkar',    migrasiJangkar);
  langkah('Regu_Mapping',      lengkapiReguMapping);
  langkah('Tanggal Lahir',      lengkapiTanggalLahir);
langkah('Golongan/Pangkat',  lengkapiGolonganPangkat);
langkah('Dropdown Jangkar',  pasangDropdownJangkar);
  

  const html = catatan
    .filter(function (c) { return c; })
    .map(function (c) { return '<div class="item ' + c.kelas + '">' + c.pesan + '</div>'; })
    .join('');

  tampilkanLaporan('Pasang Sheet Referensi', html);
}

function pasangSatuSheet(nama, benih) {
  const ss = ambilSpreadsheet();
  if (ss.getSheetByName(nama)) {
    return { kelas: 'ok', pesan: 'Sheet <b>' + nama + '</b> sudah ada — dilewati, isinya tidak disentuh.' };
  }
  const sheet = ss.insertSheet(nama);
  tulisTabelBenih(sheet, benih.header, benih.baris);
  return { kelas: 'ok', pesan: 'Sheet <b>' + nama + '</b> dibuat dengan ' + benih.baris.length + ' baris awal.' };
}

/**
 * Tambahkan kolom `label_sel` ke Kode_Shift kalau belum ada.
 *
 * Kolom tanggal hanya selebar 48px. Menulis "Libur Nasional" penuh membuat
 * teksnya terpotong jadi "Libur Nasio" di layar maupun di hasil cetak,
 * sementara "LN" muat utuh. `label` tetap dipakai di keterangan bawah tabel.
 */
function migrasiLabelSel() {
  const sheet = ambilSheet(SHEET.KODE_SHIFT, false);
  if (!sheet || sheet.getLastRow() < 2) return null;

  const kolomTerakhir = sheet.getLastColumn();
  const header = sheet.getRange(1, 1, 1, kolomTerakhir).getValues()[0].map(normalisasiHeader);
  if (header.indexOf('label_sel') !== -1) return null;

  const kolomKode = header.indexOf('kode');
  const kolomLabel = header.indexOf('label');
  if (kolomKode === -1) return null;

  const jumlahData = sheet.getLastRow() - 1;
  const isi = sheet.getRange(2, 1, jumlahData, kolomTerakhir).getValues();
  const kolomBaru = kolomTerakhir + 1;

  sheet.getRange(1, kolomBaru).setValue('label_sel')
    .setFontWeight('bold').setBackground('#f0f4f8').setHorizontalAlignment('center');

  sheet.getRange(2, kolomBaru, jumlahData, 1).setValues(
    isi.map(function (baris) {
      const kode = teksAtas(baris[kolomKode]);
      const bawaan = BENIH.KODE_SHIFT.labelSelBawaan[kode];
      const label = kolomLabel !== -1 ? teks(baris[kolomLabel]) : '';
      return [bawaan || label || kode];
    })
  );

  return {
    kelas: 'wrn',
    pesan: 'Sheet <b>Kode_Shift</b>: ditambah kolom <code>label_sel</code> — teks yang ' +
           'ditulis di dalam sel jadwal. Libur Nasional dan Cuti Bersama disingkat ' +
           'jadi LN dan CB agar muat di kolom tanggal.'
  };
}

/**
 * Tambahkan kolom `jam_kerja` ke Kode_Shift kalau belum ada.
 *
 * Ini jam kerja EFEKTIF, bukan selisih jam masuk-pulang. Admin 07.30-16.00
 * itu 8,5 jam kotor; setelah dikurangi istirahat 1 jam menjadi 7,5 jam,
 * angka normatif yang disebut di catatan dokumen. Menghitungnya otomatis
 * dari selisih jam akan menghasilkan 8,5 dan membuat rekap kelebihan
 * sekitar 22 jam per orang per bulan.
 */
function migrasiJamKerja() {
  const sheet = ambilSheet(SHEET.KODE_SHIFT, false);
  if (!sheet || sheet.getLastRow() < 2) return null;

  const kolomTerakhir = sheet.getLastColumn();
  const header = sheet.getRange(1, 1, 1, kolomTerakhir).getValues()[0].map(normalisasiHeader);
  if (header.indexOf('jam_kerja') !== -1) return null;

  const kolomKode = header.indexOf('kode');
  if (kolomKode === -1) return null;

  const jumlahData = sheet.getLastRow() - 1;
  const isi = sheet.getRange(2, 1, jumlahData, kolomTerakhir).getValues();
  const kolomBaru = kolomTerakhir + 1;

  sheet.getRange(1, kolomBaru).setValue('jam_kerja')
    .setFontWeight('bold').setBackground('#f0f4f8').setHorizontalAlignment('center');

  sheet.getRange(2, kolomBaru, jumlahData, 1).setValues(
    isi.map(function (baris) {
      const kode = teksAtas(baris[kolomKode]);
      const bawaan = BENIH.KODE_SHIFT.jamKerjaBawaan[kode];
      return [bawaan === undefined ? '' : bawaan];
    })
  );

  return {
    kelas: 'wrn',
    pesan: 'Sheet <b>Kode_Shift</b>: ditambah kolom <code>jam_kerja</code> (jam efektif). ' +
           'Shift lapangan 8 jam, admin 7,5 jam.<br>' +
           '<b>Periksa angkanya</b> kalau jam istirahat di terminalmu berbeda.'
  };
}

/**
 * Migrasi Jangkar dari skema lama (`urutan_pola` berisi angka posisi)
 * ke skema baru (`shift_awal` berisi label seperti "Malam 1").
 */
function migrasiJangkar() {
  const sheet = ambilSheet(SHEET.JANGKAR, false);
  if (!sheet) return null;

  const kolomTerakhir = sheet.getLastColumn();
  const barisTerakhir = sheet.getLastRow();
  if (barisTerakhir < 2) return null;

  const header = sheet.getRange(1, 1, 1, kolomTerakhir).getValues()[0].map(normalisasiHeader);
  const punyaShiftAwal = header.indexOf('shift_awal') !== -1;
  const kolomUrutanLama = header.indexOf('urutan_pola');

  if (punyaShiftAwal) return null;
  if (kolomUrutanLama === -1) {
    return {
      kelas: 'err',
      pesan: 'Sheet <b>Jangkar</b> tidak punya kolom <code>shift_awal</code> maupun ' +
             '<code>urutan_pola</code>. Hapus sheet Jangkar lalu jalankan Setup lagi.'
    };
  }

  // Terjemahkan nomor posisi lama menjadi label pola sekarang
  let pola;
  try {
    pola = bacaPolaSiklus(bacaKodeShift());
  } catch (e) {
    return { kelas: 'err', pesan: 'Migrasi Jangkar gagal — Pola_Siklus belum bisa dibaca: ' + e.message };
  }

  const jumlahData = barisTerakhir - 1;
  const nilaiLama = sheet.getRange(2, kolomUrutanLama + 1, jumlahData, 1).getValues();
  const kolomBaru = kolomTerakhir + 1;

  sheet.getRange(1, kolomBaru).setValue('shift_awal').setFontWeight('bold').setBackground('#f0f4f8');
  sheet.getRange(2, kolomBaru, jumlahData, 1).setValues(
    nilaiLama.map(function (baris) {
      const posisi = angka(baris[0]);
      const label = (posisi >= 1 && posisi <= pola.panjang) ? pola.label[posisi - 1] : '';
      return [label];
    })
  );

  sheet.getRange(1, kolomUrutanLama + 1).setNote(
    'Kolom ini sudah tidak dipakai sejak v3.0.1. Yang dibaca sekarang: shift_awal.'
  );

  return {
    kelas: 'wrn',
    pesan: 'Sheet <b>Jangkar</b> dimigrasi: <code>urutan_pola</code> diterjemahkan ke ' +
           '<code>shift_awal</code>. Kolom lama boleh dihapus manual.'
  };
}

/** Dropdown shift_awal di Jangkar, isinya mengikuti pola yang berlaku. */
function pasangDropdownJangkar() {
  const sheet = ambilSheet(SHEET.JANGKAR, false);
  if (!sheet || sheet.getLastRow() < 2) return null;

  let pola;
  try {
    pola = bacaPolaSiklus(bacaKodeShift());
  } catch (e) {
    return null;
  }
  if (!pola.panjang) return null;

  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(normalisasiHeader);
  const kolom = header.indexOf('shift_awal');
  if (kolom === -1) return null;

  const aturan = SpreadsheetApp.newDataValidation()
    .requireValueInList(pola.label, true)
    .setAllowInvalid(false)
    .setHelpText('Pilih posisi awal siklus untuk regu ini.')
    .build();

  sheet.getRange(2, kolom + 1, sheet.getLastRow() - 1, 1).setDataValidation(aturan);

  return {
    kelas: 'ok',
    pesan: 'Dropdown <b>shift_awal</b> di Jangkar dipasang: ' + pola.label.join(', ') + '.'
  };
}

// ------------------------------------------------------------------
// SHEET CONFIG
// ------------------------------------------------------------------

/**
 * Buat sheet Config dari nol. Bulan dan tahun diisi periode berjalan
 * supaya sheet langsung bisa dipakai tanpa diisi apa-apa dulu.
 */
function buatSheetConfig() {
  const sheet = pastikanSheetAda(SHEET.CONFIG);
  const sekarang = new Date();

  const baris = BENIH.CONFIG.baris.map(function (b) {
    const salinan = b.slice();
    if (salinan[0] === KUNCI.BULAN) salinan[1] = BULAN_INDO[sekarang.getMonth()];
    if (salinan[0] === KUNCI.TAHUN) salinan[1] = sekarang.getFullYear();
    return salinan;
  });

  tulisTabelBenih(sheet, BENIH.CONFIG.header, baris);
  return sheet;
}

/**
 * Rapikan sheet Config apa adanya: pasang dropdown, checkbox, dan format
 * angka yang benar untuk tiap kunci yang ditemukan.
 *
 * Dijalankan juga pada Config lama, jadi sheet yang sudah ada ikut mendapat
 * dropdown bulan dan perlindungan format tanpa perlu dibuat ulang.
 */
function rapikanConfig() {
  const sheet = ambilSheet(SHEET.CONFIG, true);
  const barisTerakhir = sheet.getLastRow();
  const kolomTerakhir = Math.max(sheet.getLastColumn(), 3);
  if (barisTerakhir < 2) return [];

  const header = sheet.getRange(1, 1, 1, kolomTerakhir).getValues()[0].map(normalisasiHeader);
  let kolomKey = header.indexOf('key') + 1;
  let kolomValue = header.indexOf('value') + 1;
  if (kolomKey === 0) kolomKey = 1;
  if (kolomValue === 0) kolomValue = 2;

  const kunci = sheet.getRange(2, kolomKey, barisTerakhir - 1, 1).getValues();
  const petaBaris = {};
  kunci.forEach(function (b, i) {
    const k = teks(b[0]);
    if (k) petaBaris[k] = i + 2;
  });

  const diterapkan = [];
  function selUntuk(namaKunci) {
    return petaBaris[namaKunci] ? sheet.getRange(petaBaris[namaKunci], kolomValue) : null;
  }

  // Bulan: dropdown, supaya tidak ada lagi "agustus" atau "Agusuts"
  const selBulan = selUntuk(KUNCI.BULAN);
  if (selBulan) {
    selBulan.setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList(BULAN_INDO, true)
        .setAllowInvalid(false)
        .build()
    );
    diterapkan.push('dropdown bulan');
  }

  const selTahun = selUntuk(KUNCI.TAHUN);
  if (selTahun) selTahun.setNumberFormat('0');

  const selTanggal = selUntuk(KUNCI.DITETAPKAN_TGL);
  if (selTanggal) selTanggal.setNumberFormat('dd/MM/yyyy');
  const selTanggalRekap = selUntuk(KUNCI.TANGGAL_REKAP);
  if (selTanggalRekap) {
  selTanggalRekap.setNumberFormat('dd/MM/yyyy');
  }
  

  // NIP 18 digit melebihi presisi angka spreadsheet (15 digit) dan akan
  // dibulatkan diam-diam kalau formatnya angka. Wajib teks.
  const selNip = selUntuk(KUNCI.NIP_WASATPEL);
  if (selNip) {
    const nilaiLama = teks(selNip.getValue());
    selNip.setNumberFormat('@');
    if (nilaiLama) selNip.setValue(nilaiLama);
    diterapkan.push('NIP dikunci sebagai teks');
  }

  const selModeCetak = selUntuk(KUNCI.MODE_CETAK);
  if (selModeCetak) {
    selModeCetak.setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList(PILIHAN_CONFIG.MODE_CETAK, true)
        .setAllowInvalid(false)
        .build()
    );
  }

  // Tampilan
  sheet.getRange(1, 1, 1, kolomTerakhir)
    .setFontWeight('bold').setBackground('#f0f4f8').setHorizontalAlignment('center');
  sheet.setColumnWidth(kolomKey, 150);
  sheet.setColumnWidth(kolomValue, 200);
  if (kolomTerakhir >= 3) sheet.setColumnWidth(3, 340);
  sheet.setFrozenRows(1);

  // Panel petunjuk murni kosmetik — kegagalannya tidak boleh membatalkan
  // pemasangan dropdown dan format sel yang sudah berhasil di atas.
  try {
    tulisPetunjukConfig(sheet);
  } catch (e) {
    diterapkan.push('panel petunjuk dilewati (' + e.message + ')');
  }

  return diterapkan;
}

/**
 * Panel petunjuk di samping tabel. Ditulis ulang tiap Setup agar selalu terkini.
 *
 * Sel gabungan TIDAK BOLEH melintasi batas baris beku. Sheet Config
 * membekukan baris header, jadi panel yang dimulai dari baris 1 akan
 * menghasilkan "You can't merge frozen and non-frozen rows" — dan karena
 * ini langkah pertama Setup, seluruh proses berhenti di situ.
 */
function tulisPetunjukConfig(sheet) {
  const kolom = 5;
  const baris = Math.max(2, sheet.getFrozenRows() + 1);
  const tinggi = 21;
  const lebar = 6;

  if (sheet.getMaxColumns() < kolom + lebar) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), kolom + lebar - sheet.getMaxColumns());
  }
  if (sheet.getMaxRows() < baris + tinggi) {
    sheet.insertRowsAfter(sheet.getMaxRows(), baris + tinggi - sheet.getMaxRows());
  }

  // Bersihkan sisa panel lama, termasuk yang mungkin tertinggal di baris beku
  try {
    sheet.getRange(1, kolom, baris + tinggi, lebar).breakApart();
  } catch (e) { /* tidak ada merge lama, abaikan */ }

  const area = sheet.getRange(baris, kolom, tinggi, lebar);
  area.clearContent();
  area.merge();

  area.setValue(PETUNJUK_CONFIG)
    .setBackground('#1f2933')
    .setFontColor('#e8edf2')
    .setFontFamily('Roboto Mono')
    .setFontSize(9)
    .setHorizontalAlignment('left')
    .setVerticalAlignment('top')
    .setWrap(true);
}

/** Buat ulang Config dari nol, dengan konfirmasi. Nilai lama dipertahankan. */
function buatUlangSheetConfig() {
  const ui = SpreadsheetApp.getUi();
  const ss = ambilSpreadsheet();
  const lama = ss.getSheetByName(SHEET.CONFIG);

  let nilaiLama = {};
  if (lama) {
    const jawab = ui.alert(
      'Buat Ulang Sheet Config',
      'Sheet Config akan disusun ulang.\n\n' +
      'Nilai yang sudah terisi tetap dipertahankan; yang berubah hanya susunan, ' +
      'keterangan, dan format selnya.\n\nLanjutkan?',
      ui.ButtonSet.YES_NO
    );
    if (jawab !== ui.Button.YES) return;

    bacaTabel(SHEET.CONFIG).forEach(function (b) {
      const k = teks(b.key);
      if (k && b.value !== '' && b.value !== null) nilaiLama[k] = b.value;
    });

    ss.deleteSheet(lama);
  }

  const sheet = buatSheetConfig();

  // Kembalikan nilai lama ke posisi barunya
  if (Object.keys(nilaiLama).length) {
    const barisTerakhir = sheet.getLastRow();
    const kunci = sheet.getRange(2, 1, barisTerakhir - 1, 1).getValues();
    kunci.forEach(function (b, i) {
      const k = teks(b[0]);
      if (k && Object.prototype.hasOwnProperty.call(nilaiLama, k)) {
        sheet.getRange(i + 2, 2).setValue(nilaiLama[k]);
      }
    });
  }

  const keys=bacaTabel(SHEET.CONFIG).map(function(b){return teks(b.key);});
  Object.keys(nilaiLama).filter(function(k){return keys.indexOf(k)<0;}).forEach(function(k){sheet.appendRow([k,nilaiLama[k],'Konfigurasi dipertahankan']);});
  rapikanConfig();
  sheet.activate();

  tampilkanLaporan('Sheet Config', 
    '<div class="item ok">Sheet <b>Config</b> dibuat ulang.' +
    (Object.keys(nilaiLama).length
      ? '<br>' + Object.keys(nilaiLama).length + ' nilai lama dipulihkan.'
      : '') +
    '</div><div class="item wrn">Periksa lagi Bulan, Tahun, dan Tanggal Penetapan sebelum generate.</div>');
}

/**
 * Tambahkan kunci Config yang belum ada, DI BAWAH baris yang sudah ada,
 * atau buat sheetnya dari nol kalau memang belum ada.
 * Urutan baris lama sengaja tidak diubah.
 */
function lengkapiConfig() {
  if (!ambilSheet(SHEET.CONFIG, false)) {
    buatSheetConfig();
    rapikanConfig();
    return {
      kelas: 'wrn',
      pesan: 'Sheet <b>Config</b> tidak ditemukan, jadi dibuat baru berisi ' +
             BENIH.CONFIG.baris.length + ' kunci.<br>' +
             '<b>Periksa Bulan, Tahun, dan Tanggal Penetapan</b> sebelum generate.'
    };
  }

  const sheet = ambilSheet(SHEET.CONFIG, true);
  const adaSekarang = {};

  bacaTabel(SHEET.CONFIG).forEach(function (b) {
    const k = teks(b.key);
    if (k) adaSekarang[k] = true;
  });

  const perluDitambah = BENIH.CONFIG_TAMBAHAN.filter(function (pasangan) {
    return !adaSekarang[pasangan[0]];
  });

  if (!perluDitambah.length) {
    rapikanConfig();
    return { kelas: 'ok', pesan: 'Sheet <b>Config</b> sudah lengkap — dropdown dan format sel dirapikan.' };
  }

  const mulai = sheet.getLastRow() + 1;
  sheet.getRange(mulai, 1, perluDitambah.length, 2).setValues(perluDitambah);
  rapikanConfig();

  return {
    kelas: 'ok',
    pesan: 'Sheet <b>Config</b>: ditambah ' + perluDitambah.length + ' kunci baru (' +
           perluDitambah.map(function (p) { return p[0]; }).join(', ') + '), ' +
           'dropdown dan format sel dirapikan.'
  };
}

/**
 * Tambahkan kolom `ketua` dan `aktif` ke Regu_Mapping kalau belum ada.
 * Migrasi sekali jalan: ID berakhiran -01 dicentang sebagai ketua,
 * meniru perilaku isKetuaRegu() lama. Setelah ini, ketua sepenuhnya data.
 */
function lengkapiReguMapping() {
  const sheet = ambilSheet(SHEET.REGU_MAPPING, true);
  const kolomTerakhir = sheet.getLastColumn();
  const barisTerakhir = sheet.getLastRow();

  const header = sheet.getRange(1, 1, 1, kolomTerakhir).getValues()[0].map(normalisasiHeader);
  const sudahAda = { ketua: header.indexOf('ketua') !== -1, aktif: header.indexOf('aktif') !== -1 };

  if (sudahAda.ketua && sudahAda.aktif) {
    return { kelas: 'ok', pesan: 'Sheet <b>Regu_Mapping</b> sudah punya kolom ketua & aktif.' };
  }

  const jumlahData = barisTerakhir - 1;
  let kolom = kolomTerakhir;
  const ditambah = [];

  if (!sudahAda.ketua) {
    kolom++;
    sheet.getRange(1, kolom).setValue('ketua').setFontWeight('bold').setBackground('#f0f4f8');
    if (jumlahData > 0) {
      const rentang = sheet.getRange(2, kolom, jumlahData, 1);
      rentang.insertCheckboxes();
      const idPegawai = sheet.getRange(2, 1, jumlahData, 1).getValues();
      rentang.setValues(idPegawai.map(function (baris) {
        return [/^PR[A-D]-01$/i.test(teks(baris[0]))];
      }));
    }
    ditambah.push('ketua');
  }

  if (!sudahAda.aktif) {
    kolom++;
    sheet.getRange(1, kolom).setValue('aktif').setFontWeight('bold').setBackground('#f0f4f8');
    if (jumlahData > 0) {
      const rentang = sheet.getRange(2, kolom, jumlahData, 1);
      rentang.insertCheckboxes();
      rentang.setValues(new Array(jumlahData).fill([true]));
    }
    ditambah.push('aktif');
  }

  return {
    kelas: 'wrn',
    pesan: 'Sheet <b>Regu_Mapping</b>: ditambah kolom ' + ditambah.join(' & ') + '.<br>' +
           '<b>Mohon dicek manual</b> — centang ketua ditebak dari pola ID <code>PRx-01</code>.'
  };
}

/**
 * Tambahkan kolom `tanggal_lahir` ke Regu_Mapping kalau belum ada.
 *
 * Nilai tidak diisi otomatis karena tanggal lahir adalah data master
 * yang harus diverifikasi manual.
 */
function lengkapiTanggalLahir() {
  const sheet = ambilSheet(SHEET.REGU_MAPPING, true);
  const kolomTerakhir = sheet.getLastColumn();

  const header = sheet
    .getRange(1, 1, 1, kolomTerakhir)
    .getValues()[0]
    .map(normalisasiHeader);

  if (header.indexOf('tanggal_lahir') !== -1) {
    return {
      kelas: 'ok',
      pesan: 'Sheet <b>Regu_Mapping</b> sudah punya kolom <b>tanggal_lahir</b>.'
    };
  }

  const kolomBaru = kolomTerakhir + 1;

  sheet.getRange(1, kolomBaru)
    .setValue('tanggal_lahir')
    .setFontWeight('bold')
    .setBackground('#f0f4f8')
    .setHorizontalAlignment('center');

  if (sheet.getLastRow() >= 2) {
    sheet
      .getRange(2, kolomBaru, sheet.getLastRow() - 1, 1)
      .setNumberFormat('dd/MM/yyyy');
  }

  sheet.setColumnWidth(kolomBaru, 110);

  return {
    kelas: 'wrn',
    pesan:
      'Sheet <b>Regu_Mapping</b>: ditambah kolom <b>tanggal_lahir</b>.<br>' +
      '<b>Isi tanggal lahir setiap pegawai secara manual.</b> ' +
      'Kolom ini dipakai untuk sorting rekap dari pegawai paling tua ke termuda.'
  };
}


// ------------------------------------------------------------------
// GANTI POLA SIKLUS
// ------------------------------------------------------------------

/**
 * Ganti pola siklus dari daftar pilihan siap pakai.
 * Jangkar TIDAK diubah: karena menyimpan label ("Malam 1") dan bukan nomor
 * posisi, tiap regu otomatis menunjuk ke posisi barunya di pola yang baru.
 */
function gantiPolaSiklus() {
  const ui = SpreadsheetApp.getUi();
  const kamusShift = bacaKodeShift();

  const daftar = POLA_SIAP_PAKAI.map(function (p, i) {
    return (i + 1) + '. ' + p.nama + '\n     ' + p.urutan.join(' - ') + '\n     ' + p.catatan;
  }).join('\n\n');

  const jawab = ui.prompt(
    'Ganti Pola Siklus',
    'Pilih nomor pola:\n\n' + daftar +
    '\n\nUntuk pola yang tidak ada di daftar, edit langsung sheet Pola_Siklus.',
    ui.ButtonSet.OK_CANCEL
  );

  if (jawab.getSelectedButton() !== ui.Button.OK) return;

  const pilihan = angka(jawab.getResponseText());
  if (!(pilihan >= 1 && pilihan <= POLA_SIAP_PAKAI.length)) {
    pesan('Dibatalkan', 'Nomor "' + jawab.getResponseText() + '" tidak ada di daftar.');
    return;
  }

  const polaBaru = POLA_SIAP_PAKAI[pilihan - 1];
  const takDikenal = polaBaru.urutan.filter(function (k) { return !kamusShift.perKode[k]; });
  if (takDikenal.length) {
    pesan('Gagal', 'Kode berikut belum ada di Kode_Shift: ' + takDikenal.join(', '));
    return;
  }

  const konfirmasi = ui.alert(
    'Konfirmasi',
    'Pola akan diubah menjadi:\n\n' + polaBaru.nama + '\n' + polaBaru.urutan.join(' - ') +
    '\n\nJadwal yang SUDAH dibuat tidak berubah. Pola baru berlaku untuk generate berikutnya.\n\nLanjutkan?',
    ui.ButtonSet.YES_NO
  );
  if (konfirmasi !== ui.Button.YES) return;

  const sheet = ambilSheet(SHEET.POLA_SIKLUS, true);
  const baris = polaBaru.urutan.map(function (kode, i) { return [i + 1, kode, '']; });
  tulisTabelBenih(sheet, BENIH.POLA_SIKLUS.header, baris);

  pasangDropdownJangkar();
  lihatPolaSiklus();
}

/**
 * Pratinjau pola yang berlaku + simulasi 16 hari untuk 4 regu.
 * Dipakai untuk memeriksa perubahan kebijakan SEBELUM jadwal resmi dibuat.
 */
function lihatPolaSiklus() {
  let mesin;
  try {
    mesin = muatMesinJadwal();
  } catch (e) {
    tampilkanLaporan('Pola Siklus', '<div class="item err">' + e.message + '</div>');
    return;
  }

  if (mesin.masalah.length) {
    tampilkanLaporan('Pola Siklus', mesin.masalah.map(function (m) {
      return '<div class="item err">' + m + '</div>';
    }).join(''));
    return;
  }

  const pola = mesin.pola;
  const kamus = mesin.kamusShift;

  let html =
    '<div class="item ok"><b>Pola berlaku</b> — siklus ' + pola.panjang + ' hari<br>' +
    ringkasPola(pola, kamus) + '</div>';

  // Tabel posisi
  html += '<table style="border-collapse:collapse;width:100%;margin:10px 0;font-size:12px">' +
          '<tr><th style="text-align:left;padding:4px">Posisi</th>' +
          '<th style="text-align:left;padding:4px">Shift</th></tr>';
  pola.urutan.forEach(function (kode, i) {
    const item = kamus.perKode[kode];
    html += '<tr><td style="padding:4px">' + (i + 1) + '</td>' +
            '<td style="padding:4px;background:' + item.warnaBg + ';color:' + item.warnaFont +
            ';font-weight:bold">' + pola.label[i] + '</td></tr>';
  });
  html += '</table>';

  // Simulasi
  let awal = new Date();
  try {
    const cfg = bacaConfig();
    awal = new Date(cfg.tahun, cfg.indexBulan, 1, 12, 0, 0);
  } catch (e) { /* pakai hari ini */ }

  const sim = simulasiSiklus(mesin, awal, 16);

  html += '<div class="item ok"><b>Simulasi mulai ' + tanggalIndo(awal) + '</b></div>' +
          '<table style="border-collapse:collapse;font-size:11px;margin-top:6px">' +
          '<tr><th style="padding:3px 5px;text-align:left">Regu</th>';
  sim.forEach(function (h) {
    html += '<th style="padding:3px 5px">' + h.tanggal.getDate() + '</th>';
  });
  html += '</tr>';

  DAFTAR_REGU.forEach(function (regu) {
    html += '<tr><td style="padding:3px 5px;font-weight:bold">' + regu + '</td>';
    sim.forEach(function (h) {
      const kode = h.perRegu[regu];
      const item = kode ? kamus.perKode[kode] : null;
      html += item
        ? '<td style="padding:3px 5px;text-align:center;background:' + item.warnaBg +
          ';color:' + item.warnaFont + ';font-weight:bold">' + item.label.charAt(0) + '</td>'
        : '<td style="padding:3px 5px;text-align:center">?</td>';
    });
    html += '</tr>';
  });
  html += '</table>';

  tampilkanLaporan('Pola Siklus', html);
}

// ------------------------------------------------------------------
// PREFLIGHT
// ------------------------------------------------------------------

function jalankanPreflight() {
  const temuan = [];
  function catat(kelas, pesanTeks, lokasi) {
    temuan.push({ kelas: kelas, pesan: pesanTeks, lokasi: lokasi || '' });
  }

  // --- Config ---
  let cfg = null;
  try {
    cfg = bacaConfig();
    catat('ok', 'Config terbaca: <b>' + cfg.bulan + ' ' + cfg.tahun + '</b> (' + cfg.jumlahHari + ' hari).');
    if (!cfg.namaWasatpel) catat('wrn', 'Nama Wasatpel kosong — blok tanda tangan akan kosong.', 'Config');
    if (!cfg.ditetapkanTgl) catat('wrn', 'Tanggal penetapan kosong — dipakai tanggal 1 bulan berjalan.', 'Config');
  } catch (e) {
    catat('err', 'Config: ' + e.message);
  }

  // --- Kode_Shift ---
  let kamusShift = null;
  try {
    kamusShift = bacaKodeShift();
    catat('ok', 'Kode shift terbaca: ' + kamusShift.daftar.length + ' kode.');

    const golonganSah = Object.keys(GOLONGAN).map(function (k) { return GOLONGAN[k]; });
    kamusShift.daftar.forEach(function (item) {
      const lokasi = SHEET.KODE_SHIFT + ' baris ' + item._baris;
      if (!warnaValid(item.warnaBg)) {
        catat('err', 'Kode <b>' + item.kode + '</b>: warna_bg "' + item.warnaBg + '" bukan hex valid.', lokasi);
      }
      if (!warnaValid(item.warnaFont)) {
        catat('err', 'Kode <b>' + item.kode + '</b>: warna_font "' + item.warnaFont + '" bukan hex valid.', lokasi);
      }
      if (golonganSah.indexOf(item.golongan) === -1) {
        catat('err', 'Kode <b>' + item.kode + '</b>: golongan "' + item.golongan +
              '" tidak dikenal. Pilihan: ' + golonganSah.join(', '), lokasi);
      }
    });
  } catch (e) {
    catat('err', 'Kode_Shift: ' + e.message);
  }

  // --- Pola_Siklus ---
  let pola = null;
  if (kamusShift) {
    try {
      pola = bacaPolaSiklus(kamusShift);
      pola.masalah.forEach(function (m) { catat('err', m, SHEET.POLA_SIKLUS); });

      if (!pola.masalah.length) {
        catat('ok', 'Pola siklus <b>' + pola.panjang + ' hari</b>: ' + ringkasPola(pola, kamusShift) +
              '<span class="lok">' + pola.label.join(' | ') + '</span>');

        const adaLibur = pola.urutan.some(function (k) {
          const item = kamusShift.perKode[k];
          return item && item.golongan === GOLONGAN.LIBUR;
        });
        if (!adaLibur) {
          catat('wrn', 'Pola tidak punya satu pun hari libur. Semua pegawai akan masuk setiap hari.',
                SHEET.POLA_SIKLUS);
        }
        if (pola.panjang % DAFTAR_REGU.length !== 0) {
          catat('wrn', 'Panjang siklus (' + pola.panjang + ') tidak habis dibagi jumlah regu (' +
                DAFTAR_REGU.length + '). Beban shift antar regu bisa jadi tidak merata.', SHEET.POLA_SIKLUS);
        }
      }
    } catch (e) {
      catat('err', 'Pola_Siklus: ' + e.message);
    }
  }

  // --- Kode_Pelapis ---
  try {
    const kamusPelapis = bacaKodePelapis();
    const rincian = pelapisBerkolom(kamusPelapis).map(function (p) { return p.kode; });
    catat('ok', 'Pelapis terbaca: ' + kamusPelapis.daftar.length + ' kode' +
                (rincian.length ? ', berkolom rincian: <b>' + rincian.join(', ') + '</b>' : '') + '.');

    const sah = [HITUNG_PELAPIS.IKUT_DASAR, HITUNG_PELAPIS.TIDAK_MASUK];
    kamusPelapis.daftar.forEach(function (p) {
      if (sah.indexOf(p.hitungSebagai) === -1) {
        catat('err', 'Pelapis <b>' + p.kode + '</b>: hitung_sebagai "' + p.hitungSebagai +
              '" tidak dikenal. Pilihan: ' + sah.join(', '), SHEET.KODE_PELAPIS + ' baris ' + p._baris);
      }
      if (kamusShift && kamusShift.perKode[p.kode]) {
        catat('err', 'Kode <b>' + p.kode + '</b> dipakai di Kode_Shift DAN Kode_Pelapis. ' +
              'Sel berisi kode ini tidak bisa diartikan.', SHEET.KODE_PELAPIS + ' baris ' + p._baris);
      }
    });
  } catch (e) {
    catat('err', 'Kode_Pelapis: ' + e.message);
  }

  // --- Jenis_Pegawai vs Regu_Mapping ---
  let daftarPegawai = null;
  try {
    const kamusJenis = bacaJenisPegawai();
    daftarPegawai = bacaPegawai({ aktifSaja: false });

    const takDikenal = {};
    daftarPegawai.forEach(function (p) {
      if (p.jenis && !cariJenis(kamusJenis, p.jenis)) takDikenal[p.jenis] = true;
    });

    const daftarTak = Object.keys(takDikenal);
    if (daftarTak.length) {
      catat('err', 'Jenis pegawai tidak ada di Jenis_Pegawai: <b>' + daftarTak.join(', ') +
            '</b>. NIP akan tercetak tanpa prefix.', SHEET.JENIS_PEGAWAI);
    } else {
      catat('ok', 'Semua jenis pegawai punya prefix NIP.');
    }
  } catch (e) {
    catat('err', 'Jenis_Pegawai / Regu_Mapping: ' + e.message);
  }

  // --- Regu_Mapping ---
  if (daftarPegawai) {
    const aktif = daftarPegawai.filter(function (p) { return p.aktif; });
    const idTerpakai = {};

    aktif.forEach(function (p) {
      const lokasi = SHEET.REGU_MAPPING + ' baris ' + p._baris;
      if (!p.id) {
        catat('wrn', 'Pegawai <b>' + p.nama + '</b> tidak punya ID.', lokasi);
        return;
      }
      if (idTerpakai[p.id]) catat('err', 'ID <b>' + p.id + '</b> dipakai lebih dari satu pegawai.', lokasi);
      idTerpakai[p.id] = true;
      if (!p.nip) catat('wrn', 'Pegawai <b>' + p.nama + '</b> tidak punya NIP.', lokasi);
    });

    DAFTAR_REGU.forEach(function (regu) {
      const anggota = pegawaiKategori('Regu ' + regu, aktif);
      const ketua = anggota.filter(function (p) { return p.ketua; });

      if (!anggota.length) {
        catat('err', 'Regu <b>' + regu + '</b> tidak punya anggota aktif.', SHEET.REGU_MAPPING);
      } else if (ketua.length === 0) {
        catat('err', 'Regu <b>' + regu + '</b> belum punya ketua (kolom <code>ketua</code> belum dicentang).',
              SHEET.REGU_MAPPING);
      } else if (ketua.length > 1) {
        catat('err', 'Regu <b>' + regu + '</b> punya ' + ketua.length + ' ketua: ' +
              ketua.map(function (p) { return p.nama; }).join(', '), SHEET.REGU_MAPPING);
      } else {
        catat('ok', 'Regu <b>' + regu + '</b>: ' + anggota.length + ' orang, ketua ' + ketua[0].nama + '.');
      }
    });

    const admin = pegawaiKategori('Admin', aktif);
    if (!admin.length) catat('err', 'Kategori <b>Admin</b> tidak punya anggota aktif.', SHEET.REGU_MAPPING);
    else catat('ok', 'Admin: ' + admin.length + ' orang.');
  }

  // --- Jangkar ---
  if (pola && !pola.masalah.length) {
    try {
      const hasilJangkar = bacaJangkar(pola);
      hasilJangkar.masalah.forEach(function (m) { catat('err', m, SHEET.JANGKAR); });

      const kurang = DAFTAR_REGU.filter(function (r) { return !hasilJangkar.perRegu[r]; });
      if (kurang.length) {
        catat('err', 'Jangkar belum lengkap untuk regu: <b>' + kurang.join(', ') + '</b>.', SHEET.JANGKAR);
      } else {
        const ringkas = DAFTAR_REGU.map(function (r) {
          return r + '=' + hasilJangkar.perRegu[r].shiftAwal;
        }).join(', ');
        catat('ok', 'Jangkar lengkap: ' + ringkas + '<span class="lok">Acuan ' +
              tanggalIndo(hasilJangkar.perRegu[DAFTAR_REGU[0]].tanggal) + '</span>');

        // Dua regu di posisi siklus yang sama = shift-nya akan selalu kembar
        const perIndex = {};
        DAFTAR_REGU.forEach(function (r) {
          const idx = indexPolaPada(hasilJangkar.perRegu[r], hasilJangkar.perRegu[DAFTAR_REGU[0]].tanggal, pola.panjang);
          (perIndex[idx] = perIndex[idx] || []).push(r);
        });
        Object.keys(perIndex).forEach(function (idx) {
          if (perIndex[idx].length > 1) {
            catat('wrn', 'Regu <b>' + perIndex[idx].join(' dan ') + '</b> berada di posisi siklus yang sama, ' +
                  'jadi shift-nya akan selalu identik setiap hari.', SHEET.JANGKAR);
          }
        });
      }
    } catch (e) {
      catat('err', 'Jangkar: ' + e.message);
    }
  } else {
    catat('wrn', 'Jangkar belum diperiksa karena Pola_Siklus masih bermasalah.', SHEET.JANGKAR);
  }

  // --- Sheet lama yang menyesatkan ---
  if (ambilSpreadsheet().getSheetByName('Shift_Pattern')) {
    catat('wrn', 'Sheet <b>Shift_Pattern</b> masih ada dan urutannya (Pagi-Siang-Malam) berbeda ' +
          'dari siklus sebenarnya. Sheet itu tidak dipakai kode mana pun — sebaiknya di-rename ' +
          'jadi <code>_ARSIP_Shift_Pattern</code>.');
  }

  try { const libur=bacaHariLibur(cfg.indexBulan,cfg.tahun); const mesin=muatMesinJadwal(); const pl=bacaKodePelapis(); const mut=bacaMutasiBulan(kodePeriode(cfg)); const st=bangunJadwalGabungan(cfg,mesin,pl,pegawaiLapangan(),pegawaiAdmin(),libur,mut); validasiStruktur_(st,mesin,pl); catat('ok','Struktur kolom dan ID valid.'); if(mut.length) catat('ok','Mutasi_Bulan aktif periode ini: '+mut.length+' aturan.'); if(!libur.liburNasional.length && !libur.cutiBersama.length)catat('wrn','Daftar hari libur periode ini kosong. Pastikan kalender sudah diisi.'); } catch(e){catat('err',e.message);}
  cekPejabatCutiPreflight_(daftarPegawai, catat);
  cekAksesDrivePreflight_(cfg, catat);
  tampilkanHasilPreflight(temuan);
  return temuan;
}

function cekPejabatCutiPreflight_(daftarPegawai, catat) {
  if (!daftarPegawai || !daftarPegawai.length) return;
  const aktif = daftarPegawai.filter(function (p) { return p.aktif; });
  const sudahDicek = {};
  let jumlahMasalah = 0;

  aktif.forEach(function (p) {
    const kunci = teksNormal(p.jabatan) + '||' + teksNormal(p.jenis);
    if (!p.jabatan || sudahDicek[kunci]) return;
    sudahDicek[kunci] = true;
    try {
      cariPejabatCuti(p.jabatan, p.jenis);
    } catch (e) {
      jumlahMasalah++;
      catat('wrn', e.message, SHEET.PEJABAT_CUTI);
    }
  });

  if (jumlahMasalah === 0) {
    catat('ok', 'Mapping <b>Pejabat_Cuti</b> lengkap untuk seluruh kombinasi jabatan &amp; status pegawai aktif.');
  }
}

function cekAksesDrivePreflight_(cfg, catat) {
  if (!cfg) return;
  let cache = null;
  try { cache = CacheService.getUserCache(); } catch (e) { /* abaikan */ }

  function cekItemDrive(id, tipe) {
    const kunci = 'pf_drv_' + tipe + '_' + id;
    if (cache) {
      const hit = cache.get(kunci);
      if (hit) return { ok: true, nama: hit };
    }
    const nama = tipe === 'folder'
      ? DriveApp.getFolderById(id).getName()
      : DriveApp.getFileById(id).getName();
    if (cache) {
      try { cache.put(kunci, nama, 1800); } catch (e) { /* abaikan */ }
    }
    return { ok: true, nama: nama };
  }

  const daftarFile = [
    { kunci: 'id_template_nota', id: cfg.idTemplateNota, label: 'Template Nota Dinas Cuti' },
    { kunci: 'id_template_permohonan', id: cfg.idTemplatePermohonan, label: 'Template Permohonan Cuti' },
    { kunci: 'id_template_persetujuan', id: cfg.idTemplatePersetujuan, label: 'Template Persetujuan Cuti' }
  ];

  daftarFile.forEach(function (item) {
    if (!item.id) {
      catat('wrn', item.label + ' belum diisi di Config (<code>' + item.kunci + '</code>). Fitur surat cuti tidak akan bisa membuat dokumen.', SHEET.CONFIG);
      return;
    }
    try {
      const res = cekItemDrive(item.id, 'file');
      catat('ok', item.label + ' dapat diakses: <b>' + res.nama + '</b>.');
    } catch (e) {
      catat('wrn', item.label + ' (<code>' + item.id + '</code>) tidak dapat diakses akun ini. Pastikan file sudah dibagikan ke akun Anda.', SHEET.CONFIG);
    }
  });

  if (!cfg.idFolderArsip) {
    catat('wrn', 'Folder arsip cuti belum diisi di Config (<code>id_folder_arsip</code>).', SHEET.CONFIG);
  } else {
    try {
      const res = cekItemDrive(cfg.idFolderArsip, 'folder');
      catat('ok', 'Folder arsip cuti dapat diakses: <b>' + res.nama + '</b>.');
    } catch (e) {
      catat('wrn', 'Folder arsip cuti (<code>' + cfg.idFolderArsip + '</code>) tidak dapat diakses akun ini.', SHEET.CONFIG);
    }
  }
}

function tampilkanHasilPreflight(temuan) {
  const jumlah = { ok: 0, wrn: 0, err: 0 };
  temuan.forEach(function (t) { jumlah[t.kelas]++; });

  const ringkas =
    '<div class="item ' + (jumlah.err ? 'err' : (jumlah.wrn ? 'wrn' : 'ok')) + '">' +
    '<b>' + (jumlah.err ? 'BELUM SIAP GENERATE' : (jumlah.wrn ? 'SIAP, dengan catatan' : 'SIAP GENERATE')) + '</b><br>' +
    jumlah.err + ' error &middot; ' + jumlah.wrn + ' peringatan &middot; ' + jumlah.ok + ' lolos</div>';

  const isi = temuan.map(function (t) {
    return '<div class="item ' + t.kelas + '">' + t.pesan +
           (t.lokasi ? '<span class="lok">' + t.lokasi + '</span>' : '') + '</div>';
  }).join('');

  tampilkanLaporan('Preflight — v' + VERSI_APLIKASI, ringkas + isi);
}

// ------------------------------------------------------------------
// GOLONGAN / PANGKAT REGU_MAPPING
// ------------------------------------------------------------------

/**
 * Tambahkan kolom:
 * V = golongan
 * W = pangkat_jabatan
 *
 * V memakai dropdown berdasarkan jenis pegawai.
 * W diisi otomatis berdasarkan pilihan V.
 */
function lengkapiGolonganPangkat() {
 const sheet=ambilSheet(SHEET.REGU_MAPPING,true);
 const cols=pastikanKolom_(sheet,['golongan','pangkat_jabatan']);
 for(let row=2;row<=sheet.getLastRow();row++) perbaruiPangkat_(sheet,row,cols);
 return {kelas:'ok',pesan:'Kolom golongan/pangkat ditemukan berdasarkan header; kolom lain dipertahankan.'};
}

/**
 * Saat golongan di Regu_Mapping diubah,
 * isi pangkat_jabatan secara otomatis.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  const namaSheet = sheet.getName();

  // Fast-path: hanya proses jika sheet adalah Jadwal-YYYY-MM atau Regu_Mapping
  if (/^Jadwal-\d{4}-\d{2}$/.test(namaSheet)) {
    tanganiEditJadwal(e);
    return;
  }
  if (namaSheet !== SHEET.REGU_MAPPING) return;
  if (e.range.getLastRow() < 2) return;

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(normalisasiHeader);
  const cols = {};
  headers.forEach(function (h, i) { if (h) cols[h] = i + 1; });
  if (!cols.jenis || !cols.golongan || !cols.pangkat_jabatan) return;

  const first = e.range.getColumn();
  const last = e.range.getLastColumn();
  if (![cols.jenis, cols.golongan].some(function (c) { return c >= first && c <= last; })) return;

  for (let r = Math.max(2, e.range.getRow()); r <= e.range.getLastRow(); r++) {
    perbaruiPangkat_(sheet, r, cols);
  }
}