/**
 * 05_Pola.gs — Pembuat Jadwal v4.0
 *
 * Pola siklus regu lapangan + jangkar.
 *
 * FILE INI TIDAK BOLEH MENULIS APA PUN KE SPREADSHEET.
 * Membaca boleh; menulis tidak. Hitungan shift harus bisa diuji tanpa
 * menyentuh sheet mana pun.
 *
 * Panjang siklus mengikuti jumlah baris `Pola_Siklus` — bukan angka tetap.
 * Manajemen bisa mengganti urutan (Pagi dulu / Malam dulu) atau panjang
 * siklus (4, 7, 8, 12 hari) tanpa satu baris kode pun diubah.
 */

// ------------------------------------------------------------------
// POLA SIKLUS
// ------------------------------------------------------------------

/**
 * @param {Object} kamusShift hasil bacaKodeShift()
 * @return {{
 *   urutan: string[],          // kode per posisi, index 0-based
 *   label: string[],           // "Malam 1", "Malam 2", ... index 0-based
 *   indexLabel: Object,        // "MALAM 1" -> index 0-based
 *   panjang: number,
 *   masalah: string[]
 * }}
 */
function bacaPolaSiklus(kamusShift) {
  const baris = bacaTabel(SHEET.POLA_SIKLUS, { wajib: true });
  const masalah = [];
  const perPosisi = {};

  baris.forEach(function (b) {
    const posisi = Number(b.posisi);
    const kode = teksAtas(b.kode_shift);

    if (!Number.isInteger(posisi) || posisi < 1) {
      masalah.push('Baris ' + b._baris + ': kolom posisi harus angka mulai dari 1.');
      return;
    }
    if (!kode) {
      masalah.push('Posisi ' + posisi + ': kode_shift kosong.');
      return;
    }
    if (perPosisi[posisi]) {
      masalah.push('Posisi ' + posisi + ' ditulis lebih dari sekali.');
      return;
    }
    if (kamusShift && !kamusShift.perKode[kode]) {
      masalah.push('Posisi ' + posisi + ': kode "' + kode + '" tidak ada di ' + SHEET.KODE_SHIFT + '.');
      return;
    }
    if(kamusShift && [BERLAKU.LAPANGAN,BERLAKU.SEMUA].indexOf(kamusShift.perKode[kode].berlaku)<0){masalah.push('Shift '+kode+' bukan shift lapangan.');return;}
    perPosisi[posisi] = kode;
  });

  const daftarPosisi = Object.keys(perPosisi).map(Number).sort(function (a, b) { return a - b; });
  const panjang = daftarPosisi.length;
  if(!panjang)masalah.push("Pola siklus kosong.");

  // Posisi wajib 1..N tanpa lompat. Kalau bolong, siklus tidak punya arti.
  for (let i = 0; i < panjang; i++) {
    if (daftarPosisi[i] !== i + 1) {
      masalah.push('Nomor posisi harus berurutan 1 sampai ' + panjang +
                   ' tanpa lompat. Ditemukan posisi ' + daftarPosisi[i] + ' di urutan ke-' + (i + 1) + '.');
      break;
    }
  }

  const urutan = daftarPosisi.map(function (p) { return perPosisi[p]; });
  const label = rakitLabelPola(urutan, kamusShift);

  const indexLabel = {};
  label.forEach(function (l, i) { indexLabel[l.toUpperCase()] = i; });

  return {
    urutan: urutan,
    label: label,
    indexLabel: indexLabel,
    panjang: panjang,
    masalah: masalah
  };
}

/**
 * Beri nomor urut per shift: kemunculan pertama "M" jadi "Malam 1",
 * kemunculan kedua jadi "Malam 2".
 *
 * Nomor ini dihitung, bukan disimpan — jadi otomatis benar berapa pun
 * panjang siklus dan berapa kali sebuah shift muncul.
 */
function rakitLabelPola(urutan, kamusShift) {
  const hitung = {};
  return urutan.map(function (kode) {
    hitung[kode] = (hitung[kode] || 0) + 1;
    const item = kamusShift ? kamusShift.perKode[kode] : null;
    const namaShift = item ? item.label : kode;
    return namaShift + ' ' + hitung[kode];
  });
}

/** Ringkasan pola untuk ditampilkan ke pengguna. Contoh: "Malam x2 -> Siang x2 -> Pagi x2 -> Libur x2" */
function ringkasPola(pola, kamusShift) {
  const potong = [];
  let kodeSaatIni = null;
  let jumlah = 0;

  pola.urutan.forEach(function (kode) {
    if (kode === kodeSaatIni) {
      jumlah++;
    } else {
      if (kodeSaatIni) potong.push(namaPendek(kodeSaatIni, kamusShift) + ' x' + jumlah);
      kodeSaatIni = kode;
      jumlah = 1;
    }
  });
  if (kodeSaatIni) potong.push(namaPendek(kodeSaatIni, kamusShift) + ' x' + jumlah);

  return potong.join(' \u2192 ');
}

function namaPendek(kode, kamusShift) {
  const item = kamusShift ? kamusShift.perKode[kode] : null;
  return item ? item.label : kode;
}

// ------------------------------------------------------------------
// JANGKAR
// ------------------------------------------------------------------

/**
 * @param {Object} pola hasil bacaPolaSiklus()
 * @return {{perRegu: Object, masalah: string[]}}
 */
function bacaJangkar(pola) {
  const baris = bacaTabel(SHEET.JANGKAR, { wajib: true });
  const perRegu = {};
  const masalah = [];

  baris.forEach(function (b) {
    const regu = teksAtas(b.regu);
    if (!regu) return;

    const tanggal = keTanggal(b.tanggal_jangkar);
    const shiftAwal = teks(b.shift_awal);

    if (!tanggal) {
      masalah.push('Regu ' + regu + ': tanggal_jangkar tidak terbaca sebagai tanggal (baris ' + b._baris + ').');
      return;
    }
    if (!shiftAwal) {
      masalah.push('Regu ' + regu + ': shift_awal kosong (baris ' + b._baris + ').');
      return;
    }

    const index = pola.indexLabel[shiftAwal.toUpperCase()];
    if (index === undefined) {
      masalah.push('Regu ' + regu + ': shift_awal "' + shiftAwal +
                   '" tidak ada di pola sekarang. Pilihan yang tersedia: ' + pola.label.join(', ') + '.');
      return;
    }

    if(perRegu[regu]){masalah.push('Jangkar regu ganda: '+regu);return;}
    perRegu[regu] = {
      regu:      regu,
      tanggal:   tanggal,
      shiftAwal: shiftAwal,
      index:     index,
      _baris:    b._baris
    };
  });

  return { perRegu: perRegu, masalah: masalah };
}

// ------------------------------------------------------------------
// MESIN — tanggal menjadi shift
// ------------------------------------------------------------------

/**
 * Posisi siklus (0-based) untuk sebuah regu pada tanggal tertentu.
 *
 * Ini pengganti `offsetHari = tanggal - 1` di v2.1 yang mereset siklus
 * setiap tanggal 1. Karena 31 mod 8 = 7, reset itulah yang selama ini
 * memaksa start shift diisi ulang manual tiap bulan.
 *
 * modPositif() wajib: selisihHari bernilai negatif untuk tanggal sebelum
 * jangkar, dan operator % bawaan JavaScript mengembalikan hasil negatif.
 */
function indexPolaPada(jangkarRegu, tanggal, panjangSiklus) {
  const selisih = selisihHari(jangkarRegu.tanggal, tanggal);
  return modPositif(jangkarRegu.index + selisih, panjangSiklus);
}

/**
 * Kode shift dasar sebuah regu pada tanggal tertentu.
 * @return {string} kode shift, mis. 'M'
 */
function kodeShiftPada(jangkarRegu, tanggal, pola) {
  return pola.urutan[indexPolaPada(jangkarRegu, tanggal, pola.panjang)];
}

/** Label lengkap ("Malam 2") sebuah regu pada tanggal tertentu. */
function labelShiftPada(jangkarRegu, tanggal, pola) {
  return pola.label[indexPolaPada(jangkarRegu, tanggal, pola.panjang)];
}

/**
 * Muat sekali, pakai berkali-kali. Semua pemanggil sebaiknya lewat sini
 * supaya sheet tidak dibaca berulang di dalam loop.
 */
function muatMesinJadwal() {
  const kamusShift = bacaKodeShift();
  const pola = bacaPolaSiklus(kamusShift);
  const jangkar = bacaJangkar(pola);

  return {
    kamusShift: kamusShift,
    pola:       pola,
    jangkar:    jangkar.perRegu,
    masalah:    pola.masalah.concat(jangkar.masalah)
  };
}

/**
 * Simulasi beberapa hari ke depan untuk semua regu.
 * Dipakai pratinjau sebelum pola diganti — supaya perubahan kebijakan
 * bisa dilihat dulu sebelum jadwal resminya dibuat.
 *
 * @return {{tanggal: Date, perRegu: Object}[]}
 */
function simulasiSiklus(mesin, tanggalMulai, jumlahHari) {
  const hasil = [];
  const awal = keTanggal(tanggalMulai);

  for (let i = 0; i < jumlahHari; i++) {
    const tgl = new Date(awal.getFullYear(), awal.getMonth(), awal.getDate() + i, 12, 0, 0);
    const perRegu = {};

    DAFTAR_REGU.forEach(function (regu) {
      const j = mesin.jangkar[regu];
      perRegu[regu] = j ? kodeShiftPada(j, tgl, mesin.pola) : null;
    });

    hasil.push({ tanggal: tgl, perRegu: perRegu });
  }
  return hasil;
}