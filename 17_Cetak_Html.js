/**
 * 17_Cetak_Html.gs — Pembuat Jadwal v4.0
 *
 * Membuat dokumen cetak HTML A4 landscape berisi lapangan + admin dalam
 * satu berkas.
 *
 * Seperti ekspor JSONL, sumbernya SHEET HASIL GENERATE — bukan hitungan
 * ulang dari mesin. WFH dan tukar shift diketik manual sesudah generate,
 * dan yang dicetak harus persis yang ada di sheet.
 *
 * Yang bisa diatur dari sheet Config tanpa menyentuh kode:
 *   judul_dokumen, jabatan_penandatangan, urutan_kategori,
 *   catatan_1, catatan_2, catatan_3, ...
 */

// ------------------------------------------------------------------
// ENTRY POINT
// ------------------------------------------------------------------
let _CACHE_LOGO_REKAP = null;

function logoRekapBase64() {
  if (_CACHE_LOGO_REKAP) return _CACHE_LOGO_REKAP;

  const kunciCache = 'logo_rekap_v4_' + ID_LOGO_REKAP;
  try {
    const cached = CacheService.getScriptCache().get(kunciCache);
    if (cached) {
      _CACHE_LOGO_REKAP = cached;
      return cached;
    }
  } catch (e) { /* lanjut ke DriveApp */ }

  const blob = DriveApp.getFileById(ID_LOGO_REKAP).getBlob();
  const dataUri = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
  _CACHE_LOGO_REKAP = dataUri;

  if (dataUri.length < 95000) {
    try { CacheService.getScriptCache().put(kunciCache, dataUri, 21600); } catch (e) { /* melebihi kuota cache */ }
  }
  return dataUri;
}




function cetakDokumenHtml() {
  bukaDialogCetakAsync_('JADWAL', 'Dokumen Cetak Jadwal A4', 430);
}

function siapkanPayloadCetakJadwal_() {
  const paket = muatJadwalTersimpan_();
  const cfg = paket.cfg, mesin = paket.mesin, kamusPelapis = paket.kamusPelapis, hariLibur = paket.hariLibur;
  const kelompok = susunKelompokCetak(cfg, mesin, kamusPelapis, hariLibur, paket);
  const html = rakitDokumenHtml(cfg, mesin, kamusPelapis, hariLibur, kelompok);
  return rakitOpsiDialogCetakJadwal_(html, cfg, kelompok);
}

// ------------------------------------------------------------------
// SUSUN DATA
// ------------------------------------------------------------------

/**
 * Gabungkan lapangan dan admin menjadi satu daftar kelompok, berurutan
 * sesuai kunci `urutan_kategori` di Config.
 *
 * @return {{kategori: string, baris: Object[]}[]}
 */
function susunKelompokCetak(cfg, mesin, kamusPelapis, hariLibur, paket) {
  const sheet = ambilSpreadsheet().getSheetByName(namaSheetJadwal(cfg));
  if (!sheet) return [];

  const grid = bacaGridJadwal(sheet, cfg.jumlahHari);
  paket=paket || muatJadwalTersimpan_();
  const struktur=paket.struktur;

  return struktur.grup.map(function (grup) {
    const perLabel = petaLabelKonteks(mesin.kamusShift, grup.konteks);

    return {
      kategori: grup.label,
      baris: grup.baris.map(function (item) {
        const barisGrid = grid[item.pegawai.id || item.pegawai.nama] || {};
        return {
          pegawai: item.pegawai,
          sel: struktur.hari.map(function (h, i) {
            const hasil = resolusiSel(barisGrid[h.tgl], item.sel[i].kode, perLabel, kamusPelapis);
            return { kode: hasil.kode, pelapis: hasil.pelapis, status: hasil.status };
          })
        };
      })
    };
  });
}

// ------------------------------------------------------------------
// RAKIT HTML
// ------------------------------------------------------------------

function rakitDokumenHtml(cfg, mesin, kamusPelapis, hariLibur, kelompok) {
  const blok = bagiBlok(cfg.jumlahHari, cfg.modeCetak==='1_halaman' ? cfg.jumlahHari : 16);
  const hari = daftarHariBulan(cfg, hariLibur.peta);
  const rincian = pelapisBerkolom(kamusPelapis);

  const judulHalaman = cfg.judulDokumen + ' - ' + cfg.lokasiTugas + ' - ' +
                       cfg.bulan + ' ' + cfg.tahun;

  let isi = '';

  blok.forEach(function (b, i) {
    const terakhir = (i === blok.length - 1);
    if (i > 0) isi += '<div class="page-break"></div>';

    isi += '<section class="jadwal-grup">';
    isi += bagianKepala(cfg, i + 1, blok.length);
    isi += gambarTabelCetak(cfg, mesin, kamusPelapis, kelompok, hari, b, terakhir ? rincian : []);

    // Kotak SHIFT dan daftar libur diletakkan di halaman PERTAMA.
    if (i === 0) {
      isi += bagianShiftDanLibur(mesin, kamusPelapis, hariLibur, kelompok);
    }

    if (terakhir) {
      isi += '<div class="last-page">' + bagianBawah(cfg) + '</div>';
    }
    isi += '</section>';
  });

  return '<!doctype html><html lang="id"><head><meta charset="utf-8">' +
         '<title>' + escapeHtml(judulHalaman) + '</title>' +
         '<style>' + gayaCetak(mesin.kamusShift, kamusPelapis) + '</style></head><body>' +
         '<div class="sheet">' + isi + '</div></body></html>';
}

/**
 * Halaman pertama memakai kepala penuh; halaman berikutnya satu baris.
 *
 * Kepala tidak dihapus sama sekali walaupun itu menghemat 5mm lagi:
 * dokumen ini difotokopi dan dipindai, dan halaman yang terlepas dari
 * pasangannya harus tetap bisa dikenali.
 */
function bagianKepala(cfg, halaman, totalHalaman) {
  if (halaman === 1) {
    return '<div class="header">' +
      '<div class="instansi">' + escapeHtml(cfg.lokasiTugas) + '</div>' +
      '<div class="title">' + escapeHtml(cfg.judulDokumen) + '</div>' +
      '<div class="period">Periode ' + escapeHtml(cfg.bulan + ' ' + cfg.tahun) + '</div>' +
      '</div>';
  }

  return '<div class="header-min">' +
    escapeHtml(cfg.lokasiTugas) + ' &mdash; ' + escapeHtml(cfg.judulDokumen) +
    ' &mdash; ' + escapeHtml(cfg.bulan + ' ' + cfg.tahun) +
    ' &mdash; hal. ' + halaman + '/' + totalHalaman + '</div>';
}

function gambarTabelCetak(cfg, mesin, kamusPelapis, kelompok, hari, blok, rincian) {
  const kamus = mesin.kamusShift;
  const jumlahTanggal = blok.sampai - blok.dari + 1;
  const jumlahKolom = 3 + jumlahTanggal + rincian.length;

  let h = '<div class="block-label">Tanggal ' + hari[blok.dari].tgl +
          ' s.d. ' + hari[blok.sampai].tgl + '</div>' +
          '<div class="table-wrap"><table class="schedule"><thead><tr>' +
          '<th class="st-no">No</th>' +
          '<th class="st-name">Nama</th>' +
          '<th class="st-nip">NIP/NIK</th>';

  for (let i = blok.dari; i <= blok.sampai; i++) {
    h += '<th class="day"><span class="date-num">' + hari[i].tgl + '</span>' +
         '<span class="date-day">' + escapeHtml(hari[i].namaHari) + '</span></th>';
  }
  rincian.forEach(function (p) {
    h += '<th class="wfh">' + escapeHtml(p.kode) + '<br><span class="sub">sebulan</span></th>';
  });
  h += '</tr></thead><tbody>';

  let nomor = 0;

  kelompok.forEach(function (grup) {
    h += '<tr class="category-row"><td colspan="' + jumlahKolom + '">' +
         escapeHtml(grup.kategori) + '</td></tr>';

    grup.baris.forEach(function (item) {
      const p = item.pegawai;
      nomor++;

      h += '<tr class="' + (p.ketua ? 'ketua' : '') + '">' +
           '<td class="no st-no">' + nomor + '</td>' +
           '<td class="person st-name">' + escapeHtml(p.nama) + '</td>' +
           '<td class="nip st-nip">' + escapeHtml(p.nipLengkap) + '</td>';

      for (let i = blok.dari; i <= blok.sampai; i++) {
        h += selCetak(item.sel[i], kamus, kamusPelapis);
      }

      rincian.forEach(function (pelapis) {
        let jumlah = 0;
        item.sel.forEach(function (s) { if (s.pelapis === pelapis.kode) jumlah++; });
        h += '<td class="wfh angka">' + jumlah + '</td>';
      });

      h += '</tr>';
    });
  });

  return h + '</tbody></table></div>';
}

/**
 * Satu sel jadwal.
 *
 * Sel ber-pelapis memakai latar warna pelapis, tetapi warna teksnya
 * mengikuti shift dasar dan shift dasarnya dicetak kecil di bawah kodenya.
 * Dengan begitu WFH langsung terlihat tanpa menghapus informasi bahwa
 * hari itu sebenarnya shift Malam.
 */
function selCetak(sel, kamusShift, kamusPelapis) {
  if(!sel.kode) return '<td class="shift" style="background:#ffcdd2;color:#900">?</td>'; 
  const dasar = kamusShift.perKode[sel.kode];
  const dataKode = ' data-kode="' + atributAman(sel.kode) + '"';

  if (sel.pelapis) {
    const p = kamusPelapis.perKode[sel.pelapis];
    const bg = p ? p.warnaBg : '#ffd54f';
    const fg = p ? p.warnaFont : '#4a3800';

    // Shift dasar ditandai strip warna di tepi kiri, bukan tulisan kecil
    // di baris kedua.
    //
    // Alasannya bukan estetika: tinggi baris ditentukan sel TERTINGGI, dan
    // sel dua baris memaksa seluruh baris ikut tinggi. Di bulan dengan
    // banyak WFH, itu membuat penghematan tinggi baris tidak berlaku sama
    // sekali dan dokumen tumpah ke halaman ketiga. Dengan strip, semua sel
    // setinggi satu baris tanpa kecuali.
    const warnaDasar = dasar ? dasar.warnaBg : '#ffffff';

    // data-kode / data-pelapis TIDAK memengaruhi tampilan di mode terang
    // atau di hasil cetak sama sekali — warnanya tetap datang dari style
    // inline seperti sebelumnya. Keduanya murni kail bagi aturan warna
    // mode gelap di gayaCetakGelap(), karena CSS tidak bisa membaca warna
    // dari atribut style untuk membedakan sel mana kode shift/pelapisnya.
    return '<td class="shift pelapis"' + dataKode + ' data-pelapis="' + atributAman(sel.pelapis) +
           '" style="background:' + bg + ';color:' + fg +
           ';--dasar:' + warnaDasar + '" title="' +
           escapeHtml((dasar ? dasar.label : sel.kode) + ' \u2014 ' + sel.pelapis) + '">' +
           '<span class="shift-main">' + escapeHtml(sel.pelapis) + '</span></td>';
  }

  const bg = dasar ? dasar.warnaBg : '#ffffff';
  const fg = dasar ? dasar.warnaFont : '#000000';
  return '<td class="shift"' + dataKode + ' style="background:' + bg + ';color:' + fg + '">' +
         '<span class="shift-main">' + escapeHtml(dasar ? dasar.labelSel : sel.kode) + '</span></td>';
}

/** Kode -> nilai atribut HTML/CSS yang aman: huruf besar, non-alfanumerik jadi "_". */
function atributAman(nilai) {
  return teks(nilai).toUpperCase().replace(/[^A-Z0-9]/g, '_') || 'X';
}

/** Kotak SHIFT dan tabel hari libur, berdampingan. */
function bagianShiftDanLibur(mesin, kamusPelapis, hariLibur, kelompok) {
  const dipakai = {};
  const pelapisDipakai = {};

  kelompok.forEach(function (g) {
    g.baris.forEach(function (b) {
      b.sel.forEach(function (s) {
        dipakai[s.kode] = true;
        if (s.pelapis) pelapisDipakai[s.pelapis] = true;
      });
    });
  });

  let kotak = '';

  mesin.kamusShift.daftar.forEach(function (item) {
    if (!dipakai[item.kode]) return;
    const jam = item.jamMulai ? item.jamMulai + ' - ' + item.jamSelesai : 'Tidak masuk kerja';
    kotak += '<div class="legend-item">' +
      '<span class="swatch" data-kode="' + atributAman(item.kode) + '" style="background:' + item.warnaBg +
      ';color:' + item.warnaFont + '">' +
      escapeHtml(item.labelSel) + '</span>' +
      '<span class="legend-text"><strong>' + escapeHtml(item.label) + '</strong><br>' +
      escapeHtml(jam) + '</span></div>';
  });

  // Pelapis hanya muncul kalau benar-benar terpakai bulan ini.
  kamusPelapis.daftar.forEach(function (p) {
    if (!pelapisDipakai[p.kode]) return;
    kotak += '<div class="legend-item">' +
      '<span class="swatch pelapis" data-pelapis="' + atributAman(p.kode) + '" style="background:' + p.warnaBg +
      ';color:' + p.warnaFont + ';--dasar:#3e2b56">' + escapeHtml(p.kode) + '</span>' +
      '<span class="legend-text"><strong>' + escapeHtml(p.label) + '</strong><br>' +
      'Strip kiri = warna shift dasarnya</span></div>';
  });

  let h = '<div class="legend-area"><div class="legend">' +
          '<div class="subhead">SHIFT</div>' +
          '<div class="legend-grid">' + kotak + '</div></div>';

  // Nama `kelompok` sudah dipakai parameter fungsi ini untuk kelompok
  // pegawai. Variabel libur diberi nama sendiri agar tidak bentrok.
  const grupLibur = kelompokkanLibur(
    hariLibur.liburNasional.concat(hariLibur.cutiBersama)
  );

  if (grupLibur.length) {
    // Di atas 8 baris, daftar dipecah dua kolom. Batas amannya naik dari
    // 12 ke 25 baris tanpa menambah halaman. Praktis tidak pernah terpicu
    // dengan pengelompokan aktif, tapi biayanya nol saat tidak terpakai.
    const kelas = grupLibur.length > 8 ? 'holiday dua-kolom' : 'holiday';

    h += '<div class="' + kelas + '"><div class="subhead">Libur Nasional dan Cuti Bersama</div>' +
         '<table><thead><tr><th>Tanggal</th><th>Keterangan</th></tr></thead><tbody>';

    grupLibur.forEach(function (g) {
      h += '<tr><td class="tgl">' + escapeHtml(rentangTanggalIndo(g.awal, g.akhir)) + '</td>' +
           '<td>' + escapeHtml(g.keterangan) + ' <em>(' + escapeHtml(g.jenis) + ')</em></td></tr>';
    });
    h += '</tbody></table></div>';
  }

  return h + '</div>';
}

/**
 * Bagian bawah dokumen: catatan di kiri, tanda tangan di kanan.
 *
 * Dua kolom sejajar, bukan bertumpuk. Catatan menempel langsung di bawah
 * kotak SHIFT sehingga terbaca sebagai satu kesatuan keterangan, dan
 * tingginya tidak lagi mendorong dokumen menjadi satu halaman ekstra.
 */
/**
 * Gabungkan hari libur berurutan yang keterangannya sama menjadi satu baris.
 *
 * "20 s/d 24 Maret 2026 - Idulfitri 1447 Hijriah" alih-alih lima baris
 * terpisah. Pola libur Indonesia hampir selalu Libur Nasional diapit Cuti
 * Bersama untuk peristiwa yang sama, jadi jenisnya sengaja TIDAK ikut
 * menentukan pemisahan - kalau ikut, justru rentetan Idulfitri yang paling
 * butuh diringkas malah tidak tergabung sama sekali.
 *
 * Rincian tanggal mana yang Libur Nasional dan mana Cuti Bersama tetap
 * terbaca di grid: sel LN merah, sel CB oranye, per tanggal.
 *
 * @return {{awal: Date, akhir: Date, keterangan: string, jenis: string}[]}
 */
function kelompokkanLibur(daftar) {
  const urut = daftar.slice().sort(function (a, b) { return a.tanggal - b.tanggal; });
  const hasil = [];

  urut.forEach(function (item) {
    const sebelumnya = hasil[hasil.length - 1];
    const berurutan = sebelumnya &&
      teks(sebelumnya.keterangan) === teks(item.keterangan) &&
      selisihHari(sebelumnya.akhir, item.tanggal) === 1;

    if (berurutan) {
      sebelumnya.akhir = item.tanggal;
      if (sebelumnya.golongan.indexOf(item.golongan) === -1) {
        sebelumnya.golongan.push(item.golongan);
      }
      return;
    }

    hasil.push({
      awal:       item.tanggal,
      akhir:      item.tanggal,
      keterangan: teks(item.keterangan),
      golongan:   [item.golongan]
    });
  });

  return hasil.map(function (g) {
    // Libur Nasional selalu disebut lebih dulu
    const urutJenis = [GOLONGAN.LIBUR_NASIONAL, GOLONGAN.CUTI_BERSAMA];
    const label = urutJenis
      .filter(function (j) { return g.golongan.indexOf(j) !== -1; })
      .map(function (j) { return j === GOLONGAN.CUTI_BERSAMA ? 'Cuti Bersama' : 'Libur Nasional'; });

    return {
      awal:       g.awal,
      akhir:      g.akhir,
      keterangan: g.keterangan,
      jenis:      label.join(' & ')
    };
  });
}

/** "17 Agustus 2026" untuk satu hari, "20 s/d 24 Maret 2026" untuk rentang. */
function rentangTanggalIndo(awal, akhir) {
  if (selisihHari(awal, akhir) === 0) return tanggalIndo(awal);
  const a = keTanggal(awal);
  const b = keTanggal(akhir);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return a.getDate() + ' s/d ' + tanggalIndo(b);
  }
  return tanggalIndo(a) + ' s/d ' + tanggalIndo(b);
}

function bagianBawah(cfg) {
  return '<div class="bottom-area">' +
    '<div class="notes-col">' + bagianCatatan(cfg) + '</div>' +
    '<div class="sign-col">' + bagianTandaTangan(cfg) + '</div>' +
    '</div>';
}

function bagianTandaTangan(cfg) {
  const tanggal = cfg.ditetapkanTgl
    ? tanggalIndo(cfg.ditetapkanTgl)
    : '1 ' + cfg.bulan + ' ' + cfg.tahun;

  return '<div class="signature">' +
    '<div>' + escapeHtml(cfg.tempatPengajuan || 'Demak') + ', ' + escapeHtml(tanggal) + '</div>' +
    '<div>' + escapeHtml(cfg.jabatanPenandatangan) + '</div>' +
    '<div>' + escapeHtml(cfg.lokasiTugas) + '</div>' +
    '<div class="space"></div>' +
    '<div class="name">' + escapeHtml(cfg.namaWasatpel) + '</div>' +
    '<div>' + (cfg.nipWasatpel ? 'NIP. ' + escapeHtml(cfg.nipWasatpel) : '') + '</div>' +
    '</div>';
}

function bagianCatatan(cfg) {
  if (!cfg.catatan.length) return '';
  const butir = cfg.catatan.map(function (c) {
    return '<li>' + escapeHtml(c) + '</li>';
  }).join('');
  return '<div class="footnotes"><div class="subhead">Catatan</div><ol>' +
         butir + '</ol></div>';
}

// ------------------------------------------------------------------
// GAYA
// ------------------------------------------------------------------

function gayaCetak(kamusShift, kamusPelapis) {
  return [
    '@page { size: A4 landscape; margin: 8mm; }',
    '* { box-sizing: border-box; }',
    'html, body { margin:0; padding:0; background:#fff; color:#111; }',
    'body { font-family: Arial, Helvetica, sans-serif; font-size:7pt; line-height:1.15; }',
    '.sheet { width:100%; }',
    '.header { text-align:center; margin-bottom:3mm; }',
'.header .instansi { font-size:11pt; font-weight:700; text-transform:uppercase; line-height:1.08; }',
'.header .title { font-size:15pt; font-weight:700; text-transform:uppercase; margin-top:1.8mm; line-height:1.05; }',
'.header .period { font-size:10pt; font-weight:700; margin-top:1mm; text-transform:uppercase; }',
    '.header-min { font-size:6.5pt; font-weight:700; text-transform:uppercase;',
    '  text-align:center; margin-bottom:1.4mm; letter-spacing:0.3px; }',
    '.block-label { font-size:7pt; font-weight:700; margin-bottom:0.9mm; }',
    '.table-wrap { width:100%; overflow:hidden; margin-bottom:2.2mm; }',
    'table.schedule { width:100%; border-collapse:collapse; table-layout:fixed; }',
    'table.schedule th, table.schedule td { border:0.45pt solid #222; padding:0.25mm 0.3mm; vertical-align:middle; }',
    'table.schedule thead th { background:#f1f1f1; font-weight:700; text-align:center; }',
    'th.st-no, td.st-no { width:7mm; }',
    'th.st-name, td.st-name { width:50mm; }',
    'th.st-nip, td.st-nip { width:34mm; }',
    'th.day { width:auto; }',
    'th.wfh, td.wfh { width:13mm; }',
    'th.wfh .sub { font-weight:400; font-size:5pt; }',
    'td.wfh.angka { text-align:center; font-weight:700; }',
    '.date-num { display:block; font-weight:700; font-size:7pt; }',
    '.date-day { display:block; font-size:5.3pt; font-weight:700; margin-top:0.4mm; }',
    'td.person { font-size:6.0pt; text-align:left; padding-left:1mm; overflow-wrap:anywhere; }',
    'td.nip { font-size:5.6pt; text-align:center; white-space:nowrap; letter-spacing:-0.1px; }',
    'td.no { text-align:center; }',
    'td.shift { text-align:center; font-weight:700; height:3.6mm; position:relative; }',
    '.shift-main { display:block; font-size:6.1pt; }',
    'td.shift.pelapis::before, .swatch.pelapis::before { content:""; position:absolute;',
    '  left:0; top:0; bottom:0; width:1.5mm; background:var(--dasar);',
    '  border-right:0.3pt solid rgba(0,0,0,.4); }',
    '.swatch.pelapis { position:relative; padding-left:1.5mm; }',
    'tr.ketua td.person, tr.ketua td.nip { font-weight:700; }',
    '.category-row td { background:#e7e7e7 !important; color:#111 !important;',
    '  font-weight:700; text-align:left; padding:0.4mm 1.0mm; letter-spacing:.2px; }',
    '.legend-area { display:flex; gap:3mm; align-items:flex-start; margin-top:2mm; }',
    '.legend { flex:1; }',
    '.holiday { width:82mm; }',
    '.subhead { font-size:7pt; font-weight:700; margin-bottom:0.8mm; text-transform:uppercase; }',
    '.legend-grid { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:1mm; }',
    '.legend-item { border:0.4pt solid #555; padding:0.65mm 0.8mm; display:flex; gap:1mm;',
    '  align-items:center; min-height:7.5mm; }',
    '.swatch { width:7mm; height:5mm; border:0.4pt solid #555; flex:0 0 auto; display:flex;',
    '  align-items:center; justify-content:center; font-weight:700; font-size:5.5pt; }',
    '.legend-text { min-width:0; font-size:5.3pt; }',
    '.legend-text strong { font-size:5.6pt; }',
    '.holiday table { width:100%; border-collapse:collapse; }',
    '.holiday th, .holiday td { border:0.4pt solid #333; padding:0.7mm; font-size:5.4pt; }',
    '.holiday th { background:#f1f1f1; text-align:center; }',
    '.holiday td.tgl { white-space:nowrap; width:26mm; }',
    '.holiday.dua-kolom { width:110mm; }',
    '.holiday.dua-kolom thead { display:none; }',
    '.holiday.dua-kolom tbody { display:grid; grid-template-columns:1fr 1fr; }',
    '.holiday.dua-kolom tr { display:grid; grid-template-columns:26mm 1fr;',
    '  border:0.4pt solid #333; }',
    '.holiday.dua-kolom td { border:0; border-right:0.4pt solid #333; }',
    '.holiday.dua-kolom td:last-child { border-right:0; }',
    '.bottom-area { display:flex; gap:5mm; align-items:flex-start; margin-top:2.5mm; }',
    '.notes-col { flex:1; min-width:0; }',
    '.sign-col { width:80mm; flex:0 0 auto; }',
    '.signature { text-align:left; font-size:7pt; line-height:1.3; }',
    '.signature .space { height:18mm; }',
    '.signature .name { font-weight:700; text-decoration:underline; }',
    '.footnotes { font-size:5.8pt; }',
    '.footnotes ol { margin:0.6mm 0 0; padding-left:4.5mm; }',
    '.footnotes li { margin-bottom:0.8mm; }',
    '.page-break { break-before:page; page-break-before:always; }',
    '.last-page { break-inside:avoid; page-break-inside:avoid; }',
    '@media screen { body { padding:10mm; background:#eee; }',
    '  .sheet { max-width:281mm; margin:0 auto; background:#fff; padding:8mm;',
    '  box-shadow:0 0 4mm rgba(0,0,0,.15); } }',
    '@media print { .sheet { width:100%; } }'
  ].concat(gayaCetakGelap(kamusShift, kamusPelapis)).join('\n');
}

/**
 * Blok CSS mode gelap, dibungkus `@media screen and (prefers-color-scheme: dark)`.
 *
 * Sengaja dibatasi ke `screen`: dokumen ini dibuka dulu di layar (lewat
 * berkas HTML hasil salin) sebelum dicetak, dan hasil cetak A4 harus tetap
 * memakai versi terang apa pun tema OS pembacanya — supaya yang tercetak
 * dan ditandatangani selalu identik dengan sebelumnya. Kalau blok ini ikut
 * kena saat mencetak, kontras dan warnanya bisa berubah dari yang sudah
 * disetujui.
 *
 * Warna tiap kode shift dan pelapis TIDAK ditulis ulang di sini sebagai
 * angka gelap terpisah — dihitung dari warna aslinya lewat warnaUntukGelap()
 * (15_Util.gs), supaya identitas warnanya (hue) tetap sama dan otomatis
 * ikut berubah kalau warnanya diedit di sheet Kode_Shift / Kode_Pelapis.
 * `!important` dipakai karena warna sel & swatch ditulis lewat style
 * inline (lihat selCetak, bagianShiftDanLibur) yang normalnya lebih
 * spesifik dari aturan CSS mana pun kecuali yang ber-!important.
 */
function gayaCetakGelap(kamusShift, kamusPelapis) {
  const baris = [
    // Kanvas & struktur umum — bukan identitas shift, jadi boleh tetap.
    'body { background:#101317; color:#d7dbe0; }',
    '.sheet { background:#181c22; box-shadow:none; }',
    '.header .instansi, .header .title { color:#f2f4f6; }',
    '.header .period { color:#aab2bc; }',
    '.header-min { color:#c3c9d1; }',
    '.block-label { color:#dfe3e8; }',
    'table.schedule th, table.schedule td { border-color:#3a4048; }',
    'table.schedule thead th { background:#22272e; color:#e5e8eb; }',
    'td.person, td.nip, td.no { color:#d7dbe0; }',
    '.category-row td { background:#262c34 !important; color:#e8eaed !important; }',
    '.subhead { color:#e8eaed; }',
    '.legend-item { border-color:#454c55; background:#1d222a; }',
    '.legend-text { color:#c7cdd4; }',
    '.legend-text strong { color:#eef1f3; }',
    '.swatch { border-color:#454c55; }',
    '.holiday table, .holiday th, .holiday td { border-color:#3a4048; }',
    '.holiday th { background:#22272e; color:#e5e8eb; }',
    '.holiday td { color:#d7dbe0; }',
    '.holiday.dua-kolom tr { border-color:#3a4048; }',
    '.holiday.dua-kolom td { border-right-color:#3a4048; }',
    '.signature { color:#d7dbe0; }',
    '.signature .name { color:#f2f4f6; }',
    '.footnotes { color:#aab2bc; }'
  ];

  // Identitas warna tiap kode shift (Pagi, Siang, Malam, Libur, LN, CB, ...),
  // dihitung — bukan ditulis tangan — supaya tetap konsisten dengan sheet.
  (kamusShift ? kamusShift.daftar : []).forEach(function (item) {
    const w = warnaUntukGelap(item.warnaBg);
    const kode = atributAman(item.kode);
    baris.push('td.shift[data-kode="' + kode + '"] { background:' + w.bg + ' !important; color:' + w.font + ' !important; }');
    baris.push('.swatch[data-kode="' + kode + '"] { background:' + w.bg + ' !important; color:' + w.font + ' !important; }');
    // Strip kiri pada sel berpelapis memakai warna shift dasar — ikut
    // digelapkan supaya tidak jadi satu-satunya bagian yang masih terang.
    baris.push('td.shift.pelapis[data-kode="' + kode + '"] { --dasar:' + w.bg + '; }');
  });

  // Identitas warna tiap kode pelapis (WFH, Dinas Luar, Cuti, Sakit, ...).
  (kamusPelapis ? kamusPelapis.daftar : []).forEach(function (p) {
    const w = warnaUntukGelap(p.warnaBg);
    const kode = atributAman(p.kode);
    baris.push('td.shift.pelapis[data-pelapis="' + kode + '"] { background:' + w.bg + ' !important; color:' + w.font + ' !important; }');
    baris.push('.swatch.pelapis[data-pelapis="' + kode + '"] { background:' + w.bg + ' !important; color:' + w.font + ' !important; }');
  });

  return ['@media screen and (prefers-color-scheme: dark) {\n  ' + baris.join('\n  ') + '\n}'];
}

// ------------------------------------------------------------------
// DIALOG
// ------------------------------------------------------------------

function rakitOpsiDialogCetakJadwal_(html, cfg, kelompok) {
  const jumlahPegawai = kelompok.reduce(function (t, g) { return t + g.baris.length; }, 0);
  const ringkas = kelompok.map(function (g) {
    return escapeHtml(g.kategori) + ' (' + g.baris.length + ')';
  }).join(' &rarr; ');
  const namaBerkas = 'Jadwal Pegawai ' + cfg.bulan + ' ' + cfg.tahun + '.html';

  const peringatanHtml = cfg.ditetapkanTgl ? '' :
    '<b>Tanggal penetapan belum diisi</b><br>' +
    'Dokumen ini memakai <b>1 ' + escapeHtml(cfg.bulan + ' ' + cfg.tahun) + '</b>. ' +
    'Kalau penetapannya di tanggal lain, isi <code>ditetapkan_tgl</code> di sheet Beranda lalu cetak ulang.';

  const langkahHtml =
    '<li>Klik <b>Buka di Tab Baru</b> atau <b>Simpan sebagai HTML</b></li>' +
    '<li>Tekan <b>Ctrl+P</b> atau <b>Cmd+P</b> di browser</li>' +
    '<li>Pilih <b>Landscape</b>, kertas <b>A4</b>, dan aktifkan <b>Background graphics</b></li>';

  return {
    periodeLabel: cfg.bulan + ' ' + cfg.tahun,
    jumlahPegawai: jumlahPegawai,
    ringkasHtml: ringkas,
    peringatanHtml: peringatanHtml,
    langkahHtml: langkahHtml,
    catatanCetak: 'Tanpa Background graphics, semua warna hilang dan jadwal tercetak putih polos.',
    namaBerkas: namaBerkas,
    html: html
  };
}