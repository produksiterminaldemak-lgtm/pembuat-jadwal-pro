/**
 * 14_Cek_Absensi.js — Pembuat Jadwal v4.0
 *
 * Pemeriksaan log mesin absensi biometrik (.txt) berbasis Shift-Anchored Dynamic Window:
 * - Kebal lintas hari (Shift Malam 23.00 -> H+1 07.00) & lintas akhir bulan (30/31 -> tgl 1).
 * - Bebas bentrok pada transisi Malam -> Siang atau Siang -> Pagi dengan Midpoint Clamping & Consumed Lock.
 * - Mengabaikan status bawaan mesin (C/Masuk, Invalid, Mengulang); murni membaca NIP + Timestamp.
 * - Admin Senin–Kamis 07.30–16.00, khusus Jumat 07.30–16.30.
 * - Tanpa toleransi keterlambatan/cepat pulang (0 menit), seluruh selisih menit tercatat.
 * - Output Rincian Harian berbentuk Matriks Kalender (seperti Jadwal Kerja) dengan simbol
 *   ringkas (✓, T25, PC25, ?D, ?P, !, -) dan Note jam masuk/pulang di setiap sel.
 * - Matriks dapat diedit manual (mis. saat pemadaman listrik/mesin rusak); Cetak Rekap A4
 *   membaca langsung isi matriks tersebut.
 */

const KOLOM_META_REKAP_ABSENSI = 25;   // Kolom Y: metadata ringkasan & lokasi matriks
const KOLOM_IDX_MATRIKS_ABSENSI = 38;  // Kolom AL: ID pegawai per baris matriks (tersembunyi)

function bukaDialogRekap() {
  try {
    const cfg = bacaConfig();
    const sheetJadwal = ambilSheet(namaSheetJadwal(cfg), false);
    if (!sheetJadwal) {
      pesan(
        'Jadwal belum dibuat',
        'Sheet "' + namaSheetJadwal(cfg) + '" belum tersedia.\n\n' +
        'Jalankan menu "1. Buat / Perbarui Jadwal" terlebih dahulu sebelum membuat Rekap.'
      );
      return;
    }

    const tpl = HtmlService.createTemplateFromFile('Dialog_Rekap_Absensi');
    tpl.periodeLabel = cfg.bulan + ' ' + cfg.tahun;
    tpl.namaSheetOutput = namaSheetRekap(cfg);

    SpreadsheetApp.getUi().showModalDialog(
      tpl.evaluate().setWidth(480).setHeight(420),
      'Rekap & Cek Absensi Mesin — ' + cfg.bulan + ' ' + cfg.tahun
    );
  } catch (e) {
    pesan('Error', e.message);
  }
}

function prosesRekapDenganAbsensi(payload) {
  payload = payload || {};
  const paket = muatJadwalTersimpan_();
  const cfg = paket.cfg;
  const mesin = paket.mesin;
  const kamusPelapis = paket.kamusPelapis;
  const struktur = paket.struktur;
  const sheetJadwal = paket.sheet;

  const hasil = hitungRekap(sheetJadwal, struktur, cfg, mesin, kamusPelapis);

  const isiTxt = typeof payload.isiTxt === 'string' ? payload.isiTxt.trim() : '';
  if (isiTxt) {
    evaluasiAbsensiRekap(
      hasil,
      sheetJadwal,
      struktur,
      cfg,
      mesin,
      kamusPelapis,
      isiTxt,
      teks(payload.namaBerkas)
    );
  }

  const namaSheet = namaSheetRekap(cfg);
  const sheet = siapkanSheetOutput(namaSheet);
  if (!sheet) return;

  gambarRekap(sheet, cfg, mesin, kamusPelapis, hasil);
  sheet.activate();
  laporkanRekap(cfg, hasil);
}

// ------------------------------------------------------------------
// PARSER LOG MESIN (.TXT)
// ------------------------------------------------------------------

function parseLogMesinAbsensi(isiTxt) {
  const perNip = {};
  let totalTap = 0;
  let minMs = Infinity;
  let maxMs = -Infinity;

  const baris = String(isiTxt || '').split(/\r?\n/);
  const rxDmy = /\b(\d{8,20})\b.*?\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\s+(\d{1,2})[.:](\d{2})\b/;
  const rxYmd = /\b(\d{8,20})\b.*?\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\s+(\d{1,2})[.:](\d{2})\b/;

  for (let i = 0; i < baris.length; i++) {
    const line = baris[i];
    if (!line || line.length < 15) continue;

    let nip = '';
    let thn = 0, bln = 0, tgl = 0, jam = 0, mnt = 0;

    const m1 = line.match(rxDmy);
    if (m1) {
      nip = m1[1];
      tgl = Number(m1[2]);
      bln = Number(m1[3]) - 1;
      thn = Number(m1[4]);
      jam = Number(m1[5]);
      mnt = Number(m1[6]);
    } else {
      const m2 = line.match(rxYmd);
      if (!m2) continue;
      nip = m2[1];
      thn = Number(m2[2]);
      bln = Number(m2[3]) - 1;
      tgl = Number(m2[4]);
      jam = Number(m2[5]);
      mnt = Number(m2[6]);
    }

    if (thn < 2000 || thn > 2100 || bln < 0 || bln > 11 || tgl < 1 || tgl > 31) continue;
    if (jam < 0 || jam > 23 || mnt < 0 || mnt > 59) continue;

    const ms = new Date(thn, bln, tgl, jam, mnt, 0, 0).getTime();
    if (!perNip[nip]) perNip[nip] = [];
    perNip[nip].push(ms);
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }

  Object.keys(perNip).forEach(function (nip) {
    const arr = perNip[nip].sort(function (a, b) { return a - b; });
    const unik = [];
    for (let i = 0; i < arr.length; i++) {
      if (i === 0 || arr[i] !== arr[i - 1]) {
        unik.push(arr[i]);
        totalTap++;
      }
    }
    perNip[nip] = unik;
  });

  let rentangTeks = '-';
  if (minMs !== Infinity && maxMs !== -Infinity) {
    rentangTeks = formatWaktuTap_(minMs, true) + ' s.d. ' + formatWaktuTap_(maxMs, true);
  }

  return {
    perNip: perNip,
    totalTap: totalTap,
    jumlahPegawaiMesin: Object.keys(perNip).length,
    rentangTeks: rentangTeks
  };
}

// ------------------------------------------------------------------
// EVALUASI SHIFT-ANCHORED DYNAMIC WINDOW
// ------------------------------------------------------------------

function parseJamMenitShift_(teksJam) {
  const m = String(teksJam || '').trim().match(/^(\d{1,2})[.:](\d{2})$/);
  if (!m) return null;
  return { jam: Number(m[1]), menit: Number(m[2]) };
}

function evaluasiAbsensiRekap(hasil, sheetJadwal, struktur, cfg, mesin, kamusPelapis, isiTxt, namaBerkas) {
  const parsed = parseLogMesinAbsensi(isiTxt);
  if (parsed.totalTap === 0) {
    throw new Error(
      'Tidak ditemukan data log absensi yang valid di dalam berkas.\n' +
      'Pastikan berkas .txt berasal dari unduhan mesin absensi (memuat kolom NIK/NIP 18 digit dan Waktu DD/MM/YYYY HH.mm).'
    );
  }

  const grid = bacaGridJadwal(sheetJadwal, cfg.jumlahHari, { bacaNote: false });
  const kamusShift = mesin.kamusShift;
  const barisPerId = {};
  hasil.baris.forEach(function (b) {
    barisPerId[b.pegawai.id || b.pegawai.nama] = b;
  });

  const matriksPegawai = [];

  struktur.grup.forEach(function (grup) {
    const perLabel = petaLabelKonteks(kamusShift, grup.konteks);

    grup.baris.forEach(function (item) {
      const p = item.pegawai;
      const keyPeg = p.id || p.nama;
      const bRekap = barisPerId[keyPeg];
      if (!bRekap) return;

      const nipDigits = String(p.nip || '').replace(/\D/g, '');
      const taps = nipDigits ? (parsed.perNip[nipDigits] || []) : [];

      const selMatriks = {}; // tgl -> { simbol, note, tingkat }

      if (!taps.length) {
        struktur.hari.forEach(function (h) {
          selMatriks[h.tgl] = {
            simbol: '-',
            note: 'Belum ada data mesin untuk NIP ini',
            tingkat: 'muted'
          };
        });
        bRekap.absensi = {
          adaDataMesin: false,
          wajibTap: 0,
          normal: 0,
          lambat_datang: 0,
          cepat_pulang: 0,
          kali_lambat: 0,
          kali_cepat_pulang: 0,
          lupa_absen_datang: 0,
          lupa_absen_pulang: 0,
          tidak_hadir: 0
        };
        matriksPegawai.push({ idPegawai: keyPeg, pegawai: p, kategori: grup.label, sel: selMatriks });
        return;
      }

      const barisGrid = grid[keyPeg] || {};
      const paketShift = [];

      // 1. Bangun paket waktu absolut untuk seluruh hari kerja wajib tap kantor
      struktur.hari.forEach(function (h, idxHari) {
        const dataSel = barisGrid[h.tgl];
        const tertulis = (typeof dataSel === 'object' && dataSel !== null) ? dataSel.nilai : teks(dataSel);
        const r = resolusiSel(tertulis, item.sel[idxHari].kode, perLabel, kamusPelapis, kamusShift);

        if (!r.kode) {
          selMatriks[h.tgl] = { simbol: '-', note: 'Sel jadwal kosong/tidak dikenal', tingkat: 'muted' };
          return;
        }

        const golongan = golonganEfektif(r.kode, r.pelapis, kamusShift, kamusPelapis);
        const shift = kamusShift.perKode[r.kode];

        if (golongan !== GOLONGAN.MASUK || r.pelapis || !shift) {
          const ketNonTap = r.pelapis
            ? 'Pelapis: ' + r.pelapis + ' (tidak wajib tap mesin)'
            : 'Jadwal: ' + (shift ? shift.label : r.kode);
          selMatriks[h.tgl] = { simbol: '-', note: ketNonTap, tingkat: 'muted' };
          return;
        }

        const jmMulai = parseJamMenitShift_(shift.jamMulai);
        let jmSelesai = parseJamMenitShift_(shift.jamSelesai);
        if (!jmMulai || !jmSelesai) {
          selMatriks[h.tgl] = { simbol: '-', note: 'Jam shift tidak diatur', tingkat: 'muted' };
          return;
        }

        const tglObj = h.tanggal instanceof Date ? h.tanggal : new Date(cfg.tahun, cfg.indexBulan, h.tgl);
        if (grup.konteks === BERLAKU.ADMIN && tglObj.getDay() === 5 && jmSelesai.jam === 16 && jmSelesai.menit === 0) {
          jmSelesai = { jam: 16, menit: 30 };
        }

        const targetMasuk = new Date(cfg.tahun, cfg.indexBulan, h.tgl, jmMulai.jam, jmMulai.menit, 0, 0).getTime();
        const offsetHariPulang = shift.lewatTengahMalam ? 1 : 0;
        const targetPulang = new Date(cfg.tahun, cfg.indexBulan, h.tgl + offsetHariPulang, jmSelesai.jam, jmSelesai.menit, 0, 0).getTime();
        const tengahShift = Math.floor((targetMasuk + targetPulang) / 2);

        const marginMasukJam = shift.lewatTengahMalam ? 4.5 : 3.5;
        const marginPulangJam = 4.0;

        paketShift.push({
          tgl: h.tgl,
          hariNama: HARI_INDO[tglObj.getDay()],
          labelShift: shift.label,
          jamKerjaTeks: pad2_(jmMulai.jam) + '.' + pad2_(jmMulai.menit) + '–' + pad2_(jmSelesai.jam) + '.' + pad2_(jmSelesai.menit),
          targetMasuk: targetMasuk,
          targetPulang: targetPulang,
          tengahShift: tengahShift,
          awalMasuk: targetMasuk - marginMasukJam * 3600000,
          akhirPulang: targetPulang + marginPulangJam * 3600000
        });
      });

      // 2. Midpoint Clamping antar paket bersebelahan
      for (let k = 1; k < paketShift.length; k++) {
        const prev = paketShift[k - 1];
        const curr = paketShift[k];
        if (prev.akhirPulang >= curr.awalMasuk) {
          const titikTengah = Math.floor((prev.targetPulang + curr.targetMasuk) / 2);
          prev.akhirPulang = Math.min(prev.akhirPulang, titikTengah);
          curr.awalMasuk = Math.max(curr.awalMasuk, titikTengah + 60000);
        }
      }

      // 3. Klaim tap & susun simbol matriks + note detail
      const terpakai = {};
      const rekapPeg = {
        adaDataMesin: true,
        wajibTap: paketShift.length,
        normal: 0,
        lambat_datang: 0,
        cepat_pulang: 0,
        kali_lambat: 0,
        kali_cepat_pulang: 0,
        lupa_absen_datang: 0,
        lupa_absen_pulang: 0,
        tidak_hadir: 0
      };

      paketShift.forEach(function (pkt) {
        const kandidatMasuk = [];
        const kandidatPulang = [];

        for (let ti = 0; ti < taps.length; ti++) {
          if (terpakai[ti]) continue;
          const t = taps[ti];
          if (t < pkt.awalMasuk) continue;
          if (t > pkt.akhirPulang) break;
          if (t <= pkt.tengahShift) kandidatMasuk.push(ti);
          else kandidatPulang.push(ti);
        }

        let tapMasuk = null;
        let tapPulang = null;
        if (kandidatMasuk.length) {
          tapMasuk = taps[kandidatMasuk[0]];
          kandidatMasuk.forEach(function (idx) { terpakai[idx] = true; });
        }
        if (kandidatPulang.length) {
          tapPulang = taps[kandidatPulang[kandidatPulang.length - 1]];
          kandidatPulang.forEach(function (idx) { terpakai[idx] = true; });
        }

        const mntTargetMasuk = Math.floor(pkt.targetMasuk / 60000);
        const mntTargetPulang = Math.floor(pkt.targetPulang / 60000);
        const mntMasuk = tapMasuk !== null ? Math.floor(tapMasuk / 60000) : null;
        const mntPulang = tapPulang !== null ? Math.floor(tapPulang / 60000) : null;

        let simbol = '';
        let status = '';
        let tingkat = 'ok';
        const bagianSimbol = [];
        const catatanMenit = [];

        if (mntMasuk === null && mntPulang === null) {
          rekapPeg.tidak_hadir++;
          simbol = '!';
          status = 'Tidak Hadir / Data Kosong';
          tingkat = 'err';
          catatanMenit.push('Tidak ada tap masuk & pulang');
        } else if (mntMasuk === null && mntPulang !== null) {
          rekapPeg.lupa_absen_datang++;
          bagianSimbol.push('?D');
          const kurangPulang = mntTargetPulang - mntPulang;
          if (kurangPulang > 0) {
            rekapPeg.cepat_pulang += kurangPulang;
            rekapPeg.kali_cepat_pulang++;
            bagianSimbol.push('PC' + kurangPulang);
            catatanMenit.push('Cepat pulang ' + kurangPulang + ' mnt');
          }
          simbol = bagianSimbol.join('/');
          status = 'Datang belum tercatat (?D)';
          tingkat = 'wrn';
        } else if (mntMasuk !== null && mntPulang === null) {
          rekapPeg.lupa_absen_pulang++;
          const telatMasuk = mntMasuk - mntTargetMasuk;
          if (telatMasuk > 0) {
            rekapPeg.lambat_datang += telatMasuk;
            rekapPeg.kali_lambat++;
            bagianSimbol.push('T' + telatMasuk);
            catatanMenit.push('Lambat ' + telatMasuk + ' mnt');
          }
          bagianSimbol.push('?P');
          simbol = bagianSimbol.join('/');
          status = 'Pulang belum tercatat (?P)';
          tingkat = 'wrn';
        } else {
          const telatMasuk = mntMasuk - mntTargetMasuk;
          const kurangPulang = mntTargetPulang - mntPulang;
          if (telatMasuk > 0) {
            rekapPeg.lambat_datang += telatMasuk;
            rekapPeg.kali_lambat++;
            bagianSimbol.push('T' + telatMasuk);
            catatanMenit.push('Lambat ' + telatMasuk + ' mnt');
          }
          if (kurangPulang > 0) {
            rekapPeg.cepat_pulang += kurangPulang;
            rekapPeg.kali_cepat_pulang++;
            bagianSimbol.push('PC' + kurangPulang);
            catatanMenit.push('Cepat pulang ' + kurangPulang + ' mnt');
          }
          if (!bagianSimbol.length) {
            rekapPeg.normal++;
            simbol = '✓';
            status = 'Normal & Lengkap';
            tingkat = 'ok';
          } else {
            simbol = bagianSimbol.join('/');
            status = catatanMenit.join(' & ');
            tingkat = 'wrn';
          }
        }

        const masukTeks = tapMasuk !== null ? formatTapRelatif_(tapMasuk, cfg.tahun, cfg.indexBulan, pkt.tgl) : '-';
        const pulangTeks = tapPulang !== null ? formatTapRelatif_(tapPulang, cfg.tahun, cfg.indexBulan, pkt.tgl) : '-';

        selMatriks[pkt.tgl] = {
          simbol: simbol,
          tingkat: tingkat,
          note:
            'Shift: ' + pkt.labelShift + ' (' + pkt.jamKerjaTeks + ')\n' +
            'Masuk: ' + masukTeks + '\n' +
            'Pulang: ' + pulangTeks + '\n' +
            'Hasil: ' + status
        };
      });

      bRekap.absensi = rekapPeg;
      matriksPegawai.push({ idPegawai: keyPeg, pegawai: p, kategori: grup.label, sel: selMatriks });
    });
  });

  hasil.cekAbsensi = {
    aktif: true,
    namaBerkas: namaBerkas || 'mesin_absensi.txt',
    totalTap: parsed.totalTap,
    rentangTeks: parsed.rentangTeks,
    matriksPegawai: matriksPegawai
  };
}

function pad2_(n) {
  return n < 10 ? '0' + n : String(n);
}

function formatWaktuTap_(ms, pakaiTanggal) {
  const d = new Date(ms);
  const jam = pad2_(d.getHours()) + '.' + pad2_(d.getMinutes());
  if (!pakaiTanggal) return jam;
  return pad2_(d.getDate()) + '/' + pad2_(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + jam;
}

function formatTapRelatif_(ms, thnJadwal, idxBulanJadwal, tglJadwal) {
  const d = new Date(ms);
  const jam = pad2_(d.getHours()) + '.' + pad2_(d.getMinutes());
  if (d.getFullYear() === thnJadwal && d.getMonth() === idxBulanJadwal && d.getDate() === tglJadwal) {
    return jam;
  }
  return jam + ' (' + pad2_(d.getDate()) + '/' + pad2_(d.getMonth() + 1) + ')';
}

// ------------------------------------------------------------------
// RENDER MATRIKS KALENDER & RINGKASAN DI SHEET REKAP-YYYY-MM
// ------------------------------------------------------------------

function gambarBagianAbsensiDiRekap(sheet, barisAwal, hasil, cfg) {
  if (!hasil.cekAbsensi || !hasil.cekAbsensi.aktif) return barisAwal;

  let baris = barisAwal;
  const info = hasil.cekAbsensi;

  // --- BLOK 1: RINGKASAN PER PEGAWAI ---
  const kolRingkas = 12;
  sheet.getRange(baris, 1, 1, kolRingkas).merge();
  sheet.getRange(baris, 1)
    .setValue('RINGKASAN CEK ABSENSI MESIN (BIOMETRIK) — ' + cfg.bulan.toUpperCase() + ' ' + cfg.tahun)
    .setFontFamily(FONT).setFontSize(10).setFontWeight('bold')
    .setBackground('#17365d').setFontColor('#ffffff')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(baris, 24);
  baris++;

  sheet.getRange(baris, 1, 1, kolRingkas).merge();
  sheet.getRange(baris, 1)
    .setValue(
      'Sumber log: ' + info.namaBerkas + '  |  Rentang rekaman: ' + info.rentangTeks +
      '  |  Total tap valid: ' + info.totalTap + '  |  Aturan: Tanpa toleransi (0 mnt), lintas hari & akhir bulan otomatis'
    )
    .setFontFamily(FONT).setFontSize(8).setFontStyle('italic')
    .setBackground('#dbeafe').setFontColor('#17365d')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(baris, 18);
  baris++;

  const headerRingkas = [
    'No', 'Nama', 'NIP', 'Kategori', 'Wajib Tap (Hari)', 'Normal (Hari)',
    'Lambat Datang (mnt)', 'Cepat Pulang (mnt)', 'Lupa Absen Datang (Hari)',
    'Lupa Absen Pulang (Hari)', 'Tidak Hadir (Hari)', 'Status Mesin'
  ];
  sheet.getRange(baris, 1, 1, kolRingkas)
    .setValues([headerRingkas])
    .setFontFamily(FONT).setFontSize(8).setFontWeight('bold')
    .setBackground('#f3f4f6').setFontColor('#111827')
    .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true)
    .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  sheet.setRowHeight(baris, 28);
  baris++;

  const dataRingkas = [];
  const bgRingkas = [];
  const fgRingkas = [];

  hasil.baris.forEach(function (b, idx) {
    const ab = b.absensi || { adaDataMesin: false };
    if (!ab.adaDataMesin) {
      dataRingkas.push([
        idx + 1, b.pegawai.nama, "'" + teks(b.pegawai.nip), b.kategori,
        '-', '-', '-', '-', '-', '-', '-', 'Belum Ada Data Mesin (-)'
      ]);
      bgRingkas.push(new Array(kolRingkas).fill('#f9fafb'));
      fgRingkas.push(new Array(kolRingkas).fill('#6b7280'));
      return;
    }

    const jmlLambat = ab.kali_lambat || (ab.lambat_datang > 0 ? 1 : 0);
    const jmlCepat = ab.kali_cepat_pulang || (ab.cepat_pulang > 0 ? 1 : 0);
    const totalTemuan = jmlLambat + jmlCepat + ab.lupa_absen_datang + ab.lupa_absen_pulang + ab.tidak_hadir;
    const statusMesin = totalTemuan === 0 ? 'Lengkap & Tepat Waktu' : (totalTemuan + ' catatan');
    dataRingkas.push([
      idx + 1, b.pegawai.nama, "'" + teks(b.pegawai.nip), b.kategori,
      ab.wajibTap, ab.normal, ab.lambat_datang, ab.cepat_pulang,
      ab.lupa_absen_datang, ab.lupa_absen_pulang, ab.tidak_hadir, statusMesin
    ]);

    const rowBg = new Array(kolRingkas).fill('#ffffff');
    const rowFg = new Array(kolRingkas).fill('#111827');
    if (ab.tidak_hadir > 0) {
      rowBg[10] = '#fee2e2'; rowFg[10] = '#991b1b';
      rowBg[11] = '#fee2e2'; rowFg[11] = '#991b1b';
    } else if (totalTemuan > 0) {
      rowBg[11] = '#fef3c7'; rowFg[11] = '#92400e';
    } else {
      rowBg[11] = '#dcfce7'; rowFg[11] = '#166534';
    }
    bgRingkas.push(rowBg);
    fgRingkas.push(rowFg);
  });

  if (dataRingkas.length) {
    sheet.getRange(baris, 1, dataRingkas.length, kolRingkas)
      .setValues(dataRingkas)
      .setBackgrounds(bgRingkas)
      .setFontColors(fgRingkas)
      .setFontFamily(FONT).setFontSize(8)
      .setVerticalAlignment('middle')
      .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
    sheet.getRange(baris, 1, dataRingkas.length, 1).setHorizontalAlignment('center');
    sheet.getRange(baris, 3, dataRingkas.length, 10).setHorizontalAlignment('center');
    sheet.setRowHeights(baris, dataRingkas.length, 20);
    baris += dataRingkas.length;
  }

  // --- BLOK 2: MATRIKS KALENDER EVALUASI ABSENSI HARIAN (Gaya Jadwal Kerja) ---
  baris += 2;
  const jumlahHari = cfg.jumlahHari;
  const totalKolMatriks = 3 + jumlahHari;
  const maksKolDibutuhkan = Math.max(totalKolMatriks, KOLOM_IDX_MATRIKS_ABSENSI);
  if (sheet.getMaxColumns() < maksKolDibutuhkan) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), maksKolDibutuhkan - sheet.getMaxColumns());
  }

  sheet.getRange(baris, 1, 1, totalKolMatriks).merge();
  sheet.getRange(baris, 1)
    .setValue('MATRIKS RINCIAN LOG & EVALUASI ABSENSI HARIAN — ' + cfg.bulan.toUpperCase() + ' ' + cfg.tahun)
    .setFontFamily(FONT).setFontSize(10).setFontWeight('bold')
    .setBackground('#17365d').setFontColor('#ffffff')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(baris, 24);
  baris++;

  sheet.getRange(baris, 1, 1, totalKolMatriks).merge();
  sheet.getRange(baris, 1)
    .setValue(
      'Arahkan kursor ke sel untuk melihat jam Masuk/Pulang. Sel dapat DIEDIT MANUAL (misal ubah ! / ?P menjadi ✓ bila terjadi pemadaman listrik/mesin rusak) — Cetak Rekap A4 otomatis mengikuti isi matriks ini.'
    )
    .setFontFamily(FONT).setFontSize(8).setFontStyle('italic')
    .setBackground('#fff8e1').setFontColor('#6b5200')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(baris, 18);
  baris++;

  // Header Tanggal & Hari (2 baris seperti Jadwal Kerja)
  const rowTgl = ['No', 'Nama', 'NIP'];
  const rowHari = ['', '', ''];
  const hariSingkat = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  for (let d = 1; d <= jumlahHari; d++) {
    rowTgl.push(d);
    const dt = new Date(cfg.tahun, cfg.indexBulan, d);
    rowHari.push(hariSingkat[dt.getDay()]);
  }

  sheet.getRange(baris, 1, 2, totalKolMatriks)
    .setValues([rowTgl, rowHari])
    .setFontFamily(FONT).setFontSize(8).setFontWeight('bold')
    .setBackground('#e2e8f0').setFontColor('#1e293b')
    .setHorizontalAlignment('center').setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#94a3b8', SpreadsheetApp.BorderStyle.SOLID);
  for (let c = 1; c <= 3; c++) {
    sheet.getRange(baris, c, 2, 1).merge();
  }
  sheet.setRowHeights(baris, 2, 18);
  baris += 2;

  // Isi baris pegawai matriks
  const barisMulaiData = baris;
  const matriksList = info.matriksPegawai || [];
  const nilaiMatriks = [];
  const bgMatriks = [];
  const fgMatriks = [];
  const notesMatriks = [];
  const idxMatriks = [];

  matriksList.forEach(function (item, idx) {
    const rowVal = [idx + 1, item.pegawai.nama, "'" + teks(item.pegawai.nip)];
    const rowBg = ['#ffffff', '#ffffff', '#ffffff'];
    const rowFg = ['#111827', '#111827', '#475569'];
    const rowNote = ['', '', ''];

    for (let d = 1; d <= jumlahHari; d++) {
      const cell = item.sel[d] || { simbol: '-', note: '', tingkat: 'muted' };
      rowVal.push(cell.simbol);
      rowNote.push(cell.note || '');

      if (cell.tingkat === 'ok') {
        rowBg.push('#dcfce7'); rowFg.push('#166534');
      } else if (cell.tingkat === 'wrn') {
        rowBg.push('#fef3c7'); rowFg.push('#92400e');
      } else if (cell.tingkat === 'err') {
        rowBg.push('#fee2e2'); rowFg.push('#991b1b');
      } else {
        rowBg.push('#f3f4f6'); rowFg.push('#6b7280');
      }
    }

    nilaiMatriks.push(rowVal);
    bgMatriks.push(rowBg);
    fgMatriks.push(rowFg);
    notesMatriks.push(rowNote);
    idxMatriks.push([item.idPegawai]);
  });

  if (nilaiMatriks.length) {
    const rMat = sheet.getRange(barisMulaiData, 1, nilaiMatriks.length, totalKolMatriks);
    rMat.setValues(nilaiMatriks)
      .setBackgrounds(bgMatriks)
      .setFontColors(fgMatriks)
      .setNotes(notesMatriks)
      .setFontFamily(FONT).setFontSize(8)
      .setVerticalAlignment('middle')
      .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

    sheet.getRange(barisMulaiData, 1, nilaiMatriks.length, 1).setHorizontalAlignment('center');
    sheet.getRange(barisMulaiData, 2, nilaiMatriks.length, 1).setHorizontalAlignment('left').setFontWeight('bold');
    sheet.getRange(barisMulaiData, 3, nilaiMatriks.length, 1).setHorizontalAlignment('center');
    sheet.getRange(barisMulaiData, 4, nilaiMatriks.length, jumlahHari)
      .setHorizontalAlignment('center').setFontWeight('bold');
    sheet.setRowHeights(barisMulaiData, nilaiMatriks.length, 20);

    // Simpan ID pegawai di kolom tersembunyi AL untuk pembacaan balik saat cetak A4
    sheet.getRange(barisMulaiData, KOLOM_IDX_MATRIKS_ABSENSI, idxMatriks.length, 1).setValues(idxMatriks);
    sheet.hideColumns(KOLOM_IDX_MATRIKS_ABSENSI, 1);

    // Atur lebar kolom tanggal matriks (kolom 16..3+jumlahHari) agar ringkas & pas
    if (totalKolMatriks >= 16) {
      sheet.setColumnWidths(16, totalKolMatriks - 15, 44);
    }

    baris += nilaiMatriks.length;
  }

  // Simpan lokasi matriks di Y2
  sheet.getRange(2, KOLOM_META_REKAP_ABSENSI).setValue('MATRIKS1:' + JSON.stringify({
    periode: kodePeriode(cfg),
    startRow: barisMulaiData,
    endRow: barisMulaiData + nilaiMatriks.length - 1,
    jumlahHari: jumlahHari
  }));

  // --- LEGENDA SIMBOL ---
  baris++;
  const legenda = [
    ['✓', 'Hadir normal & tepat waktu', '#dcfce7', '#166534'],
    ['T25', 'Terlambat 25 menit (angka = jumlah menit)', '#fef3c7', '#92400e'],
    ['PC25', 'Pulang cepat 25 menit (angka = jumlah menit)', '#fef3c7', '#92400e'],
    ['?D', 'Data absen Datang belum tercatat (pulang ada)', '#fef3c7', '#92400e'],
    ['?P', 'Data absen Pulang belum tercatat (datang ada)', '#fef3c7', '#92400e'],
    ['!', 'Jam / data kosong pada hari kerja wajib', '#fee2e2', '#991b1b'],
    ['-', 'Libur / Cuti / Sakit / DL / WFH / belum ada data mesin', '#f3f4f6', '#6b7280']
  ];

  sheet.getRange(baris, 1, 1, 8).merge();
  sheet.getRange(baris, 1)
    .setValue('LEGENDA SIMBOL ABSENSI')
    .setFontFamily(FONT).setFontSize(8).setFontWeight('bold')
    .setBackground('#e2e8f0').setFontColor('#1e293b');
  baris++;

  legenda.forEach(function (lg) {
    sheet.getRange(baris, 1).setValue(lg[0]).setBackground(lg[2]).setFontColor(lg[3])
      .setFontFamily(FONT).setFontSize(8).setFontWeight('bold').setHorizontalAlignment('center');
    sheet.getRange(baris, 2, 1, 7).merge();
    sheet.getRange(baris, 2).setValue(lg[1]).setBackground('#ffffff').setFontColor('#334155')
      .setFontFamily(FONT).setFontSize(8).setHorizontalAlignment('left');
    sheet.getRange(baris, 1, 1, 8).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
    sheet.setRowHeight(baris, 18);
    baris++;
  });

  return baris;
}

// ------------------------------------------------------------------
// METADATA & PEMBACAAN LIVE DARI MATRIKS SHEET REKAP-YYYY-MM
// ------------------------------------------------------------------

function simpanMetaAbsensiRekap_(sheet, cfg, hasil) {
  if (!hasil.cekAbsensi || !hasil.cekAbsensi.aktif) return;

  const peta = {};
  hasil.baris.forEach(function (b) {
    const kunci = b.pegawai.id || b.pegawai.nip || b.pegawai.nama;
    if (kunci && b.absensi) {
      peta[kunci] = b.absensi;
    }
  });

  const payload = JSON.stringify({
    schema: 1,
    periode: kodePeriode(cfg),
    perPegawai: peta
  });

  if (sheet.getMaxColumns() < KOLOM_META_REKAP_ABSENSI) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), KOLOM_META_REKAP_ABSENSI - sheet.getMaxColumns());
  }
  sheet.getRange(1, KOLOM_META_REKAP_ABSENSI).setValue('ABSENSI1:' + payload);
  sheet.hideColumns(KOLOM_META_REKAP_ABSENSI, 1);
}

/**
 * Parse satu sel simbol matriks (yang mungkin sudah diedit manual oleh user).
 * Contoh valid: "✓", "T25", "PC15", "T10/PC5", "?D", "?P", "?", "!", "-".
 */
function parseSelMatriksAbsensi_(nilaiSel) {
  const s = teksAtas(nilaiSel);
  const res = {
    lambatMenit: 0,
    cepatPulangMenit: 0,
    lupaDatang: 0,
    lupaPulang: 0,
    tidakHadir: 0
  };
  if (!s || s === '-' || s === '✓' || s === 'V' || s === 'OK' || s === 'NORMAL') {
    return res;
  }

  const mTelat = s.match(/\bT\s*(\d+)/);
  if (mTelat) res.lambatMenit += Number(mTelat[1]);

  const mCepat = s.match(/\bPC\s*(\d+)/);
  if (mCepat) res.cepatPulangMenit += Number(mCepat[1]);

  if (/\?D\b/.test(s)) {
    res.lupaDatang += 1;
  } else if (/\?P\b/.test(s) || s.indexOf('?') !== -1) {
    res.lupaPulang += 1;
  }

  if (s.indexOf('!') !== -1) {
    res.tidakHadir += 1;
  }

  return res;
}

/**
 * Muat absensi untuk Cetak Rekap A4:
 * Prioritas 1 -> Baca LIVE dari Matriks Kalender di sheet Rekap-YYYY-MM (mengikuti editan manual!).
 * Prioritas 2 -> Fallback ke metadata ABSENSI1 di Y1.
 */
function muatAbsensiDariSheetRekap_(cfg, hasil) {
  const sheetRekap = ambilSheet(namaSheetRekap(cfg), false);
  if (!sheetRekap || sheetRekap.getMaxColumns() < KOLOM_META_REKAP_ABSENSI) return;

  // Muat status adaDataMesin dari ABSENSI1 (Y1)
  const petaDasar = {};
  const rawMeta = teks(sheetRekap.getRange(1, KOLOM_META_REKAP_ABSENSI).getValue());
  if (rawMeta.indexOf('ABSENSI1:') === 0) {
    try {
      const parsedMeta = JSON.parse(rawMeta.slice('ABSENSI1:'.length));
      if (parsedMeta && parsedMeta.periode === kodePeriode(cfg) && parsedMeta.perPegawai) {
        Object.assign(petaDasar, parsedMeta.perPegawai);
      }
    } catch (e) { /* abaikan */ }
  }

  // Cek apakah ada matriks live di Y2 (MATRIKS1:)
  const rawMat = teks(sheetRekap.getRange(2, KOLOM_META_REKAP_ABSENSI).getValue());
  if (rawMat.indexOf('MATRIKS1:') === 0) {
    try {
      const infoMat = JSON.parse(rawMat.slice('MATRIKS1:'.length));
      if (infoMat && infoMat.periode === kodePeriode(cfg) && infoMat.endRow >= infoMat.startRow) {
        const jmlBaris = infoMat.endRow - infoMat.startRow + 1;
        const jmlHari = infoMat.jumlahHari || cfg.jumlahHari;

        const ids = sheetRekap.getRange(infoMat.startRow, KOLOM_IDX_MATRIKS_ABSENSI, jmlBaris, 1).getValues();
        const selGrid = sheetRekap.getRange(infoMat.startRow, 4, jmlBaris, jmlHari).getValues();

        const livePerId = {};
        for (let r = 0; r < jmlBaris; r++) {
          const idPeg = teks(ids[r][0]);
          if (!idPeg) continue;
          const dasar = petaDasar[idPeg];
          const adaMesin = dasar ? !!dasar.adaDataMesin : selGrid[r].some(function (v) {
            const tv = teks(v);
            return tv && tv !== '-';
          });

          const akum = {
            adaDataMesin: adaMesin,
            lambat_datang: 0,
            cepat_pulang: 0,
            lupa_absen_datang: 0,
            lupa_absen_pulang: 0,
            tidak_hadir: 0
          };

          for (let c = 0; c < jmlHari; c++) {
            const pSel = parseSelMatriksAbsensi_(selGrid[r][c]);
            akum.lambat_datang += pSel.lambatMenit;
            akum.cepat_pulang += pSel.cepatPulangMenit;
            akum.lupa_absen_datang += pSel.lupaDatang;
            akum.lupa_absen_pulang += pSel.lupaPulang;
            akum.tidak_hadir += pSel.tidakHadir;
          }
          livePerId[idPeg] = akum;
        }

        hasil.baris.forEach(function (b) {
          const kunci = b.pegawai.id || b.pegawai.nip || b.pegawai.nama;
          if (kunci && livePerId[kunci]) {
            b.absensi = livePerId[kunci];
          }
        });
        hasil.cekAbsensi = { aktif: true };
        return;
      }
    } catch (e) { /* fallback ke ABSENSI1 */ }
  }

  if (Object.keys(petaDasar).length) {
    hasil.baris.forEach(function (b) {
      const kunci = b.pegawai.id || b.pegawai.nip || b.pegawai.nama;
      if (kunci && petaDasar[kunci]) {
        b.absensi = petaDasar[kunci];
      }
    });
    hasil.cekAbsensi = { aktif: true };
  }
}
