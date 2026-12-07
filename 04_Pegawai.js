/**
 * 04_Pegawai.gs — Pembuat Jadwal v3.0
 *
 * Membaca Regu_Mapping.
 * Perubahan dari v2.1: status ketua regu dan status aktif menjadi DATA
 * (kolom checkbox), bukan hardcode `id === 'PRA-01'`. Di Juli 2026 ketua
 * Regu A adalah M Wafiq, di Agustus 2026 Andy Djunaedi — aturan berbasis ID
 * tidak akan pernah bisa mengikuti itu.
 */

/**
 * @param {{aktifSaja?: boolean}} opsi
 * @return {Object[]}
 */
function bacaPegawai(opsi) {
  opsi = opsi || {};
  const aktifSaja = opsi.aktifSaja !== false;
  const kamusJenis = bacaJenisPegawai();
  const baris = bacaTabel(SHEET.REGU_MAPPING, { wajib: true });
  const hasil = [];

  baris.forEach(function (b) {
    const nama = teks(b.nama);
    if (!nama) return;

    // Kolom "aktif" belum tentu ada di sheet lama → anggap aktif.
    const punyaKolomAktif = Object.prototype.hasOwnProperty.call(b, 'aktif');
    const aktif = punyaKolomAktif ? benar(b.aktif) : true;
    if (aktifSaja && !aktif) return;

    const jenisMentah = teks(b.jenis);
    const jenis = cariJenis(kamusJenis, jenisMentah);

    const nipBersih = teks(b.nip);
    const idPegawai = teks(b.id) || nipBersih;

  hasil.push({
  id:           idPegawai,
  nama:         nama,
  nip:          nipBersih,
  jabatan:      teks(b.jabatan),
  pendidikan:   teks(b.pendidikan),
  jenis:        jenisMentah,
  kategori:     teks(b.kategori),
  golongan:     teks(b.golongan),
  pangkat:      teks(b.pangkat_jabatan),
  tanggalLahir: keTanggal(b.tanggal_lahir),
  tmtKerja:     keTanggal(b.tmt_kerja),   // ← BARU
  ketua:        benar(b.ketua),
  aktif:        aktif,
  nipLengkap:   rakitNip(teks(b.nip), jenis),
  // --- TAMBAHAN UNTUK MILESTONE 2 ---
  namaProperCase: teks(b.nama_propercase),
  jenisKelamin:   teks(b.jenis_kelamin),
  // ----------------------------------
  _baris:       b._baris
});
  });

  const ids={};
  hasil.forEach(function(p){
    if(!p.id)throw new Error('ID atau NIP pegawai wajib diisi: '+p.nama);
    if(ids[p.id])throw new Error('ID/NIP pegawai ganda: '+p.id);ids[p.id]=true;
    if(!/^(ADMIN|REGU [ABCD])$/.test(teksAtas(p.kategori)))throw new Error('Kategori pegawai tidak dikenali: '+p.nama+' / '+p.kategori);
  });
  return hasil;
}

/** Gabungkan prefix dari Jenis_Pegawai dengan nomor NIP. */
function rakitNip(nip, itemJenis) {
  if (!nip) return '';
  if (!itemJenis || !itemJenis.prefixNip) return nip;
  return itemJenis.prefixNip + ' ' + nip;
}

/**
 * Pegawai pada satu kategori ("Regu A", "Admin", ...).
 * Ketua regu selalu diurutkan paling atas, sisanya mengikuti urutan sheet.
 */
function pegawaiKategori(kategori, daftarSemua) {
  const semua = daftarSemua || bacaPegawai();
  const target = teks(kategori).toUpperCase();

  return semua
    .filter(function (p) { return teks(p.kategori).toUpperCase() === target; })
    .sort(function (a, b) {
      if (a.ketua !== b.ketua) return a.ketua ? -1 : 1;
      return a._baris - b._baris;
    });
}

// ------------------------------------------------------------------
// SORTING PEGAWAI BERDASARKAN GOLONGAN / PANGKAT
// ------------------------------------------------------------------

/**
 * Urutan pegawai:
 *
 * 1. Pengawas Satuan Pelayanan selalu paling atas.
 * 2. Pangkat tertinggi -> terendah.
 * 3. Jika pangkat sama -> nama A-Z.
 *
 * Dipakai bersama oleh Rekap dan Dokumen Cetak.
 */
// ------------------------------------------------------------------
// SORTING PEGAWAI BERDASARKAN JENIS + PANGKAT
// ------------------------------------------------------------------

function urutkanPegawaiPangkat(daftar) {
  return (daftar || []).slice().sort(function (a, b) {

    // --------------------------------------------------------------
    // 1. URUTAN JENIS ASN
    // --------------------------------------------------------------

    const urutanJenis = {
      'PNS': 1,
      'PPPK': 2,
      'PPPK PW': 3
    };

    const jenisA = teksAtas(a.jenis);
    const jenisB = teksAtas(b.jenis);

    const rankJenisA =
      urutanJenis[jenisA] || 999;

    const rankJenisB =
      urutanJenis[jenisB] || 999;

    if (rankJenisA !== rankJenisB) {
      return rankJenisA - rankJenisB;
    }

    // --------------------------------------------------------------
    // 2. KHUSUS PENGAWAS
    // --------------------------------------------------------------

    if (jenisA === 'PNS') {

      const pengawasA =
        teksAtas(a.jabatan) ===
        'PENGAWAS SATUAN PELAYANAN';

      const pengawasB =
        teksAtas(b.jabatan) ===
        'PENGAWAS SATUAN PELAYANAN';

      if (pengawasA !== pengawasB) {
        return pengawasA ? -1 : 1;
      }
    }

    // --------------------------------------------------------------
    // 3. PPPK PW
    // --------------------------------------------------------------
    // Tidak punya ranking pangkat seperti PNS/PPPK.
    // Jadi langsung berdasarkan nama.

    if (jenisA === 'PPPK PW') {
  const tanggalA = waktuTanggal(a.tanggalLahir);
  const tanggalB = waktuTanggal(b.tanggalLahir);

  if (tanggalA !== tanggalB) {
    return tanggalA - tanggalB;
  }

  return a._baris - b._baris;
}

    // --------------------------------------------------------------
    // 3b. PPPK — TMT kerja terlama dulu, baru pangkat tertinggi
    // --------------------------------------------------------------
    // Permintaan manajemen: PPPK tidak lagi diurutkan berdasarkan
    // pangkat lebih dulu. TMT (terhitung mulai tanggal) kerja yang
    // paling lama jadi patokan utama — mencerminkan masa pengabdian.
    // Baru kalau TMT-nya sama, pangkat yang menentukan.
    if (jenisA === 'PPPK') {
  const tmtA = waktuTanggal(a.tmtKerja);
  const tmtB = waktuTanggal(b.tmtKerja);

  if (tmtA !== tmtB) {
    return tmtA - tmtB;
  }

  const rankA = rankingPangkatPegawai(a);
  const rankB = rankingPangkatPegawai(b);

  if (rankA !== rankB) {
    return rankA - rankB;
  }

  return a._baris - b._baris;
}

    // --------------------------------------------------------------
    // 4. RANKING PANGKAT
    // --------------------------------------------------------------

    const rankA =
      rankingPangkatPegawai(a);

    const rankB =
      rankingPangkatPegawai(b);

    if (rankA !== rankB) {
      return rankA - rankB;
    }

    // --------------------------------------------------------------
// 5. PANGKAT SAMA → PEGAWAI PALING TUA
// --------------------------------------------------------------

const tanggalA = a.tanggalLahir
  ? a.tanggalLahir.getTime()
  : Infinity;

const tanggalB = b.tanggalLahir
  ? b.tanggalLahir.getTime()
  : Infinity;

// Tanggal lahir lebih kecil = lebih tua = lebih atas.
if (tanggalA !== tanggalB) {
  return tanggalA - tanggalB;
}

// Kalau tanggal lahir sama / sama-sama kosong,
// pertahankan urutan asli sheet.
// Jangan pakai nama A-Z.
return a._baris - b._baris;
  });
}

/**
 * Ambil posisi pangkat dari MASTER_PANGKAT.
 *
 * MASTER_PANGKAT sudah disusun dari pangkat tertinggi
 * ke pangkat terendah, sehingga index 0 = tertinggi.
 */
function rankingPangkatPegawai(p) {
  const jenis =
    teksAtas(p.jenis);

  const golongan =
    teks(p.golongan);

  const daftar =
    MASTER_PANGKAT[jenis] || [];

  const index =
    daftar.findIndex(function (item) {
      return item.kode === golongan;
    });

  // Pangkat yang tidak dikenal diletakkan paling bawah.
  if (index === -1) {
    return 9999;
  }

  return index;
}

/** Semua kategori regu lapangan sekaligus, berurutan A→D. */
function pegawaiLapangan(daftarSemua) {
  const semua = daftarSemua || bacaPegawai();
  const perRegu = {};
  DAFTAR_REGU.forEach(function (regu) {
    perRegu[regu] = pegawaiKategori('Regu ' + regu, semua);
  });
  return perRegu;
}

function pegawaiAdmin(daftarSemua) {
  return pegawaiKategori('Admin', daftarSemua || bacaPegawai());
}

/**
 * Salinan roster untuk disimpan di sheet output (Opsi A dalam desain §11).
 *
 * Regu_Mapping hanya menyimpan kondisi terkini, sedangkan komposisi regu
 * berubah antar bulan. Snapshot ini membuat sheet jadwal lama tetap
 * mendeskripsikan dirinya sendiri walaupun master sudah berubah.
 */
function snapshotRoster(daftarPegawai) {
  return daftarPegawai.map(function (p) {
    return {
      id:       p.id,
      nama:     p.nama,
      nip:      p.nip,
      jenis:    p.jenis,
      kategori: p.kategori,
      ketua:    p.ketua
    };
  });
}

/**
 * Baca aturan mutasi/masuk/keluar pertengahan bulan dari sheet Mutasi_Bulan.
 * Kolom: nip_atau_nama | periode | dari_tgl | sampai_tgl | pindah_ke | keterangan
 *
 * @param {string=} periodeTarget misal "2026-11" (opsional: filter per periode)
 * @return {Object[]}
 */
function bacaMutasiBulan(periodeTarget) {
  const baris = bacaTabel(SHEET.MUTASI_BULAN, { wajib: false });
  const hasil = [];

  baris.forEach(function (b) {
    const kunciPeg = teks(b.nip_atau_nama);
    const periode = teks(b.periode);
    const dariTgl = Number(b.dari_tgl);
    const sampaiTgl = Number(b.sampai_tgl);
    const pindahKe = teksAtas(b.pindah_ke);
    if (!kunciPeg || !periode || !pindahKe) return;
    if (periodeTarget && periode !== periodeTarget) return;

    hasil.push({
      kunciPeg: kunciPeg,
      periode: periode,
      dariTgl: dariTgl,
      sampaiTgl: sampaiTgl,
      pindahKe: pindahKe,
      keterangan: teks(b.keterangan),
      _baris: b._baris
    });
  });

  return hasil;
}

