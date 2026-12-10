/**
 * 15_Util.gs — Pembuat Jadwal v4.0
 *
 * Helper umum. Tidak tahu apa-apa soal jadwal, shift, atau regu.
 */

// ------------------------------------------------------------------
// SHEET & IN-MEMORY EXECUTION CACHE
// ------------------------------------------------------------------

let _CACHE_SS = null;
let _CACHE_SHEET = {};
let _CACHE_TABEL = {};

/** Bersihkan cache pembacaan tabel setelah ada penulisan ke sheet master/config. */
function invalidasiCacheTabel(namaSheet) {
  if (!namaSheet) {
    _CACHE_SHEET = {};
    _CACHE_TABEL = {};
    return;
  }
  delete _CACHE_SHEET[namaSheet];
  Object.keys(_CACHE_TABEL).forEach(function (k) {
    if (k.indexOf(namaSheet + '::') === 0) delete _CACHE_TABEL[k];
  });
}

function ambilSpreadsheet() {
  if (!_CACHE_SS) _CACHE_SS = SpreadsheetApp.getActiveSpreadsheet();
  return _CACHE_SS;
}

/**
 * Ambil sheet by nama (di-cache per eksekusi).
 * @param {string} nama
 * @param {boolean} wajib kalau true, lempar error bila tidak ada
 * @return {Sheet|null}
 */
function ambilSheet(nama, wajib) {
  let sheet = _CACHE_SHEET[nama];
  if (!sheet) {
    sheet = ambilSpreadsheet().getSheetByName(nama);
    if (sheet) _CACHE_SHEET[nama] = sheet;
  }
  if (!sheet && wajib) {
    throw new Error('Sheet "' + nama + '" tidak ditemukan. Jalankan menu Setup → Pasang Sheet Referensi.');
  }
  return sheet || null;
}

/** Header "Kode Shift" / "kode_shift" / " KODE SHIFT " → "kode_shift" */
function normalisasiHeader(nilai) {
  return String(nilai || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_');
}

/**
 * Baca sheet bertabel jadi array objek, dikunci berdasarkan HEADER (bukan
 * posisi kolom). Di-cache per eksekusi agar tidak membaca sheet berulang kali.
 *
 * @param {string} namaSheet
 * @param {{wajib?: boolean, barisHeader?: number, tanpaCache?: boolean}} opsi
 * @return {Object[]}
 */
function bacaTabel(namaSheet, opsi) {
  opsi = opsi || {};
  const wajib = opsi.wajib !== false;
  const barisHeader = opsi.barisHeader || 1;
  const kunciCache = namaSheet + '::' + barisHeader;

  if (!opsi.tanpaCache && _CACHE_TABEL[kunciCache]) {
    return _CACHE_TABEL[kunciCache].map(function (r) { return Object.assign({}, r); });
  }

  const sheet = ambilSheet(namaSheet, wajib);
  if (!sheet) return [];

  const barisTerakhir = sheet.getLastRow();
  const kolomTerakhir = sheet.getLastColumn();
  if (barisTerakhir <= barisHeader || kolomTerakhir === 0) return [];

  const nilai = sheet
    .getRange(barisHeader, 1, barisTerakhir - barisHeader + 1, kolomTerakhir)
    .getValues();

  const header = nilai[0].map(normalisasiHeader);
  const seen = {};
  header.forEach(function(h) { if (h && seen[h]) throw new Error('Header ganda di '+namaSheet+': '+h); if(h) seen[h]=true; });
  const hasil = [];

  for (let i = 1; i < nilai.length; i++) {
    const baris = nilai[i];
    if (barisKosong(baris)) continue;

    const obj = { _baris: barisHeader + i };
    for (let j = 0; j < header.length; j++) {
      if (header[j]) obj[header[j]] = baris[j];
    }
    hasil.push(obj);
  }

  _CACHE_TABEL[kunciCache] = hasil;
  return hasil.map(function (r) { return Object.assign({}, r); });
}

function barisKosong(baris) {
  for (let i = 0; i < baris.length; i++) {
    if (baris[i] !== '' && baris[i] !== null && baris[i] !== undefined) return false;
  }
  return true;
}

/** Buat sheet kalau belum ada. Tidak menyentuh sheet yang sudah ada. */
function pastikanSheetAda(nama) {
  const ss = ambilSpreadsheet();
  let sheet = ss.getSheetByName(nama);
  if (!sheet) sheet = ss.insertSheet(nama);
  return sheet;
}

/** Tulis header + baris ke sheet kosong, lalu rapikan tampilannya. */
function tulisTabelBenih(sheet, header, baris) {
  sheet.clear();
  sheet.getRange(1, 1, 1, header.length).setValues([header]);
  if (baris.length) {
    sheet.getRange(2, 1, baris.length, header.length).setValues(baris);
  }
  sheet.getRange(1, 1, 1, header.length)
    .setFontWeight('bold')
    .setBackground('#f0f4f8')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, header.length);
}

// ------------------------------------------------------------------
// KONVERSI NILAI
// ------------------------------------------------------------------

function teks(nilai) {
  return nilai === null || nilai === undefined ? '' : String(nilai).trim();
}

function teksAtas(nilai) {
  return teks(nilai).toUpperCase();
}

/** Terima TRUE, "TRUE", "YA", "Y", 1, checkbox tercentang. */
function benar(nilai) {
  if (nilai === true) return true;
  if (nilai === false || nilai === '' || nilai === null || nilai === undefined) return false;
  const t = teksAtas(nilai);
  return t === 'TRUE' || t === 'YA' || t === 'Y' || t === '1' || t === 'X' || t === 'V';
}

function angka(nilai, bawaan) {
  const n = parseInt(nilai, 10);
  return isNaN(n) ? (bawaan === undefined ? null : bawaan) : n;
}

/** "#FFF" atau "#ffcca5" → true. Selain itu false. */
function warnaValid(nilai) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(teks(nilai));
}

// ------------------------------------------------------------------
// TANGGAL
// ------------------------------------------------------------------

function zonaSkrip() {
  return Session.getScriptTimeZone();
}

/** Date → "2026-08-17" */
function keIso(tanggal) {
  return Utilities.formatDate(tanggal, zonaSkrip(), 'yyyy-MM-dd');
}

/** "2026-08-17" atau Date → Date (tengah hari lokal, aman dari geser zona). */
function keTanggal(nilai) {
  if (nilai instanceof Date) {
    return isNaN(nilai.getTime()) ? null : new Date(nilai.getFullYear(), nilai.getMonth(), nilai.getDate(),12);
  }
  const m = teks(nilai).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),12);
  return d.getFullYear()===Number(m[1]) && d.getMonth()===Number(m[2])-1 && d.getDate()===Number(m[3]) ? d : null;
}

/**
 * Ubah apa pun — Date, "2026-08-17", atau ISO string hasil JSON.parse —
 * menjadi milidetik. Infinity kalau tidak terbaca.
 *
 * Dibutuhkan karena struktur jadwal disimpan sebagai JSON: Date yang
 * ditulis dengan JSON.stringify kembali sebagai string ISO, bukan Date.
 */
function waktuTanggal(nilai) {
  if (!nilai) return Infinity;

  if (nilai instanceof Date) {
    return isNaN(nilai.getTime()) ? Infinity : nilai.getTime();
  }

  const lewatKeTanggal = keTanggal(nilai);
  if (lewatKeTanggal) return lewatKeTanggal.getTime();

  const cadangan = new Date(nilai);
  return isNaN(cadangan.getTime()) ? Infinity : cadangan.getTime();
}


/**
 * Selisih hari kalender antara dua tanggal (b - a).
 * Kedua tanggal dinormalkan ke tengah hari lebih dulu, jadi kebal DST
 * dan kebal jam yang berbeda-beda.
 */
function selisihHari(a, b) {
  const na = keTanggal(a);
  const nb = keTanggal(b);
  return Math.round((nb.getTime() - na.getTime()) / 86400000);
}

/** Date → "17 Agustus 2026" */
function tanggalIndo(tanggal) {
  const d = keTanggal(tanggal);
  return d.getDate() + ' ' + BULAN_INDO[d.getMonth()] + ' ' + d.getFullYear();
}

function namaHari(tanggal) {
  return HARI_INDO[keTanggal(tanggal).getDay()];
}

function jumlahHariBulan(tahun, indexBulan) {
  return new Date(tahun, indexBulan + 1, 0).getDate();
}

/**
 * Modulo yang selalu positif.
 * JavaScript: -31 % 8 === -7. Yang kita mau: 1.
 * Ini dipakai Jangkar untuk menghitung mundur ke bulan sebelum tanggal jangkar,
 * jadi jangan diganti dengan % biasa.
 */
function modPositif(n, m) {
  return ((n % m) + m) % m;
}

// ------------------------------------------------------------------
// DIALOG
// ------------------------------------------------------------------

function pesan(judul, isi) {
  SpreadsheetApp.getUi().alert(judul, isi, SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Dialog HTML sederhana untuk laporan yang panjang (preflight, dsb). */
function tampilkanLaporan(judul, blokHtml) {
  const html =
    '<style>' +
    'body{font:13px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;padding:14px;color:#1f2933}' +
    'h3{margin:0 0 12px;font-size:15px}' +
    '.item{padding:8px 10px;margin-bottom:6px;border-radius:5px;border-left:4px solid #ccc;background:#f7f9fb}' +
    '.ok{border-color:#2e7d32}.wrn{border-color:#f9a825;background:#fffdf3}.err{border-color:#c62828;background:#fdf5f5}' +
    '.lok{color:#6b7785;font-size:11px;display:block;margin-top:3px}' +
    '</style>' +
    '<h3>' + judul + '</h3>' + blokHtml;

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setWidth(560).setHeight(520),
    judul
  );
}

// ------------------------------------------------------------------
// RUMUS & JAM
// ------------------------------------------------------------------

var _pemisahRumusCache = null;

/**
 * Pemisah argumen rumus mengikuti locale spreadsheet.
 *
 * Di locale Indonesia, `=COUNTIF(A1:B1,"WFH")` menghasilkan #ERROR! karena
 * pemisah argumennya titik koma, bukan koma. Alih-alih menebak dari nama
 * locale, ini diuji langsung: tulis =SUM(1,2) lalu lihat hasilnya. Cara ini
 * benar di locale mana pun tanpa daftar pengecualian.
 */
function pemisahRumus(sheet) {
  if (_pemisahRumusCache) return _pemisahRumusCache;

  const sel = sheet.getRange(sheet.getMaxRows(), sheet.getMaxColumns());
  sel.setFormula('=SUM(1,2)');
  SpreadsheetApp.flush();
  _pemisahRumusCache = (sel.getValue() === 3) ? ',' : ';';
  sel.clearContent();

  return _pemisahRumusCache;
}

/**
 * Jam dari sheet bisa terbaca sebagai Date kalau selnya berformat waktu.
 * Tanpa ini, "07:30" muncul sebagai "Sat Dec 30 1899 07:30:00 GMT+0700".
 */
function jamTeks(nilai) {
  if (nilai instanceof Date) {
    return Utilities.formatDate(nilai, zonaSkrip(), 'HH.mm');
  }
  const t = teks(nilai);
  if (!t) return '';
  const cocok = t.match(/^(\d{1,2})[:.](\d{2})/);
  if (cocok) {
    const jam = cocok[1].length === 1 ? '0' + cocok[1] : cocok[1];
    return jam + '.' + cocok[2];
  }
  return t;
}

// ------------------------------------------------------------------
// WARNA
// ------------------------------------------------------------------
//
// Dipakai 17_Cetak_Html.gs untuk menurunkan warna mode gelap dari warna
// asli di Kode_Shift / Kode_Pelapis, bukan menuliskan set warna gelap
// terpisah secara hardcode. Kalau warnanya diedit di sheet, versi gelapnya
// otomatis ikut berubah tanpa menyentuh kode.

/** "#3e2b56" atau "#3eb" -> {r,g,b}, masing-masing 0-255. */
function hexKeRgb(hex) {
  const bersih = teks(hex).replace('#', '');
  const penuh = bersih.length === 3
    ? bersih.split('').map(function (c) { return c + c; }).join('')
    : bersih;
  const n = parseInt(penuh, 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** {r,g,b} (0-255) -> "#rrggbb" */
function rgbKeHex(r, g, b) {
  function dua(x) {
    const s = Math.round(Math.max(0, Math.min(255, x))).toString(16);
    return s.length === 1 ? '0' + s : s;
  }
  return '#' + dua(r) + dua(g) + dua(b);
}

/** RGB (0-255) -> HSL (h:0-360, s & l:0-100). */
function rgbKeHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const maks = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (maks + min) / 2;
  let h = 0, s = 0;

  if (maks !== min) {
    const d = maks - min;
    s = l > 0.5 ? d / (2 - maks - min) : d / (maks + min);
    switch (maks) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

/** HSL (h:0-360, s & l:0-100) -> RGB (0-255). */
function hslKeRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360; s /= 100; l /= 100;
  if (s === 0) {
    const v = l * 255;
    return { r: v, g: v, b: v };
  }
  function hue2rgb(p, q, t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: hue2rgb(p, q, h + 1 / 3) * 255,
    g: hue2rgb(p, q, h) * 255,
    b: hue2rgb(p, q, h - 1 / 3) * 255
  };
}

/** Kecerahan relatif WCAG (0-1). Dipakai memilih teks hitam/putih yang kontras. */
function kecerahanRelatif(r, g, b) {
  function lin(c) {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Rasio kontras WCAG antara dua kecerahan relatif (0-1 keduanya). */
function rasioKontras(kecerahanA, kecerahanB) {
  const terang = Math.max(kecerahanA, kecerahanB);
  const gelap = Math.min(kecerahanA, kecerahanB);
  return (terang + 0.05) / (gelap + 0.05);
}

/**
 * Pilih teks hitam pekat atau putih pekat, mana pun yang kontrasnya lebih
 * tinggi terhadap sebuah warna latar — bukan lewat ambang batas kira-kira,
 * karena warna jenuh bertingkat sedang (mis. cyan, oranye) bisa terlihat
 * "cukup terang" padahal kontrasnya terhadap putih sudah anjlok.
 */
function teksKontrasUntuk(r, g, b) {
  const kecerahanBg = kecerahanRelatif(r, g, b);
  const kontrasPutih = rasioKontras(kecerahanBg, 1);
  const kontrasHitam = rasioKontras(kecerahanBg, 0);
  return kontrasPutih >= kontrasHitam ? '#f4f4f4' : '#161616';
}

/**
 * Turunkan pasangan {bg, font} yang nyaman di atas kanvas gelap dari satu
 * warna latar terang, TANPA mengubah huenya — supaya identitas warna
 * (Pagi tetap oranye, Malam tetap ungu, dst) tetap dikenali.
 *
 * Caranya bukan membalik warna (invert), tapi mengompresi lightness ke
 * pita menengah: warna yang tadinya sangat terang (mis. Pagi #ffcca5)
 * diredupkan supaya tidak menyilaukan di latar gelap, dan warna yang
 * tadinya gelap (mis. Malam #3e2b56) diterangkan sedikit supaya tidak
 * lenyap ditelan latar. Saturasi dinaikkan tipis untuk mengimbangi supaya
 * warnanya tidak terasa pudar. Warna teksnya dihitung ulang dari kontras
 * WCAG terhadap latar BARU — warna teks lama tidak dipakai lagi karena itu
 * dipilih untuk latar versi terang.
 */
function warnaUntukGelap(hexBg) {
  const rgb = hexKeRgb(hexBg);
  const hsl = rgbKeHsl(rgb.r, rgb.g, rgb.b);

  const L_MIN = 30, L_MAX = 62;
  const lBaru = L_MIN + (hsl.l / 100) * (L_MAX - L_MIN);
  const sBaru = Math.min(92, hsl.s * 1.15);

  const rgbBaru = hslKeRgb(hsl.h, sBaru, lBaru);
  const bg = rgbKeHex(rgbBaru.r, rgbBaru.g, rgbBaru.b);
  const font = teksKontrasUntuk(rgbBaru.r, rgbBaru.g, rgbBaru.b);

  return { bg: bg, font: font };
}

/**
 * Buka shell dialog cetak secara INSTAN (0 pembacaan sheet/Drive sebelum dialog tampil),
 * lalu muat dokumen HTML secara asynchronous lewat google.script.run.
 * @param {'JADWAL'|'REKAP'|'PERSONIL'} jenisCetak
 * @param {string} judulDialog
 * @param {number=} tinggi
 */
function bukaDialogCetakAsync_(jenisCetak, judulDialog, tinggi) {
  const tpl = HtmlService.createTemplateFromFile('Dialog_Cetak_Html');
  tpl.jenisCetak = jenisCetak;

  SpreadsheetApp.getUi().showModalDialog(
    tpl.evaluate().setWidth(640).setHeight(tinggi || 440),
    judulDialog
  );
}

/**
 * Endpoint async yang dipanggil oleh Dialog_Cetak_Html setelah dialog terbuka.
 * @param {'JADWAL'|'REKAP'|'PERSONIL'} jenisCetak
 * @return {Object}
 */
function muatDokumenCetakAsync(jenisCetak) {
  if (jenisCetak === 'JADWAL') return siapkanPayloadCetakJadwal_();
  if (jenisCetak === 'REKAP') return siapkanPayloadCetakRekap_();
  if (jenisCetak === 'PERSONIL') return siapkanPayloadCetakPersonil_();
  throw new Error('Jenis dokumen cetak tidak dikenali: ' + jenisCetak);
}