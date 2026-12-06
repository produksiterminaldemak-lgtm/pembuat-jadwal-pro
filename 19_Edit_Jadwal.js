/**
 * 19_Edit_Jadwal.js
 *
 * Interaksi manual pada Lembar Kerja Jadwal (dioptimalkan untuk respons cepat).
 * - Note pada sel DL dipertahankan.
 * - Jika sel DL diganti menjadi kode lain, Note dihapus otomatis.
 * - Tidak memanggil setNotes() jika tidak ada Note yang benar-benar berubah.
 */

function tanganiEditJadwal(e) {
  if (!e || !e.range) return;

  const range = e.range;
  const startRow = range.getRow();
  const lastCol = range.getLastColumn();
  if (lastCol < KOLOM.TGL_AWAL || range.getLastRow() < 4) return;

  const sheet = range.getSheet();
  const match = sheet.getName().match(/^Jadwal-(\d{4})-(\d{2})$/);
  if (!match) return;

  const jumlahHari = jumlahHariBulan(Number(match[1]), Number(match[2]) - 1);
  const blocks = bagiBlok(jumlahHari, 16);
  const numRows = range.getNumRows();
  const indexes = sheet.getRange(startRow, KOLOM.IDX_ID, numRows, 2).getValues();

  indexes.forEach(function (row, i) {
    const block = blocks[Number(row[1]) - 1];
    if (!row[0] || !block) return;

    const left = Math.max(KOLOM.TGL_AWAL, range.getColumn());
    const right = Math.min(KOLOM.TGL_AWAL + block.sampai - block.dari, lastCol);
    if (right < left) return;

    const target = sheet.getRange(startRow + i, left, 1, right - left + 1);
    const notes = target.getNotes()[0];

    // Fast path: jika seluruh sel tidak punya Note sama sekali, hemat 2 RPC!
    if (!notes.some(Boolean)) return;

    const values = target.getValues()[0];
    let berubah = false;
    const notesBaru = notes.map(function (note, c) {
      if (!note) return '';
      if (teksAtas(values[c]) === 'DL') return note;
      berubah = true;
      return '';
    });

    if (berubah) {
      target.setNotes([notesBaru]);
    }
  });
}
