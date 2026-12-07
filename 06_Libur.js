/**
 * 06_Libur.gs — Pembuat Jadwal v4.0
 *
 * Membaca sheet Jadwal_Libur.
 * Golongan libur ditentukan lewat pencocokan ke `Kode_Shift`, bukan lewat
 * `indexOf('libur nasional')` seperti v2.1 — supaya penulisan di sheet boleh
 * bervariasi ("Libur Nasional", "libur nasional", "LIBUR NASIONAL").
 */

/**
 * @param {number} indexBulan 0-11
 * @param {number} tahun
 * @return {{
 *   peta: Object,              // "2026-08-17" -> {golongan, keterangan, tanggal}
 *   liburNasional: Object[],
 *   cutiBersama: Object[]
 * }}
 */
function bacaHariLibur(indexBulan, tahun) {
  const baris = bacaTabel(SHEET.JADWAL_LIBUR, { wajib: false });
  const peta = {};
  const liburNasional = [];
  const cutiBersama = [];

  baris.forEach(function (b) {
    const tanggal = keTanggal(b.tanggal);
    if (!tanggal) return;
    if (tanggal.getMonth() !== indexBulan || tanggal.getFullYear() !== tahun) return;

    const golongan = golonganDariJenisLibur(b.jenis);
    if(!golongan)throw new Error('Jenis libur tidak dikenali pada baris '+b._baris);
    if(peta[keIso(tanggal)])throw new Error('Tanggal libur ganda: '+keIso(tanggal));
    const item = {
      tanggal:    tanggal,
      keterangan: teks(b.keterangan),
      golongan:   golongan
    };

    peta[keIso(tanggal)] = item;

    if (golongan === GOLONGAN.LIBUR_NASIONAL) liburNasional.push(item);
    else if (golongan === GOLONGAN.CUTI_BERSAMA) cutiBersama.push(item);
  });

  const urutTanggal = function (a, b) { return a.tanggal - b.tanggal; };
  liburNasional.sort(urutTanggal);
  cutiBersama.sort(urutTanggal);

  return { peta: peta, liburNasional: liburNasional, cutiBersama: cutiBersama };
}

/** "Cuti Bersama" / "cuti bersama" / "CUTI BERSAMA" -> GOLONGAN.CUTI_BERSAMA */
function golonganDariJenisLibur(nilaiJenis) {
  const j = teksAtas(nilaiJenis).replace(/\s+/g, ' ');
  if (j.indexOf('CUTI BERSAMA') !== -1) return GOLONGAN.CUTI_BERSAMA;
  if (j.indexOf('LIBUR NASIONAL') !== -1) return GOLONGAN.LIBUR_NASIONAL;
  return null;
}

/**
 * Cari kode shift admin untuk sebuah golongan.
 * Dipakai supaya builder tidak pernah menulis 'LN' atau 'CB' secara harfiah.
 */
function kodeAdminUntukGolongan(kamusShift, golongan) {
  const cocok = kodeShiftUntuk(kamusShift, BERLAKU.ADMIN).filter(function (item) {
    return item.golongan === golongan;
  });
  return cocok.length ? cocok[0].kode : null;
}