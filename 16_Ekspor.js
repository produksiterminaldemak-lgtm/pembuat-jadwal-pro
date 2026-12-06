/** Ekspor JSONL dari snapshot dan grid aktual. Pembaca bersama ada di 07_Baca_Jadwal. */
const SHEET_EKSPOR = "Ekspor_JSONL";

function eksporJsonlKeLayar() {
  jalankanEkspor(function (baris, ringkas) {
    tampilkanDialogSalin(baris, ringkas);
  });
}

function eksporJsonlKeSheet() {
  jalankanEkspor(function (baris, ringkas) {
    const sheet = pastikanSheetAda(SHEET_EKSPOR);
    sheet.clear();
    sheet.getRange(1, 1, baris.length, 1).setValues(baris.map(function (b) { return [b]; }));
    sheet.setColumnWidth(1, 900);
    sheet.getRange(1, 1, baris.length, 1).setFontFamily('Roboto Mono').setFontSize(8);
    sheet.activate();

    tampilkanLaporan('Ekspor JSONL',
      '<div class="item ok"><b>' + SHEET_EKSPOR + '</b> berisi ' + baris.length + ' baris.' +
      '<span class="lok">Baris 1 = meta, sisanya satu baris per pegawai per hari.</span></div>' +
      ringkas +
      '<div class="item wrn">Untuk menyimpan sebagai berkas: blok kolom A, salin, tempel ke ' +
      'editor teks, simpan dengan akhiran <code>.jsonl</code>.</div>');
  });
}

function jalankanEkspor(sesudah) {
  try {
    const paket=muatJadwalTersimpan_();
    const cfg=paket.cfg, mesin=paket.mesin, kamusPelapis=paket.kamusPelapis;
    const hariLibur=paket.hariLibur, struktur=paket.struktur, sheet=paket.sheet;

    const hasil = rakitRecord(sheet, struktur, cfg, mesin, kamusPelapis, hariLibur);
    const record = hasil.record;
    const catatan = [catatanBaca('Jadwal', hasil)];

    const meta = rakitMeta(cfg, mesin, kamusPelapis, hariLibur, record.length);
    const baris = [JSON.stringify(meta)].concat(record.map(function (r) { return JSON.stringify(r); }));

    sesudah(baris, catatan.join(''));

  } catch (e) {
    pesan('Error', e.message);
  }
}

function catatanBaca(nama, hasil) {
  const rincian = Object.keys(hasil.jumlahPelapis).map(function (k) {
    return k + ': ' + hasil.jumlahPelapis[k];
  }).join(', ');

  return '<div class="item ok"><b>' + nama + '</b> — ' + hasil.record.length + ' baris' +
         (rincian ? '<span class="lok">Pelapis terbaca — ' + rincian + '</span>' : '') + '</div>' +
         (hasil.takDikenal.length
           ? '<div class="item wrn"><b>' + nama + '</b>: ' + hasil.takDikenal.length +
             ' sel kosong/tidak dikenali; periksa <code>status_baca</code>.' +
             '<span class="lok">' + hasil.takDikenal.slice(0, 6).join(' | ') + '</span></div>'
           : '');
}

function rakitRecord(sheet, struktur, cfg, mesin, kamusPelapis, hariLibur) {
  const grid = bacaGridJadwal(sheet, cfg.jumlahHari);
  const kamusShift = mesin.kamusShift;

  const record = [];
  const takDikenal = [];
  const jumlahPelapis = {};

  struktur.grup.forEach(function (grup) {
    // Peta balik dibuat per grup: "Libur" di baris regu berarti kode L,
    // di baris admin berarti LB. Satu peta global akan salah menebak.
    const perLabel = petaLabelKonteks(kamusShift, grup.konteks || struktur.konteks);

    grup.baris.forEach(function (item) {
      const p = item.pegawai;
      const kunci = p.id || p.nama;
      const barisGrid = grid[kunci] || {};

      struktur.hari.forEach(function (h, i) {
        const dasarMesin = item.sel[i];              // shift seharusnya
        const tertulis = barisGrid[h.tgl];           // shift sebenarnya di sel

        const hasil = resolusiSel(tertulis, dasarMesin.kode, perLabel, kamusPelapis);
        const kodeDasar = hasil.kode;
        const pelapis = hasil.pelapis;
        const statusBaca = hasil.status;

        if (pelapis) jumlahPelapis[pelapis] = (jumlahPelapis[pelapis] || 0) + 1;
        if (statusBaca === 'tidak_dikenal' || statusBaca === 'kosong') {
          takDikenal.push(p.nama + ' tgl ' + h.tgl + ': "' + tertulis + '"');
        }

        record.push(
          buatRecord(p, h, kodeDasar, pelapis, statusBaca, struktur, cfg, kamusShift, kamusPelapis, hariLibur)
        );
      });
    });
  });

  return { record: record, takDikenal: takDikenal, jumlahPelapis: jumlahPelapis };
}

function buatRecord(p, h, kodeDasar, pelapis, statusBaca, struktur, cfg, kamusShift, kamusPelapis, hariLibur) {
  const shift = kamusShift.perKode[kodeDasar] || null;
  const golongan = kodeDasar ? golonganEfektif(kodeDasar, pelapis, kamusShift, kamusPelapis) : null;
  const masuk = (golongan === GOLONGAN.MASUK);
  const iso = keIso(h.tanggal);
  const liburHariIni = hariLibur.peta[iso] || null;

  const waktu = rentangWaktu(iso, shift, masuk, cfg.zonaWaktu);
  const itemPelapis = pelapis ? kamusPelapis.perKode[pelapis] : null;

  return {
    tipe:        'jadwal',
    periode:     struktur.periode,
    unit:        cfg.lokasiTugas,
    konteks:     p.kategori,
    id_pegawai:  p.id,
    nama:        p.nama,
    nip:         p.nip,
    nip_tampil:  p.nipLengkap,
    jenis:       p.jenis,
    kategori:    p.kategori,
    ketua:       !!p.ketua,
    tanggal:     iso,
    tanggal_ke:  h.tgl,
    hari:        h.namaHari,
    kode_shift:  kodeDasar,
    shift:       shift ? shift.label : kodeDasar,
    tampil:      pelapis ? pelapis : (shift ? shift.labelSel : kodeDasar),
    pelapis:     pelapis,
    pelapis_label: itemPelapis ? itemPelapis.label : null,
    golongan:    golongan,
    masuk:       masuk,
    jam_mulai:   shift ? (shift.jamMulai || null) : null,
    jam_selesai: shift ? (shift.jamSelesai || null) : null,
    mulai:       waktu.mulai,
    selesai:     waktu.selesai,
    libur:       liburHariIni ? { jenis: liburHariIni.golongan, keterangan: liburHariIni.keterangan } : null,
    status_baca: statusBaca
  };
}

function rentangWaktu(iso, shift, masuk, zona) {
  if (!masuk || !shift || !shift.jamMulai || !shift.jamSelesai) {
    return { mulai: null, selesai: null };
  }

  const jamMulai = shift.jamMulai.replace('.', ':');
  const jamSelesai = shift.jamSelesai.replace('.', ':');

  let isoSelesai = iso;
  if (shift.lewatTengahMalam) {
    const t = keTanggal(iso);
    isoSelesai = keIso(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 12, 0, 0));
  }

  return {
    mulai:   iso + 'T' + jamMulai + ':00' + zona,
    selesai: isoSelesai + 'T' + jamSelesai + ':00' + zona
  };
}

function rakitMeta(cfg, mesin, kamusPelapis, hariLibur, jumlahRecord) {
  const blok = bagiBlok(cfg.jumlahHari, 16);

  return {
    tipe:          'meta',
    versi:         VERSI_APLIKASI,
    dibuat:        keIso(new Date()),
    periode:       kodePeriode(cfg),
    bulan:         cfg.bulan,
    tahun:         cfg.tahun,
    jumlah_hari:   cfg.jumlahHari,
    jumlah_record: jumlahRecord,
    unit:          cfg.lokasiTugas,
    zona_waktu:    cfg.zonaWaktu,
    pejabat: {
      nama:       cfg.namaWasatpel,
      nip:        cfg.nipWasatpel,
      jabatan:    cfg.jabatanPenandatangan,
      ditetapkan: cfg.ditetapkanTgl ? keIso(cfg.ditetapkanTgl) : null
    },
    pola_siklus: {
      panjang: mesin.pola.panjang,
      urutan:  mesin.pola.urutan,
      label:   mesin.pola.label
    },
    jangkar: Object.keys(mesin.jangkar).map(function (r) {
      return {
        regu:       r,
        tanggal:    keIso(mesin.jangkar[r].tanggal),
        shift_awal: mesin.jangkar[r].shiftAwal
      };
    }),
    kode_shift: mesin.kamusShift.daftar.map(function (i) {
      return {
        kode: i.kode, label: i.label, label_sel: i.labelSel, jam_kerja:i.jamKerja,
        jam_mulai: i.jamMulai || null, jam_selesai: i.jamSelesai || null,
        lewat_tengah_malam: i.lewatTengahMalam,
        warna_bg: i.warnaBg, warna_font: i.warnaFont,
        golongan: i.golongan, berlaku: i.berlaku
      };
    }),
    kode_pelapis: kamusPelapis.daftar.map(function (p) {
      return {
        kode: p.kode, label: p.label,
        warna_bg: p.warnaBg, warna_font: p.warnaFont,
        hitung_sebagai: p.hitungSebagai, kolom_rincian: p.kolomRincian
      };
    }),
    libur: hariLibur.liburNasional.concat(hariLibur.cutiBersama).map(function (l) {
      return { tanggal: keIso(l.tanggal), jenis: l.golongan, keterangan: l.keterangan };
    }),
    blok_cetak: blok.map(function (b) { return [b.dari + 1, b.sampai + 1]; }),
    catatan: 'Satu baris berikutnya = satu pegawai pada satu hari. ' +
             'Field "pelapis" berisi WFH/DL/CT/SK bila ada; "kode_shift" tetap ' +
             'menyimpan shift dasarnya. Field "masuk" sudah memperhitungkan pelapis.'
  };
}

function tampilkanDialogSalin(baris, ringkas) {
  const isi = baris.join('\n');

  const html =
    '<style>' +
    'body{font:13px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;padding:12px;color:#1f2933;margin:0}' +
    'textarea{width:100%;height:300px;font:10px/1.4 "Roboto Mono",monospace;' +
    'border:1px solid #cbd3da;border-radius:5px;padding:8px;box-sizing:border-box;white-space:pre}' +
    'button{background:#1f2933;color:#fff;border:0;border-radius:5px;padding:9px 16px;' +
    'font-size:13px;cursor:pointer;margin-top:8px}' +
    'button:hover{background:#3b4754}' +
    '.info{font-size:11px;color:#6b7785;margin:6px 0}' +
    '.item{padding:7px 9px;margin-bottom:5px;border-radius:5px;border-left:4px solid #ccc;background:#f7f9fb}' +
    '.ok{border-color:#2e7d32}.wrn{border-color:#f9a825;background:#fffdf3}' +
    '.lok{color:#6b7785;font-size:11px;display:block;margin-top:3px}' +
    '</style>' +
    ringkas +
    '<div class="info">' + baris.length + ' baris. Baris pertama berisi meta.</div>' +
    '<textarea id="isi" readonly>' + escapeHtml(isi) + '</textarea>' +
    '<button onclick="salin()">Salin semua</button>' +
    '<span id="status" class="info" style="margin-left:10px"></span>' +
    '<script>' +
    'function salin(){' +
    'var t=document.getElementById("isi");t.focus();t.select();' +
    'try{document.execCommand("copy");document.getElementById("status").textContent="Tersalin.";}' +
    'catch(e){document.getElementById("status").textContent="Tekan Ctrl+C / Cmd+C.";}' +
    '}' +
    '</script>';

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setWidth(720).setHeight(560),
    'Ekspor JSONL'
  );
}
