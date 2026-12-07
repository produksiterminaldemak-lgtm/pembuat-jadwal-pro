/**
 * 08_Builder.gs — Pembuat Jadwal v4.0
 *
 * Menyusun matriks jadwal sebagai data murni.
 *
 * FILE INI TIDAK BOLEH MEMANGGIL SpreadsheetApp.
 * Semua masukan diterima lewat parameter, keluarannya struktur biasa.
 * Renderer yang mengubahnya jadi sel; rekap dan ekspor JSONL nanti membaca
 * struktur yang sama persis, jadi ketiganya mustahil berbeda hasil.
 *
 * Bentuk keluaran:
 * {
 *   konteks: 'LAPANGAN' | 'ADMIN',
 *   cfg, periode,
 *   hari: [{ tanggal, tgl, namaHari, libur }],
 *   grup: [{ label, kunci, baris: [{ pegawai, sel: [...] }] }]
 * }
 *
 * Setiap sel: { kode, pelapis, label, golongan }
 */

/** Daftar hari dalam satu bulan, lengkap dengan info liburnya. */
function daftarHariBulan(cfg, petaLibur) {
  const hari = [];
  for (let t = 1; t <= cfg.jumlahHari; t++) {
    const tanggal = new Date(cfg.tahun, cfg.indexBulan, t, 12, 0, 0);
    hari.push({
      tanggal:  tanggal,
      tgl:      t,
      namaHari: HARI_INDO[tanggal.getDay()],
      libur:    (petaLibur && petaLibur[keIso(tanggal)]) || null
    });
  }
  return hari;
}

function buatSel(kode, kamusShift, pelapis, kamusPelapis) {
  const item = kamusShift.perKode[kode];
  return {
    kode:     kode,
    pelapis:  pelapis || null,
    label:    pelapis ? pelapis : (item ? item.labelSel : kode),
    golongan: golonganEfektif(kode, pelapis, kamusShift, kamusPelapis)
  };
}

// ------------------------------------------------------------------
// LAPANGAN
// ------------------------------------------------------------------

/**
 * Jadwal petugas lapangan.
 *
 * Perbedaan inti dari v2.1: shift dihitung dari SELISIH HARI ke tanggal
 * jangkar, bukan dari `tanggal - 1`. Karena 31 mod 8 = 7, perhitungan lama
 * memutus siklus setiap pergantian bulan — itulah yang selama ini memaksa
 * start shift diisi ulang manual.
 *
 * Hari libur nasional sengaja diabaikan: terminal beroperasi 24 jam, dan
 * data Regu-Agustus 2026 menunjukkan tanggal 17 Agustus tetap shift normal.
 */
function bangunJadwalLapangan(cfg, mesin, kamusPelapis, perReguPegawai) {
  const hari = daftarHariBulan(cfg, null);
  const grup = [];

  DAFTAR_REGU.forEach(function (regu) {
    const anggota = perReguPegawai[regu] || [];
    if (!anggota.length) return;

    const jangkarRegu = mesin.jangkar[regu];
    if (!jangkarRegu) {
      throw new Error('Jangkar untuk Regu ' + regu + ' belum diisi. Buka sheet ' + SHEET.JANGKAR + '.');
    }

    // Satu regu = satu deret shift; semua anggotanya berbagi deret yang sama.
    const deret = hari.map(function (h) {
      return buatSel(kodeShiftPada(jangkarRegu, h.tanggal, mesin.pola), mesin.kamusShift, null, kamusPelapis);
    });

    grup.push({
      kunci: regu,
      label: 'Regu ' + regu,
      baris: anggota.map(function (p) {
        return { pegawai: p, sel: deret.map(function (s) { return Object.assign({},s); }) };
      })
    });
  });

  return {
    konteks: BERLAKU.LAPANGAN,
    cfg:     cfg,
    periode: kodePeriode(cfg),
    hari:    hari,
    grup:    grup
  };
}

// ------------------------------------------------------------------
// ADMIN
// ------------------------------------------------------------------

/**
 * Jadwal petugas admin: Senin-Jumat masuk, akhir pekan libur,
 * dengan libur nasional dan cuti bersama menimpa hari kerja.
 *
 * Akhir pekan yang kebetulan libur nasional tetap ditulis Libur biasa —
 * menandainya LN akan membuat rekap menghitung ganda.
 */
function bangunJadwalAdmin(cfg, mesin, kamusPelapis, daftarAdmin, hariLibur) {
  const hari = daftarHariBulan(cfg, hariLibur.peta);
  const kamusShift = mesin.kamusShift;

  const kodeMasuk = kodeAdminUntukGolongan(kamusShift, GOLONGAN.MASUK);
  const kodeLibur = kodeAdminUntukGolongan(kamusShift, GOLONGAN.LIBUR);
  const kodeLN    = kodeAdminUntukGolongan(kamusShift, GOLONGAN.LIBUR_NASIONAL);
  const kodeCB    = kodeAdminUntukGolongan(kamusShift, GOLONGAN.CUTI_BERSAMA);

  if (!kodeMasuk || !kodeLibur) {
    throw new Error('Kode shift admin belum lengkap di ' + SHEET.KODE_SHIFT +
                    '. Butuh minimal satu kode ber-golongan MASUK dan satu LIBUR dengan berlaku=ADMIN.');
  }

  const deret = hari.map(function (h) {
    const hariKe = h.tanggal.getDay();
    const akhirPekan = (hariKe === 0 || hariKe === 6);

    if (akhirPekan) return buatSel(kodeLibur, kamusShift, null, kamusPelapis);

    if(h.libur && ((h.libur.golongan===GOLONGAN.LIBUR_NASIONAL&&!kodeLN)||(h.libur.golongan===GOLONGAN.CUTI_BERSAMA&&!kodeCB)))throw new Error('Kode admin untuk tanggal libur belum tersedia.');
    if (h.libur) {
      if (h.libur.golongan === GOLONGAN.LIBUR_NASIONAL && kodeLN) {
        return buatSel(kodeLN, kamusShift, null, kamusPelapis);
      }
      if (h.libur.golongan === GOLONGAN.CUTI_BERSAMA && kodeCB) {
        return buatSel(kodeCB, kamusShift, null, kamusPelapis);
      }
    }
    return buatSel(kodeMasuk, kamusShift, null, kamusPelapis);
  });

  return {
    konteks:   BERLAKU.ADMIN,
    cfg:       cfg,
    periode:   kodePeriode(cfg),
    hari:      hari,
    hariLibur: hariLibur,
    grup: [{
      kunci: 'ADMIN',
      label: 'Admin',
      baris: daftarAdmin.map(function (p) {
        return { pegawai: p, sel: deret.map(function (s) { return Object.assign({},s); }) };
      })
    }]
  };
}

// ------------------------------------------------------------------
// PEMBAGIAN BLOK
// ------------------------------------------------------------------

/**
 * Bagi bulan jadi blok-blok agar muat selebar A4.
 * 16 hari per blok: 1-16 lalu 17-akhir. Batas tetap (bukan bagi dua rata)
 * supaya lebar kolom konsisten antar bulan dan hasil cetaknya seragam.
 *
 * @return {{dari: number, sampai: number}[]} index 0-based ke struktur.hari
 */
function bagiBlok(jumlahHari, perBlok) {
  perBlok = perBlok || 16;
  const blok = [];
  for (let mulai = 0; mulai < jumlahHari; mulai += perBlok) {
    blok.push({ dari: mulai, sampai: Math.min(mulai + perBlok, jumlahHari) - 1 });
  }
  return blok;
}

/** Total baris pegawai di seluruh grup (tanpa baris pemisah). */
function jumlahBarisPegawai(struktur) {
  return struktur.grup.reduce(function (total, g) { return total + g.baris.length; }, 0);
}

// ------------------------------------------------------------------
// GABUNGAN
// ------------------------------------------------------------------

/**
 * Satu struktur berisi seluruh kategori, berurutan sesuai `urutan_kategori`.
 *
 * Tiap grup membawa `konteks`-nya sendiri (LAPANGAN atau ADMIN), karena
 * kamus kodenya berbeda: "Libur" di baris regu berarti kode L, di baris
 * admin berarti LB. Tanpa itu, pembacaan balik dari sel jadi ambigu.
 */
function bangunJadwalGabungan(cfg, mesin, kamusPelapis, perRegu, daftarAdmin, hariLibur, mutasiList) {
  const punyaLapangan = DAFTAR_REGU.some(function (r) { return (perRegu[r] || []).length; });
  const punyaAdmin = daftarAdmin.length > 0;

  if (!punyaLapangan && !punyaAdmin) {
    throw new Error('Tidak ada pegawai aktif di ' + SHEET.REGU_MAPPING + '.');
  }

  const semua = [];

  if (punyaLapangan) {
    bangunJadwalLapangan(cfg, mesin, kamusPelapis, perRegu).grup.forEach(function (g) {
      g.konteks = BERLAKU.LAPANGAN;
      semua.push(g);
    });
  }

  if (punyaAdmin) {
    bangunJadwalAdmin(cfg, mesin, kamusPelapis, daftarAdmin, hariLibur).grup.forEach(function (g) {
      g.konteks = BERLAKU.ADMIN;
      semua.push(g);
    });
  }

  const struktur = {
    konteks:   'GABUNGAN',
    cfg:       cfg,
    periode:   kodePeriode(cfg),
    hari:      daftarHariBulan(cfg, hariLibur.peta),
    hariLibur: hariLibur,
    grup:      urutkanGrup(semua, cfg.urutanKategori)
  };

  if (mutasiList && mutasiList.length) {
    terapkanMutasiBulan_(struktur, mesin, kamusPelapis, hariLibur, mutasiList);
  }

  return struktur;
}

/**
 * Terapkan aturan Mutasi_Bulan (masuk/keluar/pindah regu pertengahan tanggal)
 * langsung ke deret sel pegawai pada periode terkait.
 */
function terapkanMutasiBulan_(struktur, mesin, kamusPelapis, hariLibur, mutasiList) {
  const cfg = struktur.cfg;
  const periodeAktif = struktur.periode;
  const kamusShift = mesin.kamusShift;

  // Siapkan deret referensi untuk Admin & setiap Regu A..D (lazy)
  const cacheDeret = {};
  function ambilDeretTujuan(targetAtas) {
    if (cacheDeret[targetAtas]) return cacheDeret[targetAtas];
    if (targetAtas === 'ADMIN') {
      const adm = bangunJadwalAdmin(cfg, mesin, kamusPelapis, [{ id: '_TMP_' }], hariLibur);
      cacheDeret[targetAtas] = adm.grup[0].baris[0].sel;
      return cacheDeret[targetAtas];
    }
    const mRegu = targetAtas.match(/^REGU\s+([ABCD])$/);
    if (mRegu) {
      const r = mRegu[1];
      const perR = {};
      perR[r] = [{ id: '_TMP_' }];
      const lap = bangunJadwalLapangan(cfg, mesin, kamusPelapis, perR);
      cacheDeret[targetAtas] = lap.grup[0].baris[0].sel;
      return cacheDeret[targetAtas];
    }
    return null;
  }

  const selNonaktif = {
    kode: KODE_NONAKTIF,
    pelapis: null,
    label: LABEL_NONAKTIF,
    golongan: GOLONGAN.NONAKTIF
  };

  mutasiList.forEach(function (mut) {
    if (mut.periode !== periodeAktif) return;
    if (!Number.isInteger(mut.dariTgl) || !Number.isInteger(mut.sampaiTgl)) return;
    const dari = Math.max(1, mut.dariTgl);
    const sampai = Math.min(cfg.jumlahHari, mut.sampaiTgl);
    if (sampai < dari) return;

    const kunciNorm = mut.kunciPeg.replace(/\s+/g, ' ').trim().toUpperCase();

    struktur.grup.forEach(function (g) {
      g.baris.forEach(function (b) {
        const p = b.pegawai;
        const cocok =
          teks(p.nip) === mut.kunciPeg ||
          teks(p.id) === mut.kunciPeg ||
          teks(p.nama).replace(/\s+/g, ' ').trim().toUpperCase() === kunciNorm;
        if (!cocok) return;

        if (mut.pindahKe === 'NONAKTIF') {
          for (let t = dari; t <= sampai; t++) {
            b.sel[t - 1] = Object.assign({}, selNonaktif);
          }
          return;
        }

        const deretTujuan = ambilDeretTujuan(mut.pindahKe);
        if (!deretTujuan) return;
        for (let t = dari; t <= sampai; t++) {
          b.sel[t - 1] = Object.assign({}, deretTujuan[t - 1]);
        }
      });
    });
  });
}

/**
 * Urutkan grup sesuai daftar di Config. Grup yang tidak disebut tetap ikut,
 * diletakkan paling belakang — hilang diam-diam dari jadwal jauh lebih
 * berbahaya daripada urutan yang kurang rapi.
 */
function urutkanGrup(daftarGrup, urutanDiminta) {
  const hasil = [];
  const sudah = {};

  (urutanDiminta || []).forEach(function (nama) {
    daftarGrup.forEach(function (g, i) {
      if (!sudah[i] && g.label.toUpperCase() === nama.toUpperCase()) {
        hasil.push(g);
        sudah[i] = true;
      }
    });
  });

  daftarGrup.forEach(function (g, i) { if (!sudah[i]) hasil.push(g); });
  return hasil;
}

/** Semua kode shift yang benar-benar dipakai pada sebuah struktur. */
function kodeShiftDipakai(struktur) {
  const dipakai = {};
  struktur.grup.forEach(function (g) {
    g.baris.forEach(function (b) {
      b.sel.forEach(function (s) { dipakai[s.kode] = true; });
    });
  });
  return dipakai;
}