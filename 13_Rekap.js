/**
 * 13_Rekap.gs — Pembuat Jadwal v3.0
 *
 * Rekapitulasi hari dan jam kerja.
 *
 * Sumbernya SHEET LEMBAR KERJA, bukan hitungan ulang dari mesin. WFH dan
 * tukar dinas diketik manual, dan rekap harus mencerminkan yang benar-benar
 * dijalankan — bukan yang seharusnya.
 *
 * Baris ditemukan lewat kolom index tersembunyi. v2.1 menebak "data mulai
 * baris 6", dan itulah sebabnya header blok kedua ikut terhitung sebagai
 * pegawai bernama "NAMA" dengan 15 hari kerja.
 */

function generateRekap() {
  try {
    const paket=muatJadwalTersimpan_();
    const cfg=paket.cfg, mesin=paket.mesin, kamusPelapis=paket.kamusPelapis;
    const hariLibur=paket.hariLibur, struktur=paket.struktur, sheetJadwal=paket.sheet;

    const hasil = hitungRekap(sheetJadwal, struktur, cfg, mesin, kamusPelapis);

    const namaSheet = namaSheetRekap(cfg);
    const sheet = siapkanSheetOutput(namaSheet);
    if (!sheet) return;

    gambarRekap(sheet, cfg, mesin, kamusPelapis, hasil);
    sheet.activate();
    laporkanRekap(cfg, hasil);

  } catch (e) {
    pesan('Error', e.message);
  }
}

// ------------------------------------------------------------------
// HITUNG
// ------------------------------------------------------------------

/**
 * Urutan kolom pelapis yang ditampilkan di rekap.
 *
 * WFH dan DL = tetap dihitung masuk.
 * CT dan SK = tidak dihitung masuk.
 */
/**
 * Pelapis yang ditampilkan sebagai kolom pada dokumen rekap.
 *
 * Berbeda dengan pelapisBerkolom():
 * - kolom_rincian = kolom pada lembar kerja jadwal
 * - kolom_rekap   = kolom pada rekapitulasi
 *
 * Keduanya sengaja dipisahkan.
 */
function pelapisUntukRekap(kamusPelapis) {
  return kamusPelapis.daftar.filter(function (p) {
    return p.kolomRekap;
  });
}

function hitungRekap(sheetJadwal, struktur, cfg, mesin, kamusPelapis) {
  const grid = bacaGridJadwal(
  sheetJadwal,
  cfg.jumlahHari,
  { bacaNote: true }
);
  const kamusShift = mesin.kamusShift;
  const rincian = pelapisBerkolom(kamusPelapis);
  const rincianRekap = pelapisUntukRekap(kamusPelapis);

  const baris = [];
  const anomali = [];

  struktur.grup.forEach(function (grup) {
    const perLabel = petaLabelKonteks(kamusShift, grup.konteks);

    grup.baris.forEach(function (item) {
      const p = item.pegawai;
      const barisGrid = grid[p.id || p.nama] || {};

      const hitung = {
  pegawai:        p,
  kategori:       grup.label,
  konteks:        grup.konteks,
  perKode:        {},
  perGolongan:    {},
  perPelapis:     {},
  tanggalPelapis: {},
  keteranganDL:   [],
  jam:             0,
  luarKantor: 0,
  totalHari:      0
};

      struktur.hari.forEach(function (h, i) {
        const dataSel = barisGrid[h.tgl];

const tertulis = dataSel
  ? dataSel.nilai
  : '';

const r = resolusiSel(
  tertulis,
  item.sel[i].kode,
  perLabel,
  kamusPelapis,
  kamusShift
);

        if (r.status === 'kosong' || r.status === 'tidak_dikenal') {
          anomali.push({
            nama:  p.nama,
            tgl:   h.tgl,
            jenis: r.status,
            isi:   teks(tertulis)
          });
          return;
        }

        const golongan = golonganEfektif(r.kode, r.pelapis, kamusShift, kamusPelapis);
        const shift = kamusShift.perKode[r.kode];

        hitung.perKode[r.kode] = (hitung.perKode[r.kode] || 0) + 1;
        hitung.perGolongan[golongan] = (hitung.perGolongan[golongan] || 0) + 1;

       if (r.pelapis) {
  hitung.perPelapis[r.pelapis] =
    (hitung.perPelapis[r.pelapis] || 0) + 1;

  if (!hitung.tanggalPelapis[r.pelapis]) {
    hitung.tanggalPelapis[r.pelapis] = [];
  }

  hitung.tanggalPelapis[r.pelapis].push(h.tgl);

  // M2 — keterangan Dinas Luar dari Note sel.
if (
  r.pelapis === 'DL' &&
  dataSel &&
  dataSel.note
) {
  hitung.keteranganDL.push({
    tanggal: h.tgl,
    isi: dataSel.note
  });
}
}


        // Jam hanya dihitung untuk hari yang benar-benar masuk.
        // WFH dan DL tetap mengikuti jam kerja shift dasarnya.
        // Cuti dan Sakit tidak dihitung sebagai jam kerja.
        if (golongan === GOLONGAN.MASUK && shift) {
          hitung.jam += shift.jamKerja;
        }

        if(golongan===GOLONGAN.MASUK && r.pelapis && kamusPelapis.perKode[r.pelapis].hitungSebagai===HITUNG_PELAPIS.IKUT_DASAR) hitung.luarKantor++;
        hitung.totalHari++;
      });

      hitung.masuk = hitung.perGolongan[GOLONGAN.MASUK] || 0;
      hitung.libur = hitung.perGolongan[GOLONGAN.LIBUR] || 0;
      hitung.liburNasional =
        hitung.perGolongan[GOLONGAN.LIBUR_NASIONAL] || 0;
      hitung.cutiBersama =
        hitung.perGolongan[GOLONGAN.CUTI_BERSAMA] || 0;

      // Hari masuk yang dijalankan dari kantor = total masuk dikurangi
      // seluruh pelapis yang tetap dihitung masuk tetapi dijalankan di luar kantor.
      hitung.masukKantor = hitung.masuk - hitung.luarKantor;

      hitung.jam = Math.round(hitung.jam * 100) / 100;
      hitung.rataMingguan =
        Math.round((hitung.jam / (cfg.jumlahHari / 7)) * 100) / 100;

      hitung.selisihHari =
        hitung.totalHari - cfg.jumlahHari;

      baris.push(hitung);
    });
  });

  return {
    baris:          baris,
    anomali:        anomali,
    kodeLapangan:   kodeShiftUntuk(kamusShift, BERLAKU.LAPANGAN)
                      .filter(function (i) {
                        return i.golongan === GOLONGAN.MASUK;
                      }),
    pelapisRincian: rincian,
    pelapisRekap:   rincianRekap
  };
}

// ------------------------------------------------------------------
// GAMBAR
// ------------------------------------------------------------------

function gambarRekap(sheet, cfg, mesin, kamusPelapis, hasil) {
  sheet.clear();

  const lapangan = hasil.baris.filter(function (b) {
    return b.konteks === BERLAKU.LAPANGAN;
  });

  const admin = hasil.baris.filter(function (b) {
    return b.konteks === BERLAKU.ADMIN;
  });

  const jumlahKolomMaks = Math.max(
    10 + hasil.kodeLapangan.length + hasil.pelapisRekap.length,
    11 + hasil.pelapisRekap.length
  );

  let baris = 1;

  sheet.getRange(baris, 1, 1, jumlahKolomMaks).merge();

  sheet.getRange(baris, 1)
    .setValue(
      'Rekapitulasi Hari dan Jam Kerja — ' +
      cfg.lokasiTugas + ' — ' +
      cfg.bulan + ' ' + cfg.tahun
    )
    .setFontFamily(FONT)
    .setFontSize(13)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.setRowHeight(baris, 26);
  baris += 2;

  if (lapangan.length) {
    baris = gambarBagianRekap(
      sheet,
      baris,
      'PETUGAS LAPANGAN',
      lapangan,
      hasil,
      cfg,
      true
    );
    baris += 1;
  }

  if (admin.length) {
    baris = gambarBagianRekap(
      sheet,
      baris,
      'ADMIN',
      admin,
      hasil,
      cfg,
      false
    );
    baris += 1;
  }

  baris = gambarCatatanRekap(
    sheet,
    baris,
    hasil,
    cfg,
    jumlahKolomMaks
  );

  const barisSetelahAnomali = gambarAnomali(
    sheet,
    baris + 1,
    hasil,
    cfg,
    jumlahKolomMaks
  );

  gambarBagianAbsensiDiRekap(
    sheet,
    (barisSetelahAnomali || (baris + 2)) + 2,
    hasil,
    cfg
  );

  simpanMetaAbsensiRekap_(sheet, cfg, hasil);

  sheet.setColumnWidth(1, 32);
  sheet.setColumnWidth(2, 230);
  sheet.setColumnWidth(3, 165);

  if (jumlahKolomMaks >= 4) {
    sheet.setColumnWidths(4, jumlahKolomMaks - 3, 74);
  }

  pangkasGridSheet_(sheet);
  sheet.setHiddenGridlines(true);
}

function gambarBagianRekap(sheet, baris, judul, daftar, hasil, cfg, lapangan) {
  const kodeShift = hasil.kodeLapangan;
  const rincian = hasil.pelapisRekap;

  // Susunan kolom
  const header = ['No', 'Nama', 'NIP'];

  if (lapangan) {
    header.push('Regu');

    kodeShift.forEach(function (k) {
      header.push(k.label);
    });
  }

  header.push('Total Masuk');

  rincian.forEach(function (p) {
    header.push(
      p.kode === 'SK'
        ? 'Sakit'
        : p.kode === 'CT'
          ? 'Cuti'
          : p.kode
    );
  });

  header.push('(Masuk Kantor)', 'Libur');

  if (!lapangan) {
    header.push('LN', 'CB');
  }

  header.push(
    'Total Hari',
    'Jam Kerja',
    'Rata2/Minggu'
  );

  const kolomRincianAwal =
    header.indexOf('Total Masuk') + 2;

  const kolomRincianJumlah =
    rincian.length + 1;

  // Judul kelompok
  sheet.getRange(
    baris,
    1,
    1,
    header.length
  ).merge();

  sheet.getRange(baris, 1)
    .setValue(judul)
    .setFontFamily(FONT)
    .setFontSize(10)
    .setFontWeight('bold')
    .setBackground('#1f2933')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('left')
    .setVerticalAlignment('middle');

  sheet.setRowHeight(baris, 20);
  baris++;

  // Header status kehadiran
  sheet.getRange(
    baris,
    kolomRincianAwal,
    1,
    kolomRincianJumlah
  ).merge();

  sheet.getRange(baris, kolomRincianAwal)
    .setValue('rincian kehadiran — bukan tambahan hari')
    .setFontFamily(FONT)
    .setFontSize(8)
    .setFontStyle('italic')
    .setBackground('#eceff1')
    .setFontColor('#546e7a')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.setRowHeight(baris, 16);
  baris++;

  // Header tabel
  sheet.getRange(
    baris,
    1,
    1,
    header.length
  ).setValues([header]);

  gayaHeader(
    sheet,
    baris,
    1,
    header.length
  );

  sheet.setRowHeight(baris, 30);

  sheet.getRange(
    baris,
    1,
    1,
    header.length
  ).setWrap(true);

  const barisHeader = baris;
  baris++;

  // Data
  const nilai = daftar.map(function (b, i) {
    const r = [
      i + 1,
      b.pegawai.nama,
      b.pegawai.nipLengkap
    ];

    if (lapangan) {
      r.push(
        b.kategori.replace(/^Regu\s*/i, '')
      );

      kodeShift.forEach(function (k) {
        r.push(b.perKode[k.kode] || 0);
      });
    }

    r.push(b.masuk);

    rincian.forEach(function (p) {
      r.push(
        b.perPelapis[p.kode] || 0
      );
    });

    r.push(
      b.masukKantor,
      b.libur
    );

    if (!lapangan) {
      r.push(
        b.liburNasional,
        b.cutiBersama
      );
    }

    r.push(
      b.totalHari,
      b.jam,
      b.rataMingguan
    );

    return r;
  });

  if (nilai.length) {
    const rentang = sheet.getRange(
      baris,
      1,
      nilai.length,
      header.length
    );

    rentang
      .setValues(nilai)
      .setFontFamily(FONT)
      .setFontSize(9)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setBorder(
        true,
        true,
        true,
        true,
        true,
        true,
        '#000000',
        SpreadsheetApp.BorderStyle.SOLID
      );

    sheet
      .getRange(baris, 2, nilai.length, 2)
      .setHorizontalAlignment('left');

    sheet
      .getRange(
        baris,
        kolomRincianAwal,
        nilai.length,
        kolomRincianJumlah
      )
      .setBackground('#f5f7f8')
      .setFontColor('#546e7a');

    const kolomTotalHari =
      header.indexOf('Total Hari') + 1;

    const kolomJam =
      header.indexOf('Jam Kerja') + 1;

    sheet
      .getRange(
        baris,
        kolomJam,
        nilai.length,
        1
      )
      .setNumberFormat('0.##');

    sheet
      .getRange(
        baris,
        kolomJam + 1,
        nilai.length,
        1
      )
      .setNumberFormat('0.##');

    // Total hari yang tidak sama dengan jumlah hari bulan
    // berarti ada sel kosong atau data yang tidak terbaca.
    daftar.forEach(function (b, i) {
      if (b.selisihHari !== 0) {
        sheet
          .getRange(
            baris + i,
            kolomTotalHari
          )
          .setBackground('#ffcdd2')
          .setFontColor('#b71c1c')
          .setFontWeight('bold');
      }
    });
  }

  sheet
    .getRange(
      barisHeader,
      1,
      nilai.length + 1,
      header.length
    )
    .setBorder(
      true,
      true,
      true,
      true,
      true,
      true,
      '#000000',
      SpreadsheetApp.BorderStyle.SOLID
    );

  return baris + nilai.length;
}

function gambarCatatanRekap(
  sheet,
  baris,
  hasil,
  cfg,
  jumlahKolom
) {
  const rincian =
    hasil.pelapisRekap
      .map(function (p) {
        return p.kode;
      })
      .join(', ');

  const tetapMasuk =
    hasil.pelapisRekap
      .filter(function (p) {
        return p.hitungSebagai ===
          HITUNG_PELAPIS.IKUT_DASAR;
      })
      .map(function (p) {
        return p.kode;
      })
      .join(', ');

  const teksCatatan = [
    'Kolom WFH/DL dihitung sebagai hari masuk; Sakit/Cuti tidak dihitung sebagai hari masuk.' +
      (rincian
        ? ' Kolom yang ditampilkan: ' + rincian + '.'
        : ''),

    'Masuk Kantor = Total Masuk dikurangi hari yang dijalankan di luar kantor' +
      (tetapMasuk
        ? ' (' + tetapMasuk + ')'
        : '') +
      '.',

    'Jam Kerja memakai jam efektif per shift dari sheet ' +
      SHEET.KODE_SHIFT +
      ' (kolom jam_kerja), bukan selisih jam masuk-pulang.',

    'Total Hari seharusnya ' +
      cfg.jumlahHari +
      '. Angka yang berbeda ditandai merah.'
  ];

  sheet
    .getRange(
      baris,
      1,
      1,
      jumlahKolom
    )
    .merge();

  sheet
    .getRange(baris, 1)
    .setValue('Catatan')
    .setFontFamily(FONT)
    .setFontSize(9)
    .setFontWeight('bold');

  baris++;

  teksCatatan.forEach(function (t, i) {
    sheet
      .getRange(
        baris + i,
        1,
        1,
        jumlahKolom
      )
      .merge();

    sheet
      .getRange(baris + i, 1)
      .setValue((i + 1) + '. ' + t)
      .setFontFamily(FONT)
      .setFontSize(8)
      .setFontColor('#546e7a');
  });

  return baris + teksCatatan.length;
}

function gambarAnomali(
  sheet,
  baris,
  hasil,
  cfg,
  jumlahKolom
) {
  if (!hasil.anomali.length) {
    sheet
      .getRange(
        baris,
        1,
        1,
        jumlahKolom
      )
      .merge();

    sheet
      .getRange(baris, 1)
      .setValue(
        'Pemeriksaan sel: tidak ada sel kosong maupun isi yang tidak dikenali.'
      )
      .setFontFamily(FONT)
      .setFontSize(9)
      .setBackground('#e8f5e9')
      .setFontColor('#1b5e20');

    return baris + 1;
  }

  sheet
    .getRange(
      baris,
      1,
      1,
      jumlahKolom
    )
    .merge();

  sheet
    .getRange(baris, 1)
    .setValue(
      'Sel bermasalah — ' +
      hasil.anomali.length +
      ' ditemukan'
    )
    .setFontFamily(FONT)
    .setFontSize(10)
    .setFontWeight('bold')
    .setBackground('#c62828')
    .setFontColor('#ffffff');

  baris++;

  sheet
    .getRange(baris, 1, 1, 4)
    .setValues([
      ['No', 'Nama', 'Tanggal', 'Masalah']
    ]);

  gayaHeader(sheet, baris, 1, 4);
  baris++;

  const nilai = hasil.anomali.map(function (a, i) {
    return [
      i + 1,
      a.nama,
      a.tgl,
      a.jenis === 'kosong'
        ? 'Sel kosong'
        : 'Isi tidak dikenali: "' + a.isi + '"'
    ];
  });

  sheet
    .getRange(
      baris,
      1,
      nilai.length,
      4
    )
    .setValues(nilai)
    .setFontFamily(FONT)
    .setFontSize(9)
    .setBorder(
      true,
      true,
      true,
      true,
      true,
      true,
      '#000000',
      SpreadsheetApp.BorderStyle.SOLID
    );

  sheet
    .getRange(
      baris,
      2,
      nilai.length,
      1
    )
    .setHorizontalAlignment('left');

  return baris + nilai.length;
}

// ------------------------------------------------------------------
// LAPORAN
// ------------------------------------------------------------------

function laporkanRekap(cfg, hasil) {
  const menyimpang =
    hasil.baris.filter(function (b) {
      return b.selisihHari !== 0;
    });

  let html =
    '<div class="item ok"><b>' +
    namaSheetRekap(cfg) +
    '</b> dibuat.<br>' +
    hasil.baris.length +
    ' pegawai, ' +
    cfg.jumlahHari +
    ' hari</div>';

  // Ringkasan jam kerja per kategori
  const perKategori = {};

  hasil.baris.forEach(function (b) {
    const k =
      perKategori[b.kategori] ||
      (perKategori[b.kategori] = {
        n: 0,
        jam: 0,
        masuk: 0
      });

    k.n++;
    k.jam += b.jam;
    k.masuk += b.masuk;
  });

  html +=
    '<table style="border-collapse:collapse;font-size:12px;margin:8px 0;width:100%">' +
      '<tr>' +
        '<th style="text-align:left;padding:3px 8px">Kelompok</th>' +
        '<th style="text-align:right;padding:3px 8px">Rata-rata hari masuk</th>' +
        '<th style="text-align:right;padding:3px 8px">Rata-rata jam</th>' +
      '</tr>';

  Object.keys(perKategori).forEach(function (k) {
    const d = perKategori[k];

    html +=
      '<tr>' +
        '<td style="padding:3px 8px">' +
          k +
        '</td>' +
        '<td style="padding:3px 8px;text-align:right">' +
          (d.masuk / d.n).toFixed(1) +
        '</td>' +
        '<td style="padding:3px 8px;text-align:right">' +
          (d.jam / d.n).toFixed(1) +
          ' jam</td>' +
      '</tr>';
  });

  html += '</table>';

  if (menyimpang.length) {
    html +=
      '<div class="item err"><b>' +
      menyimpang.length +
      ' pegawai total harinya bukan ' +
      cfg.jumlahHari +
      '</b><br>' +

      menyimpang
        .slice(0, 5)
        .map(function (b) {
          return (
            b.pegawai.nama +
            ' (' +
            b.totalHari +
            ')'
          );
        })
        .join(', ') +

      '<span class="lok">' +
      'Ditandai merah di sheet rekap.' +
      '</span></div>';
  }

  if (hasil.anomali.length) {
    html +=
      '<div class="item err"><b>' +
      hasil.anomali.length +
      ' sel bermasalah</b><br>' +
      'Rinciannya di bagian bawah sheet rekap.</div>';

  } else if (!menyimpang.length) {
    html +=
      '<div class="item ok">' +
      'Semua sel terbaca, semua total hari sesuai.' +
      '</div>';
  }

  if (hasil.cekAbsensi && hasil.cekAbsensi.aktif) {
    const denganMesin = hasil.baris.filter(function (b) { return b.absensi && b.absensi.adaDataMesin; });
    const tanpaMesin = hasil.baris.length - denganMesin.length;
    html +=
      '<div class="item ok"><b>Cek Absensi Mesin Selesai</b><br>' +
      denganMesin.length + ' pegawai tercocokkan (' + hasil.cekAbsensi.totalTap + ' tap), ' +
      tanpaMesin + ' pegawai ditandai <i>Belum Ada Data Mesin (-)</i>.' +
      '<span class="lok">Tabel ringkasan &amp; log harian ditambahkan di bawah sheet ' +
      namaSheetRekap(cfg) + ', dan otomatis siap dipakai di menu 4. Cetak Rekap A4 (PDF).</span></div>';
  }

  tampilkanLaporan(
    'Rekapitulasi ' +
    cfg.bulan +
    ' ' +
    cfg.tahun,
    html
  );
}