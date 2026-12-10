/**
 * 09_Render_Jadwal.gs — Pembuat Jadwal v4.0
 *
 * Menggantikan 09_Render_Lapangan.gs dan 10_Render_Admin.gs.
 *
 * Satu menu, satu sheet, seluruh kategori. Sheet ini adalah LEMBAR KERJA:
 * tempat mengisi WFH dan tukar dinas. Dokumen resminya dibuat lewat
 * 17_Cetak_Html.gs, dan hanya di sanalah blok tanda tangan berada.
 */

function bukaDialogBuatJadwal() {
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutputFromFile('Dialog_Buat_Jadwal').setWidth(460).setHeight(430),
    'Buat / Perbarui Jadwal v' + VERSI_APLIKASI
  );
}

function ambilInfoAwalBuatJadwal() {
  const cfg = bacaConfig();
  const semuaSheet = {};
  ambilSpreadsheet().getSheets().forEach(function (s) {
    semuaSheet[s.getName()] = true;
  });
  return {
    daftarBulan: BULAN_INDO,
    bulan: cfg.bulan,
    tahun: cfg.tahun,
    ditetapkanIso: cfg.ditetapkanTgl ? keIso(cfg.ditetapkanTgl) : '',
    sheetAda: semuaSheet
  };
}

function prosesBuatJadwalCepat(payload) {
  if (!payload) throw new Error('Data form kosong.');
  const bulan = teks(payload.bulan);
  const tahun = Number(payload.tahun);
  if (BULAN_INDO.indexOf(bulan) === -1) throw new Error('Bulan tidak valid: ' + bulan);
  if (!Number.isInteger(tahun) || tahun < 2020 || tahun > 2100) {
    throw new Error('Tahun tidak valid: ' + payload.tahun);
  }

  const update = {};
  update[KUNCI.BULAN] = bulan;
  update[KUNCI.TAHUN] = tahun;

  const tglIso = teks(payload.ditetapkanIso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(tglIso)) {
    const parts = tglIso.split('-').map(Number);
    update[KUNCI.DITETAPKAN_TGL] = new Date(parts[0], parts[1] - 1, parts[2]);
  }

  simpanConfigKunci_(update);
  return jalankanGenerateJadwalInti_({ dariDialogAsync: true });
}

function simpanConfigKunci_(petaNilai) {
  const sheet = ambilSheet(SHEET.CONFIG, true);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 2) throw new Error('Sheet Config tidak lengkap.');

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(normalisasiHeader);
  const colKey = headers.indexOf('key') + 1;
  const colVal = headers.indexOf('value') + 1;
  if (!colKey || !colVal) throw new Error('Header "key" dan "value" tidak ditemukan di Config.');

  const keys = sheet.getRange(2, colKey, lastRow - 1, 1).getValues();
  const vals = sheet.getRange(2, colVal, lastRow - 1, 1).getValues();
  let adaPerubahan = false;
  keys.forEach(function (row, idx) {
    const k = teks(row[0]);
    if (k && Object.prototype.hasOwnProperty.call(petaNilai, k)) {
      vals[idx][0] = petaNilai[k];
      adaPerubahan = true;
    }
  });
  if (adaPerubahan) {
    sheet.getRange(2, colVal, vals.length, 1).setValues(vals);
    invalidasiCacheTabel(SHEET.CONFIG);
  }
}

function generateJadwal() {
  try {
    const res = jalankanGenerateJadwalInti_({ dariDialogAsync: false });
    if (res && res.laporanHtml) {
      tampilkanLaporan('Jadwal ' + res.periodeLabel, res.laporanHtml);
    }
  } catch (e) {
    pesan('Error', e.message);
  }
}

function jalankanGenerateJadwalInti_(opsi) {
  opsi = opsi || {};
  const cfg = bacaConfig();
  const mesin = muatMesinJadwal();

  if (mesin.masalah.length) {
    throw new Error(mesin.masalah.join('\n\n') + '\n\nJalankan Preflight untuk rinciannya.');
  }

  const kamusPelapis = bacaKodePelapis();
  const hariLibur = bacaHariLibur(cfg.indexBulan, cfg.tahun);
  const semuaPegawai = bacaPegawai();
  const mutasiList = bacaMutasiBulan(kodePeriode(cfg));

  const struktur = bangunJadwalGabungan(
    cfg, mesin, kamusPelapis, pegawaiLapangan(semuaPegawai), pegawaiAdmin(semuaPegawai), hariLibur, mutasiList
  );

  validasiStruktur_(struktur, mesin, kamusPelapis);
  const namaSheet = namaSheetJadwal(cfg);
  const sheet = siapkanSheetOutput(namaSheet, { tanpaAlert: !!opsi.dariDialogAsync });
  if (!sheet) return null;

  try {
    gambarJadwal(sheet, struktur, mesin, kamusPelapis, cfg);
  } finally {
    rapikanSheetOutput(sheet);
  }

  sheet.activate();
  return {
    ok: true,
    namaSheet: namaSheet,
    periodeLabel: cfg.bulan + ' ' + cfg.tahun,
    laporanHtml: rakitLaporanHasilGenerateHtml_(cfg, struktur, mesin, namaSheet)
  };
}

// ------------------------------------------------------------------
// GAMBAR
// ------------------------------------------------------------------

function gambarJadwal(sheet, struktur, mesin, kamusPelapis, cfg) {
  const blok = bagiBlok(struktur.hari.length, 16);
  const rincian = pelapisBerkolom(kamusPelapis);

  const tanggalTerbanyak = blok.reduce(function (maks, b) {
    return Math.max(maks, b.sampai - b.dari + 1);
  }, 0);
  const lebarTabel = KOLOM.TGL_AWAL + tanggalTerbanyak - 1;

  aturLebarKolom(sheet, tanggalTerbanyak, rincian.length);
  tulisJudul(sheet, 'Jadwal Kerja ' + cfg.lokasiTugas + ' Bulan ' + cfg.bulan + ' ' + cfg.tahun, lebarTabel);
  tulisBannerLembarKerja(sheet, lebarTabel);

  let baris = 5;
  const blokInfo = [];

  blok.forEach(function (b, i) {
    const terakhir = (i === blok.length - 1);
    const hasil = gambarBlok(sheet, struktur, baris, b.dari, b.sampai, {
      kamusShift:   mesin.kamusShift,
      kamusPelapis: kamusPelapis,
      rincian:      terakhir ? rincian : [],
      nomorBlok:    i + 1
    });

    blokInfo.push({
      petaBaris:            hasil.petaBaris,
      kolomTanggalTerakhir: KOLOM.TGL_AWAL + (b.sampai - b.dari)
    });

    baris = hasil.barisSetelah + 2;
  });

  const blokAkhir = blok[blok.length - 1];
  isiKolomRincian(sheet, rincian, blokInfo, KOLOM.TGL_AWAL + (blokAkhir.sampai - blokAkhir.dari) + 1);

  baris = tulisDaftarLibur(sheet, baris, cfg, struktur.hariLibur);
  baris = tulisKeteranganShift(sheet, baris + 1, mesin.kamusShift, kamusPelapis,
                               kodeShiftDipakai(struktur), lebarTabel);

  pasangValidasiJadwal(sheet, struktur, mesin.kamusShift, kamusPelapis, blokInfo, blok);
  pasangPewarnaanOtomatis(sheet, mesin.kamusShift, kamusPelapis);
  tulisMeta(sheet, struktur, mesin);
  sheet.setHiddenGridlines(true);
}

// ------------------------------------------------------------------
// DAFTAR LIBUR
// ------------------------------------------------------------------

function tulisDaftarLibur(sheet, baris, cfg, hariLibur) {
  baris = tulisSatuDaftarLibur(
    sheet, baris,
    'Libur Nasional Bulan ' + cfg.bulan + ' ' + cfg.tahun,
    hariLibur.liburNasional
  );
  return tulisSatuDaftarLibur(
    sheet, baris + 1,
    'Cuti Bersama Bulan ' + cfg.bulan + ' ' + cfg.tahun,
    hariLibur.cutiBersama
  );
}

function tulisSatuDaftarLibur(sheet, baris, judul, daftar) {
  sheet.getRange(baris, 1, 1, 3).merge();
  sheet.getRange(baris, 1)
    .setValue(judul)
    .setFontFamily(FONT).setFontSize(10).setFontWeight('bold')
    .setBackground('#c62828').setFontColor('#ffffff')
    .setHorizontalAlignment('center').setVerticalAlignment('middle');

  sheet.getRange(baris + 1, 1, 1, 3)
    .setValues([['No', 'Tanggal', 'Keterangan']])
    .setFontFamily(FONT).setFontSize(9).setFontWeight('bold')
    .setBackground('#f0f4f8')
    .setHorizontalAlignment('center').setVerticalAlignment('middle');

  if (!daftar.length) {
    sheet.getRange(baris + 2, 1, 1, 3).merge();
    sheet.getRange(baris + 2, 1)
      .setValue('- tidak ada -')
      .setFontFamily(FONT).setFontSize(9).setFontStyle('italic')
      .setHorizontalAlignment('center');
    sheet.getRange(baris, 1, 3, 3)
      .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);
    return baris + 3;
  }

  const nilai = daftar.map(function (item, i) {
    return [i + 1, tanggalIndo(item.tanggal), item.keterangan];
  });

  sheet.getRange(baris + 2, 1, nilai.length, 3)
    .setValues(nilai)
    .setFontFamily(FONT).setFontSize(9).setVerticalAlignment('middle');
  sheet.getRange(baris + 2, 1, nilai.length, 2).setHorizontalAlignment('center');
  sheet.getRange(baris + 2, 3, nilai.length, 1).setHorizontalAlignment('left');
  sheet.getRange(baris, 1, nilai.length + 2, 3)
    .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  return baris + nilai.length + 2;
}

// ------------------------------------------------------------------
// LAPORAN
// ------------------------------------------------------------------

function rakitLaporanHasilGenerateHtml_(cfg, struktur, mesin, namaSheet) {
  const perKategori = struktur.grup.map(function (g) {
    return g.label + ' (' + g.baris.length + ')';
  }).join(' &rarr; ');

  const bulanDepan = new Date(cfg.tahun, cfg.indexBulan + 1, 1, 12, 0, 0);
  const sambungan = DAFTAR_REGU.filter(function (r) { return mesin.jangkar[r]; }).map(function (r) {
    return r + '=' + labelShiftPada(mesin.jangkar[r], bulanDepan, mesin.pola);
  }).join(', ');

  let html =
    '<div class="item ok"><b>' + namaSheet + '</b> berhasil dibuat.<br>' +
    jumlahBarisPegawai(struktur) + ' pegawai x ' + struktur.hari.length + ' hari' +
    '<span class="lok">Urutan: ' + perKategori + '</span></div>' +
    '<div class="item ok"><b>Sambungan ke bulan berikutnya</b><br>' +
    'Tanggal 1 ' + BULAN_INDO[bulanDepan.getMonth()] + ' ' + bulanDepan.getFullYear() + ': ' + sambungan +
    '<span class="lok">Dihitung otomatis dari jangkar.</span></div>' +
    '<div class="item wrn"><b>Sheet ini lembar kerja, bukan dokumen resmi.</b><br>' +
    'Isi WFH, DL, Cuti, atau tukar dinas langsung di selnya, lalu buat dokumen cetaknya lewat ' +
    'menu <b>2. Cetak Jadwal A4 (PDF)</b>.</div>';

  if (!cfg.ditetapkanTgl) {
    html += '<div class="item err"><b>Tanggal penetapan belum diisi</b><br>' +
            'Sheet Beranda, kunci <code>ditetapkan_tgl</code>. Kalau dibiarkan kosong, ' +
            'dokumen cetak akan memakai tanggal 1 ' + cfg.bulan + ' ' + cfg.tahun + '.</div>';
  }

  const sisa = bersihkanSheetLama(cfg);
  if (sisa.length) {
    html += '<div class="item wrn"><b>Sheet versi lama masih ada</b><br>' +
            sisa.join(', ') + '<span class="lok">Sebaiknya dihapus agar tidak tercetak keliru.</span></div>';
  }

  return html;
}

/** Deteksi sisa sheet Regu-* dan Admin-* dari versi sebelumnya. */
function bersihkanSheetLama(cfg) {
  const ss = ambilSpreadsheet();
  const sisa = [];
  [namaSheetLapangan(cfg), namaSheetAdmin(cfg)].forEach(function (nama) {
    if (ss.getSheetByName(nama)) sisa.push(nama);
  });
  return sisa;
}