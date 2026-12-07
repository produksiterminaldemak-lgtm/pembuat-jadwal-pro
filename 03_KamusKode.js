/**
 * 03_KamusKode.gs — Pembuat Jadwal v3.0
 *
 * Membaca Kode_Shift, Kode_Pelapis, dan Jenis_Pegawai.
 * Setelah Slice 0, TIDAK ADA warna, jam, atau prefix NIP yang ditulis di kode.
 * Tambah kode baru = tambah baris di sheet.
 *
 * Revisi slice0.1: pembentukan pola siklus dipindah ke 05_Pola.gs.
 * File ini hanya mengurus KAMUS (apa arti sebuah kode), bukan URUTAN
 * (kode mana muncul di hari ke berapa).
 */

// ------------------------------------------------------------------
// KODE SHIFT (dasar)
// ------------------------------------------------------------------

function bacaKodeShift() {
  const baris = bacaTabel(SHEET.KODE_SHIFT, { wajib: true });
  const perKode = {};
  const daftar = [];

  baris.forEach(function (b) {
    const kode = teksAtas(b.kode);
    if (!kode) return;

    const item = {
      kode:             kode,
      label:            teks(b.label) || kode,
      // Yang ditulis di dalam sel jadwal. Dipisah dari `label` karena kolom
      // tanggal hanya selebar 48px: "Libur Nasional" tidak muat, "LN" muat.
      labelSel:         teks(b.label_sel) || pendekkanLabel(teks(b.label), kode),
      jamMulai:         jamTeks(b.jam_mulai),
      jamSelesai:       jamTeks(b.jam_selesai),
      lewatTengahMalam: benar(b.lewat_tengah_malam),
      warnaBg:          teks(b.warna_bg),
      warnaFont:        teks(b.warna_font),
      golongan:         teksAtas(b.golongan),
      berlaku:          teksAtas(b.berlaku) || BERLAKU.SEMUA,
      _baris:           b._baris
    };

    // Kolom jam_kerja menyimpan jam EFEKTIF. Kalau belum diisi, dihitung
    // dari selisih jam mulai-selesai — hasilnya jam KOTOR, dan untuk shift
    // yang punya jam istirahat angkanya akan kelebihan. Karena itu kolomnya
    // sebaiknya diisi eksplisit, bukan dibiarkan dihitung otomatis.
    const jamDiisi = teks(b.jam_kerja);
    item.jamOtomatis = (jamDiisi === '');
    item.jamKerja = item.jamOtomatis ? selisihJamShift(item) : Number(jamDiisi);
    if(!isFinite(item.jamKerja) || item.jamKerja<0 || item.jamKerja>24)throw new Error('Jam kerja tidak valid: '+kode);

    if(perKode[kode])throw new Error('Kode ganda: '+kode);
    perKode[kode] = item;
    daftar.push(item);
  });

  return { perKode: perKode, daftar: daftar };
}

/**
 * Durasi kotor sebuah shift dalam jam, dari jam mulai dan jam selesai.
 * Shift yang melewati tengah malam ditambah 24 jam agar tidak negatif.
 * Hanya dipakai sebagai cadangan bila kolom jam_kerja dikosongkan.
 */
function selisihJamShift(item) {
  if (!item.jamMulai || !item.jamSelesai) return 0;

  function keMenit(t) {
    const bagian = teks(t).split(/[.:]/);
    return (angka(bagian[0], 0) * 60) + angka(bagian[1], 0);
  }

  let selisih = keMenit(item.jamSelesai) - keMenit(item.jamMulai);
  if (selisih <= 0) selisih += 24 * 60;
  return Math.round((selisih / 60) * 100) / 100;
}

/**
 * Teks untuk di dalam sel jadwal, kalau kolom `label_sel` belum diisi.
 *
 * Kolom tanggal cuma 48px. Label sampai 6 huruf ("Malam", "Masuk", "Libur")
 * masih muat; lebih dari itu pasti terpotong, jadi lebih baik memakai
 * kodenya. Ini jaring pengaman supaya tampilan tetap benar meski migrasi
 * kolom `label_sel` belum dijalankan.
 */
function pendekkanLabel(label, kode) {
  if (!label) return kode;
  return label.length <= 6 ? label : kode;
}

/** Kode shift yang berlaku untuk konteks tertentu (LAPANGAN / ADMIN). */
function kodeShiftUntuk(kamusShift, konteks) {
  return kamusShift.daftar.filter(function (item) {
    return item.berlaku === konteks || item.berlaku === BERLAKU.SEMUA;
  });
}

// ------------------------------------------------------------------
// KODE PELAPIS (WFH, Cuti, dst)
// ------------------------------------------------------------------

function bacaKodePelapis() {
  const baris = bacaTabel(SHEET.KODE_PELAPIS, { wajib: true });
  const perKode = {};
  const daftar = [];

  baris.forEach(function (b) {
    const kode = teksAtas(b.kode);
    if (!kode) return;

    const item = {
  kode:          kode,
  label:         teks(b.label) || kode,
  warnaBg:       teks(b.warna_bg),
  warnaFont:     teks(b.warna_font),

  hitungSebagai:
    teksAtas(b.hitung_sebagai) ||
    HITUNG_PELAPIS.IKUT_DASAR,

  kolomRincian:
    benar(b.kolom_rincian),

  kolomRekap:
    benar(b.kolom_rekap),

  keterangan:
    teks(b.keterangan),

  _baris:
    b._baris
};

    if(perKode[kode])throw new Error('Kode ganda: '+kode);
    perKode[kode] = item;
    daftar.push(item);
  });

  return { perKode: perKode, daftar: daftar };
}

/** Pelapis yang minta kolom "(...)" sendiri di rekap. Contoh: WFH. */
function pelapisBerkolom(kamusPelapis) {
  return kamusPelapis.daftar.filter(function (p) { return p.kolomRincian; });
}

// ------------------------------------------------------------------
// GOLONGAN EFEKTIF — kontrak antara grid dan rekap
// ------------------------------------------------------------------

/**
 * Menentukan sebuah sel dihitung sebagai apa, setelah pelapis diperhitungkan.
 *
 * Inilah satu-satunya tempat aturan "WFH tetap dihitung masuk" hidup.
 * Rekap tidak boleh punya cabang `if (kode === 'WFH')` di dalamnya —
 * kalau ada, itu tanda aturannya bocor keluar dari sini.
 */
function golonganEfektif(kodeDasar, kodePelapis, kamusShift, kamusPelapis) {
  if (teksAtas(kodeDasar) === KODE_NONAKTIF) return GOLONGAN.NONAKTIF;
  const dasar = kamusShift.perKode[teksAtas(kodeDasar)];
  const golonganDasar = dasar ? dasar.golongan : GOLONGAN.LIBUR;

  if (!kodePelapis) return golonganDasar;

  const pelapis = kamusPelapis.perKode[teksAtas(kodePelapis)];
  if (!pelapis) return golonganDasar;

  if (pelapis.hitungSebagai === HITUNG_PELAPIS.TIDAK_MASUK) return GOLONGAN.LIBUR;
  return golonganDasar; // IKUT_DASAR
}

// ------------------------------------------------------------------
// JENIS PEGAWAI -> prefix NIP
// ------------------------------------------------------------------

function bacaJenisPegawai() {
  const baris = bacaTabel(SHEET.JENIS_PEGAWAI, { wajib: true });
  const perJenis = {};
  const daftar = [];

  baris.forEach(function (b) {
    const jenis = teksAtas(b.jenis);
    if (!jenis) return;
    const item = { jenis: jenis, prefixNip: teks(b.prefix_nip), _baris: b._baris };
    perJenis[jenis] = item;
    daftar.push(item);
  });

  return { perJenis: perJenis, daftar: daftar };
}

/**
 * Cari jenis pegawai. Cocok persis dulu; kalau meleset, ambil kecocokan
 * parsial TERPANJANG supaya "PPPK PW" tidak keburu tertangkap oleh "PPPK".
 */
function cariJenis(kamusJenis, nilaiJenis) {
  const j = teksAtas(nilaiJenis);
  if (!j) return null;
  if (kamusJenis.perJenis[j]) return kamusJenis.perJenis[j];

  let terbaik = null;
  kamusJenis.daftar.forEach(function (item) {
    if (j.indexOf(item.jenis) !== -1) {
      if (!terbaik || item.jenis.length > terbaik.jenis.length) terbaik = item;
    }
  });
  return terbaik;
}