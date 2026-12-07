/**
 * 21_Cetak_Kehadiran_Personil.js — Pembuat Jadwal v4.0
 *
 * Mencetak "Daftar Kehadiran Personil" per orang dalam format HTML/CSS siap Print to PDF A4 Portrait:
 * - 1 personil = 1 halaman fisik A4 (tanpa Kop Resmi dan tanpa blok tanda tangan).
 * - Menampilkan seluruh tanggal (1 s.d. akhir bulan) termasuk Sabtu/Minggu/Libur.
 * - Mengambil jam Datang/Pulang & evaluasi dari Matriks Absensi di sheet Rekap-YYYY-MM (jika ada),
 *   termasuk hasil editan manual user.
 * - Keterangan khusus ditulis ringkas: "Dinas Luar" (tanpa lokasi/detail), "Cuti", "Sakit", "Libur".
 */

function cetakDaftarKehadiranPersonil() {
  try {
    const paket = muatJadwalTersimpan_();
    const cfg = paket.cfg;
    const mesin = paket.mesin;
    const kamusPelapis = paket.kamusPelapis;
    const struktur = paket.struktur;
    const sheetJadwal = paket.sheet;

    const gridJadwal = bacaGridJadwal(sheetJadwal, cfg.jumlahHari, { bacaNote: false });
    const matriksRekap = muatMatriksDetailDariSheetRekap_(cfg);
    const kamusShift = mesin.kamusShift;

    const daftarPersonil = [];
    struktur.grup.forEach(function (grup) {
      const perLabel = petaLabelKonteks(kamusShift, grup.konteks);
      grup.baris.forEach(function (item) {
        daftarPersonil.push({
          pegawai: item.pegawai,
          konteks: grup.konteks,
          kategori: grup.label,
          sel: item.sel,
          perLabel: perLabel
        });
      });
    });

    if (!daftarPersonil.length) {
      pesan('Data kosong', 'Tidak ada pegawai untuk dicetak.');
      return;
    }

    const html = rakitHtmlDaftarKehadiranPersonil_(
      cfg,
      struktur,
      daftarPersonil,
      gridJadwal,
      matriksRekap,
      kamusShift,
      kamusPelapis
    );

    const namaBerkas = 'Daftar Kehadiran Personil ' + cfg.bulan + ' ' + cfg.tahun + '.html';
    const ringkas = daftarPersonil.length + ' personil (1 halaman A4 Portrait per personil)';
    const peringatan = matriksRekap.tersedia
      ? ''
      : '<b>Data absensi mesin belum dimuat</b><br>' +
        'Sheet <code>' + escapeHtml(namaSheetRekap(cfg)) + '</code> belum dibuat atau belum memakai log mesin. ' +
        'Kolom Jam Datang/Pulang tampil <code>-</code>; jalankan menu <b>3. Rekap Hari &amp; Jam Kerja</b> dengan file .txt untuk mengisi jam otomatis.';

    const langkah =
      '<li>Klik <b>Simpan sebagai HTML</b> — berkas <code>' + escapeHtml(namaBerkas) + '</code> akan tersimpan</li>' +
      '<li>Buka berkasnya di Chrome, lalu tekan Ctrl+P atau Cmd+P</li>' +
      '<li>Pilih <b>Portrait</b>, kertas <b>A4</b>, dan aktifkan <b>Background graphics</b></li>';

    tampilkanDialogCetakUmum_({
      judulDialog: 'Daftar Kehadiran Personil A4',
      periodeLabel: cfg.bulan + ' ' + cfg.tahun,
      jumlahPegawai: daftarPersonil.length,
      ringkasHtml: ringkas,
      peringatanHtml: peringatan,
      langkahHtml: langkah,
      catatanCetak: 'Setiap 1 personil otomatis terpisah di 1 halaman A4 tersendiri.',
      namaBerkas: namaBerkas,
      html: html,
      tinggi: 610
    });
  } catch (e) {
    pesan('Error', e.message);
  }
}

/**
 * Muat simbol & Note (Jam Masuk / Jam Pulang) per pegawai & tanggal dari Matriks Rekap-YYYY-MM.
 */
function muatMatriksDetailDariSheetRekap_(cfg) {
  const hasil = { tersedia: false, perId: {} };
  const sheetRekap = ambilSheet(namaSheetRekap(cfg), false);
  if (!sheetRekap || sheetRekap.getMaxColumns() < KOLOM_META_REKAP_ABSENSI) return hasil;

  const rawMat = teks(sheetRekap.getRange(2, KOLOM_META_REKAP_ABSENSI).getValue());
  if (rawMat.indexOf('MATRIKS1:') !== 0) return hasil;

  try {
    const infoMat = JSON.parse(rawMat.slice('MATRIKS1:'.length));
    if (!infoMat || infoMat.periode !== kodePeriode(cfg) || infoMat.endRow < infoMat.startRow) {
      return hasil;
    }

    const jmlBaris = infoMat.endRow - infoMat.startRow + 1;
    const jmlHari = infoMat.jumlahHari || cfg.jumlahHari;

    const ids = sheetRekap.getRange(infoMat.startRow, KOLOM_IDX_MATRIKS_ABSENSI, jmlBaris, 1).getValues();
    const rangeSel = sheetRekap.getRange(infoMat.startRow, 4, jmlBaris, jmlHari);
    const values = rangeSel.getValues();
    const notes = rangeSel.getNotes();

    for (let r = 0; r < jmlBaris; r++) {
      const idPeg = teks(ids[r][0]);
      if (!idPeg) continue;
      const perTgl = {};
      for (let c = 0; c < jmlHari; c++) {
        const noteParsed = parseNoteMatriksAbsensi_(notes[r][c]);
        perTgl[c + 1] = {
          simbol: teks(values[r][c]),
          masuk: noteParsed.masuk,
          pulang: noteParsed.pulang
        };
      }
      hasil.perId[idPeg] = perTgl;
    }

    hasil.tersedia = true;
  } catch (e) { /* abaikan jika metadata tidak valid */ }

  return hasil;
}

function parseNoteMatriksAbsensi_(noteTeks) {
  const s = String(noteTeks || '');
  const mMasuk = s.match(/Masuk:\s*([^\n]+)/i);
  const mPulang = s.match(/Pulang:\s*([^\n]+)/i);
  return {
    masuk: mMasuk ? teks(mMasuk[1]).replace(/\s*\(\d{2}\/\d{2}\)\s*$/, '') : '-',
    pulang: mPulang ? teks(mPulang[1]).replace(/\s*\(\d{2}\/\d{2}\)\s*$/, '') : '-'
  };
}

function labelNomorIdentitas_(jenisPegawai) {
  const j = teksAtas(jenisPegawai);
  return j.indexOf('PPPK') !== -1 ? 'NIPPP' : 'NIP';
}

function nomorIdentitasBersih_(pegawai) {
  const mentah = teks(pegawai.nip) || teks(pegawai.nipLengkap);
  return mentah.replace(/^(NIPPPK|NIPPP|NIP)\.?\s*/i, '').trim() || '-';
}

let _CACHE_KOP_PERSONIL = null;

function kopPersonilBase64_() {
  if (_CACHE_KOP_PERSONIL) return _CACHE_KOP_PERSONIL;

  const kunciCache = 'kop_personil_v4_' + ID_KOP_PERSONIL;
  try {
    const cached = CacheService.getScriptCache().get(kunciCache);
    if (cached) {
      _CACHE_KOP_PERSONIL = cached;
      return cached;
    }
  } catch (e) { /* lanjut ke DriveApp */ }

  const blob = DriveApp.getFileById(ID_KOP_PERSONIL).getBlob();
  const dataUri = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
  _CACHE_KOP_PERSONIL = dataUri;

  if (dataUri.length < 98000) {
    try { CacheService.getScriptCache().put(kunciCache, dataUri, 21600); } catch (e) { /* melebihi kuota cache */ }
  }
  return dataUri;
}

function rakitHtmlDaftarKehadiranPersonil_(cfg, struktur, daftarPersonil, gridJadwal, matriksRekap, kamusShift, kamusPelapis) {
  const css = HtmlService.createHtmlOutputFromFile('Kehadiran_Personil_Styles').getContent();
  const kopSrc = kopPersonilBase64_();
  const periodeTeks = '1 ' + cfg.bulan + ' ' + cfg.tahun + ' s.d. ' + cfg.jumlahHari + ' ' + cfg.bulan + ' ' + cfg.tahun;

  const pages = daftarPersonil.map(function (entry, idx) {
    const p = entry.pegawai;
    const keyPeg = p.id || p.nama;
    const barisGrid = gridJadwal[keyPeg] || {};
    const absenPeg = matriksRekap.perId[keyPeg] || null;
    const isLast = idx === daftarPersonil.length - 1;

    let rowsHtml = '';
    struktur.hari.forEach(function (h, idxHari) {
      const tglObj = h.tanggal instanceof Date ? h.tanggal : new Date(cfg.tahun, cfg.indexBulan, h.tgl);
      const hariNama = HARI_INDO[tglObj.getDay()];
      const tglTeks = h.tgl + ' ' + cfg.bulan + ' ' + cfg.tahun;

      const dataSel = barisGrid[h.tgl];
      const tertulis = (typeof dataSel === 'object' && dataSel !== null) ? dataSel.nilai : teks(dataSel);
      const r = resolusiSel(tertulis, entry.sel[idxHari].kode, entry.perLabel, kamusPelapis, kamusShift);
      const shiftObj = r.kode ? kamusShift.perKode[r.kode] : null;
      const golongan = r.kode ? golonganEfektif(r.kode, r.pelapis, kamusShift, kamusPelapis) : '';

      let shiftTeks = '-';
      let jamDatang = '-';
      let jamPulang = '-';
      let telatTeks = '-';
      let pcTeks = '-';
      let ketTeks = '-';
      let rowClass = '';
      let ketClass = 'status-muted';

      if (r.pelapis === 'DL') {
        shiftTeks = shiftObj && golongan === GOLONGAN.MASUK ? shiftObj.label : '-';
        ketTeks = 'Dinas Luar';
        ketClass = 'status-ok';
      } else if (r.pelapis === 'CT') {
        ketTeks = 'Cuti';
        rowClass = 'libur-row';
      } else if (r.pelapis === 'SK' || r.pelapis === 'SKC') {
        ketTeks = 'Sakit';
        rowClass = 'libur-row';
      } else if (r.pelapis === 'WFH') {
        shiftTeks = shiftObj ? shiftObj.label : '-';
        ketTeks = 'WFH';
        ketClass = 'status-ok';
      } else if (golongan === GOLONGAN.LIBUR_NASIONAL) {
        ketTeks = 'Libur Nasional';
        rowClass = 'libur-row';
      } else if (golongan === GOLONGAN.CUTI_BERSAMA) {
        ketTeks = 'Cuti Bersama';
        rowClass = 'libur-row';
      } else if (golongan === GOLONGAN.NONAKTIF) {
        ketTeks = 'Tidak Aktif';
        rowClass = 'libur-row';
      } else if (golongan === GOLONGAN.LIBUR || !r.kode) {
        ketTeks = 'Libur';
        rowClass = 'libur-row';
      } else if (golongan === GOLONGAN.MASUK) {
        shiftTeks = shiftObj ? shiftObj.label : r.kode;

        const selAbsen = absenPeg ? absenPeg[h.tgl] : null;
        if (selAbsen && selAbsen.simbol && selAbsen.simbol !== '-') {
          const parsed = parseSelMatriksAbsensi_(selAbsen.simbol);
          const simbolUpper = teksAtas(selAbsen.simbol);

          jamDatang = selAbsen.masuk || '-';
          jamPulang = selAbsen.pulang || '-';

          if (simbolUpper === '✓' || simbolUpper === 'V' || simbolUpper === 'OK' || simbolUpper === 'NORMAL') {
            telatTeks = '0';
            pcTeks = '0';
            ketTeks = 'Hadir';
            ketClass = 'status-ok';
          } else if (parsed.tidakHadir > 0) {
            telatTeks = '-';
            pcTeks = '-';
            ketTeks = 'Tidak Hadir';
            ketClass = 'status-err';
          } else {
            telatTeks = parsed.lupaDatang > 0 ? '-' : String(parsed.lambatMenit);
            pcTeks = parsed.lupaPulang > 0 ? '-' : String(parsed.cepatPulangMenit);

            const ketParts = [];
            if (parsed.lupaDatang > 0) ketParts.push('Lupa Absen Datang');
            if (parsed.lupaPulang > 0) ketParts.push('Lupa Absen Pulang');
            if (parsed.lambatMenit > 0) ketParts.push('Terlambat');
            if (parsed.cepatPulangMenit > 0) ketParts.push('Pulang Cepat');
            ketTeks = ketParts.join(', ') || 'Hadir';
            ketClass = 'status-wrn';
          }
        } else {
          ketTeks = 'Hadir';
          ketClass = 'status-ok';
        }
      }

      if (tglObj.getDay() === 0 || tglObj.getDay() === 6) {
        if (rowClass === '' && golongan !== GOLONGAN.MASUK) rowClass = 'libur-row';
      }

      rowsHtml +=
        '<tr' + (rowClass ? ' class="' + rowClass + '"' : '') + '>' +
          '<td class="col-no">' + h.tgl + '</td>' +
          '<td class="col-tgl">' + escapeHtml(tglTeks) + '</td>' +
          '<td class="col-hari">' + escapeHtml(hariNama) + '</td>' +
          '<td class="col-shift">' + escapeHtml(shiftTeks) + '</td>' +
          '<td class="col-jam">' + escapeHtml(jamDatang) + '</td>' +
          '<td class="col-jam">' + escapeHtml(jamPulang) + '</td>' +
          '<td class="col-mnt">' + escapeHtml(telatTeks) + '</td>' +
          '<td class="col-pc">' + escapeHtml(pcTeks) + '</td>' +
          '<td class="col-ket ' + ketClass + '">' + escapeHtml(ketTeks) + '</td>' +
        '</tr>';
    });

    const labelIdentitas = labelNomorIdentitas_(p.jenis);
    const nomorIdentitas = nomorIdentitasBersih_(p);

    return (
      '<section class="personil-page' + (isLast ? ' last-personil' : '') + '">' +
        '<div class="kop-wrap"><img src="' + kopSrc + '" class="kop-img" alt="Kop Surat Kementerian Perhubungan"></div>' +
        '<div class="doc-title">DAFTAR KEHADIRAN PERSONIL</div>' +
        '<table class="meta-table">' +
          '<tr><td class="lbl">Nama Lengkap</td><td class="sep">:</td><td><b>' + escapeHtml(p.nama) + '</b></td></tr>' +
          '<tr><td class="lbl">' + escapeHtml(labelIdentitas) + '</td><td class="sep">:</td><td>' + escapeHtml(nomorIdentitas) + '</td></tr>' +
          '<tr><td class="lbl">Jabatan</td><td class="sep">:</td><td>' + escapeHtml(p.jabatan || '-') + '</td></tr>' +
          '<tr><td class="lbl">Periode</td><td class="sep">:</td><td>' + escapeHtml(periodeTeks) + '</td></tr>' +
        '</table>' +
        '<table class="hadir-table">' +
          '<thead><tr>' +
            '<th class="col-no">No</th>' +
            '<th class="col-tgl">Tanggal</th>' +
            '<th class="col-hari">Hari</th>' +
            '<th class="col-shift">Shift</th>' +
            '<th class="col-jam">Jam Datang</th>' +
            '<th class="col-jam">Jam Pulang</th>' +
            '<th class="col-mnt">Telat (mnt)</th>' +
            '<th class="col-pc">Pulang Cepat (mnt)</th>' +
            '<th class="col-ket">Keterangan / Status</th>' +
          '</tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</section>'
    );
  }).join('');

  return (
    '<!doctype html><html lang="id"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Daftar Kehadiran Personil - ' + escapeHtml(cfg.bulan + ' ' + cfg.tahun) + '</title>' +
    '<style>' + css + '</style></head>' +
    '<body><div class="sheet">' + pages + '</div></body></html>'
  );
}
