/**
 * 18_Cetak_Rekap_Html.gs — Pembuat Jadwal v3.0
 *
 * Dokumen Cetak Rekap A4 (HTML).
 *
 * BUKAN print dari Sheet Rekap.
 *
 * Alurnya:
 *   Jadwal hasil generate
 *        ↓
 *   hitungRekap()
 *        ↓
 *   HTML
 *        ↓
 *   Dialog "Salin HTML"
 *        ↓
 *   Chrome
 *        ↓
 *   Print A4 Landscape
 *
 * Struktur visual mengikuti dokumen rekap A4 contoh:
 *   - kop instansi
 *   - judul
 *   - periode
 *   - tabel rekap
 *   - kelompok pegawai
 *   - tanda tangan
 *
 * Sumber data tetap SHEET HASIL GENERATE melalui hitungRekap(),
 * sehingga WFH / DL / Cuti / Sakit yang diketik manual setelah
 * generate tetap tercermin pada dokumen.
 */

// ------------------------------------------------------------------
// ENTRY POINT
// ------------------------------------------------------------------

function cetakRekapHtml() {
  try {
    const paket=muatJadwalTersimpan_();
    const cfg=paket.cfg, mesin=paket.mesin, kamusPelapis=paket.kamusPelapis;
    const hariLibur=paket.hariLibur, struktur=paket.struktur, sheetJadwal=paket.sheet;

const hasil = hitungRekap(
  sheetJadwal, struktur, cfg, mesin, kamusPelapis
);

muatAbsensiDariSheetRekap_(cfg, hasil);

// SK dan SKC sudah punya kolom tetap sendiri (lihat KOLOM_REKAP_ABSENSI),
// jadi disingkirkan dari daftar kolom pelapis generik supaya tidak dobel.
const kodeTerpakai = kodePelapisTerpakaiDiAbsensi();
hasil.pelapisRekap = hasil.pelapisRekap.filter(function (p) {
  return kodeTerpakai.indexOf(p.kode) === -1;
});

hasil._kamusShift = mesin.kamusShift;
hasil._kamusPelapis = kamusPelapis;

    if (!hasil.baris.length) {
      pesan(
        'Rekap kosong',
        'Tidak ada pegawai yang dapat dicetak.'
      );
      return;
    }

    const html = rakitDokumenRekapHtml(
      cfg,
      mesin,
      kamusPelapis,
      hasil
    );

    tampilkanDialogCetakRekap(
      html,
      cfg,
      hasil
    );

  } catch (e) {
  pesan(
    'Error',
    e.message + '\n\n' + e.stack
  );
}
}


// ------------------------------------------------------------------
// KELOMPOK
// ------------------------------------------------------------------

/**
 * Dokumen contoh mengelompokkan pegawai berdasarkan jenis:
 *
 * PNS
 * PPPK
 * PPPK PW
 *
 * Rekap mesin sendiri menyimpan jenis pegawai di
 * `b.pegawai.jenis`, sehingga kita tidak perlu menebak dari NIP.
 */

function urutkanBarisRekapMenurutPangkat(baris) {
  const mapBaris = {};

  baris.forEach(function (b) {
    const id = b.pegawai._baris;

    if (id !== undefined && id !== null) {
      mapBaris[id] = b;
    }
  });

  const pegawaiUrut =
    urutkanPegawaiPangkat(
      baris.map(function (b) {
        return b.pegawai;
      })
    );

  return pegawaiUrut
    .map(function (pegawai) {
      return mapBaris[pegawai._baris];
    })
    .filter(function (b) {
      return !!b;
    });
}

function kelompokRekapMenurutJenis(hasil) {
  const pengawas = [];
  const pns = [];
  const pppk = [];
  const pppkPw = [];
  const lainnya = [];

  hasil.baris.forEach(function (b) {
    const pegawai = b.pegawai;

    const jabatan =
      teksAtas(pegawai.jabatan)
        .replace(/\s+/g, ' ')
        .trim();

    const jenis =
      teksAtas(pegawai.jenis)
        .replace(/\s+/g, ' ')
        .trim();

    if (
      jabatan === 'PENGAWAS SATUAN PELAYANAN'
    ) {
      pengawas.push(b);
      return;
    }

    if (jenis === 'PNS') {
      pns.push(b);
      return;
    }

    if (jenis === 'PPPK') {
      pppk.push(b);
      return;
    }

    if (
      jenis === 'PPPK PW' ||
      jenis === 'PPPK PARUH WAKTU'
    ) {
      pppkPw.push(b);
    } else { lainnya.push(b); }
  });

  const kelompok = [];

if (pengawas.length || pns.length) {

  const barisPns =
    urutkanBarisRekapMenurutPangkat(
      pengawas.concat(pns)
    );

  kelompok.push({
    jenis: 'PNS',
    pengawas: pengawas,
    baris: barisPns
  });
}

if (pppk.length) {

  kelompok.push({
    jenis: 'PPPK',
    baris:
      urutkanBarisRekapMenurutPangkat(
        pppk
      )
  });

}

if (pppkPw.length) {

  kelompok.push({
    jenis: 'PPPK PW',
    baris:
      urutkanBarisRekapMenurutPangkat(
        pppkPw
      )
  });

}

  if(lainnya.length) kelompok.push({jenis:"Lainnya",baris:urutkanBarisRekapMenurutPangkat(lainnya)});
  return kelompok;
}


function judulKelompokRekap(jenis, cfg) {
  const atas =
    teksAtas(jenis)
      .replace(/\s+/g, ' ')
      .trim();

  if (atas === 'PNS') {
    return 'PNS';
  }

  if (atas === 'PPPK PW') {
    return 'PPPK PARUH WAKTU';
  }

  return teks(jenis).toUpperCase();
}

// ------------------------------------------------------------------
// RAKIT HTML UTAMA
// ------------------------------------------------------------------

function rakitDokumenRekapHtml(
  cfg,
  mesin,
  kamusPelapis,
  hasil
) {
  const kelompok =
    kelompokRekapMenurutJenis(hasil);

  const kolomPelapis =
    hasil.pelapisRekap || [];

  const judul =
    'REKAPITULASI HARI DAN JAM KERJA';

  let isi = '';

  kelompok.forEach(function (grup, index) {
    if (index > 0) {
      isi +=
        '<div class="page-break"></div>';
    }

    isi += '<section class="rekap-grup">';
    isi += bagianKepalaRekap(
      cfg,
      index + 1,
      kelompok.length,
      judul
    );

    isi += gambarTabelRekapHtml(
      cfg,
      grup,
      kolomPelapis,
      hasil
    );

    isi +=
  '<div class="last-page">' +
  bagianBawahRekap(cfg) +
  '</div></section>';

  });

  const scriptAutoFit =
    '<script>' +
    '(function(){' +
    'function cegahTandaTanganSendirian(){' +
    '  var maksHalaman = 715;' + // ~189mm pada 96dpi (A4 landscape 210mm - margin 15mm)
    '  document.querySelectorAll(".rekap-grup").forEach(function(grup){' +
    '    if (grup.dataset.splitDone) return;' +
    '    if (grup.getBoundingClientRect().height <= maksHalaman) return;' +
    '    var tabel = grup.querySelector("table.rekap");' +
    '    var lastPage = grup.querySelector(".last-page");' +
    '    if (!tabel || !lastPage) return;' +
    '    var thead = tabel.querySelector("thead");' +
    '    var tbody = tabel.querySelector("tbody");' +
    '    if (!thead || !tbody) return;' +
    '    var barisPegawai = Array.prototype.slice.call(tbody.querySelectorAll("tr:not(.group-row)"));' +
    '    if (barisPegawai.length <= 3) return;' +
    '    grup.dataset.splitDone = "1";' +
    '    var br = document.createElement("div");' +
    '    br.className = "page-break";' +
    '    var pageNum2 = document.createElement("div");' +
    '    pageNum2.className = "page-number";' +
    '    var tabel2 = document.createElement("table");' +
    '    tabel2.className = "rekap";' +
    '    tabel2.appendChild(thead.cloneNode(true));' +
    '    var tbody2 = document.createElement("tbody");' +
    '    tabel2.appendChild(tbody2);' +
    '    grup.insertBefore(br, lastPage);' +
    '    grup.insertBefore(pageNum2, lastPage);' +
    '    grup.insertBefore(tabel2, lastPage);' +
    '    var pindah = 0;' +
    '    while (barisPegawai.length - pindah > 1) {' +
    '      var adaDiHalaman1 = tabel.getBoundingClientRect().bottom - grup.getBoundingClientRect().top;' +
    '      if (pindah >= 3 && adaDiHalaman1 <= maksHalaman) break;' +
    '      pindah++;' +
    '      var row = barisPegawai[barisPegawai.length - pindah];' +
    '      tbody2.insertBefore(row, tbody2.firstChild);' +
    '    }' +
    '  });' +
    '  var semuaNomor = document.querySelectorAll(".page-number");' +
    '  var totalHalaman = semuaNomor.length;' +
    '  semuaNomor.forEach(function(el, idx){' +
    '    el.textContent = "Halaman " + (idx + 1) + " / " + totalHalaman;' +
    '  });' +
    '}' +
    'window.addEventListener("load", cegahTandaTanganSendirian);' +
    'window.addEventListener("beforeprint", cegahTandaTanganSendirian);' +
    '})();' +
    '</script>';

  return (
    '<!doctype html>' +
    '<html lang="id">' +
    '<head>' +
    '<meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' +
    escapeHtml(
      judul +
      ' - ' +
      cfg.lokasiTugas +
      ' - ' +
      cfg.bulan +
      ' ' +
      cfg.tahun
    ) +
    '</title>' +
    '<style>' +
    gayaCetakRekap() +
    '</style>' +
    '</head>' +
    '<body>' + (hasil.anomali.length ? '<p style="color:#b00020">PERINGATAN: '+hasil.anomali.length+' sel kosong/tidak valid tidak dihitung. Periksa Rekap sebelum penandatanganan.</p>' : '') +
    '<div class="sheet">' +
    isi +
    '</div>' +
    scriptAutoFit +
    '</body>' +
    '</html>'
  );
}


// ------------------------------------------------------------------
// KEPALA DOKUMEN
// ------------------------------------------------------------------

function bagianKepalaRekap(
  cfg,
  halaman,
  totalHalaman,
  judul
) {
  return (
    '<div class="header-rekap">' +

      placeholderLogoRekap() +

      '<div class="kop">' +

        '<div class="kop-kementerian">' +
          'KEMENTERIAN PERHUBUNGAN' +
        '</div>' +

        '<div class="kop-direktorat">' +
          'DIREKTORAT JENDERAL PERHUBUNGAN DARAT' +
        '</div>' +

        '<div class="kop-balai">' +
          'BALAI PENGELOLA TRANSPORTASI DARAT KELAS I JAWA TENGAH' +
        '</div>' +

        '<div class="kop-info">' +

          '<div>' +
            'JL. URIP SUMOHARJO KM 17' +
            '<br>' +
            '(KOMPLEK TERMINAL MANGKANG)' +
            '<br>' +
            'SEMARANG, 50155' +
          '</div>' +

          '<div>' +
            'TELP : (024) 3531620' +
            '<br>' +
            'FAX : (024) 3531620' +
          '</div>' +

          '<div>' +
            'Email : bptdkelas1jateng@kemenhub.go.id' +
          '</div>' +

        '</div>' +

      '</div>' +

    '</div>' +

    '<div class="unit-title">' +
      escapeHtml(
        cfg.lokasiTugas
          .toUpperCase()
      ) +
    '</div>' +

    '<div class="period-title">' +
      'BULAN ' +
      escapeHtml(
        cfg.bulan.toUpperCase()
      ) +
      ' ' +
      escapeHtml(
        String(cfg.tahun)
      ) +
    '</div>' +

    '<div class="page-number">' +
      'Halaman ' +
      halaman +
      ' / ' +
      totalHalaman +
    '</div>'
  );
}

function placeholderLogoRekap() {
  return (
    '<img src="' +
    logoRekapBase64() +
    '" class="logo-rekap" alt="Logo Kemenhub">'
  );
}

// ------------------------------------------------------------------
// TABEL
// ------------------------------------------------------------------

function gambarTabelRekapHtml(
  cfg,
  grup,
  kolomPelapis,
  hasil
) {
  const jumlahKolom =
    3 +
    KOLOM_REKAP_ABSENSI.length +
    kolomPelapis.length +
    3;

  let h = '';

  const jenisAtas =
    teksAtas(grup.jenis)
      .replace(/\s+/g, ' ')
      .trim();

  // ------------------------------------------------------------
  // TABLE
  // ------------------------------------------------------------

  h +=
  '<table class="rekap">';

  // ------------------------------------------------------------
  // HEADER
  // ------------------------------------------------------------

  h +=
    '<thead>' +
    '<tr>' +

      '<th class="no">NO</th>' +

      '<th class="nama">' +
        'NAMA' +
      '</th>' +

      '<th class="nip">' +
        'NIP' +
      '</th>';

  // ------------------------------------------------------------
  // KOLOM ABSENSI — PLACEHOLDER TETAP
  // ------------------------------------------------------------

KOLOM_REKAP_ABSENSI.forEach(function (kolom) {
  h +=
    '<th class="absensi">' +
      kolom.label +
    '</th>';
});
  // ------------------------------------------------------------
  // KOLOM PELAPIS DARI KODE_PELAPIS
  // ------------------------------------------------------------

  kolomPelapis.forEach(function (p) {
    h +=
      '<th class="pelapis">' +
        escapeHtml(
          p.label || p.kode
        ) +
      '</th>';
  });

  // ------------------------------------------------------------
  // KOLOM AKHIR
  // ------------------------------------------------------------

  h +=
      '<th class="hari-kerja">' +
        'HARI / SHIFT<br>KERJA' +
      '</th>' +

      '<th class="hadir">' +
        'HADIR' +
      '</th>' +

      '<th class="keterangan">' +
        'KETERANGAN' +
      '</th>' +

    '</tr>' +
    '</thead>' +

    '<tbody>';

  // ------------------------------------------------------------
// DATA
// ------------------------------------------------------------

if (
  jenisAtas === 'PNS' &&
  grup.pengawas &&
  grup.pengawas.length
) {

  // ----------------------------------------------------------
  // JUDUL PENGAWAS — DI DALAM TABEL
  // ----------------------------------------------------------

  h +=
    '<tr class="group-row">' +
      '<td colspan="' +
        jumlahKolom +
      '">' +
        escapeHtml(
          (
            cfg.jabatanPenandatangan +
            ' ' +
            cfg.lokasiTugas
          ).toUpperCase()
        ) +
      '</td>' +
    '</tr>';

  // ----------------------------------------------------------
  // PENGAWAS
  // ----------------------------------------------------------

  grup.pengawas.forEach(function (b, i) {
    h +=
      gambarBarisRekapHtml(
        b,
        i + 1,
        kolomPelapis,
        hasil,
        cfg
      );
  });

  // ----------------------------------------------------------
  // JUDUL PNS
  // ----------------------------------------------------------

  h +=
    '<tr class="group-row pns-row">' +
      '<td colspan="' +
        jumlahKolom +
      '">' +
        'PNS' +
      '</td>' +
    '</tr>';

  // ----------------------------------------------------------
  // PNS LAINNYA
  // ----------------------------------------------------------

  const pnsLain = grup.baris.filter(function(b){return grup.pengawas.indexOf(b)<0;});

  pnsLain.forEach(function (b, i) {
    h +=
      gambarBarisRekapHtml(
        b,
        grup.pengawas.length + i + 1,
        kolomPelapis,
        hasil,
        cfg
      );
  });

} else {

  // ----------------------------------------------------------
  // PPPK / PPPK PARUH WAKTU
  // ----------------------------------------------------------

  h +=
    '<tr class="group-row">' +
      '<td colspan="' +
        jumlahKolom +
      '">' +
        escapeHtml(
          judulKelompokRekap(
            grup.jenis,
            cfg
          )
        ) +
      '</td>' +
    '</tr>';

  grup.baris.forEach(function (b, i) {
    h +=
      gambarBarisRekapHtml(
        b,
        i + 1,
        kolomPelapis,
        hasil,
        cfg
      );
  });

}

  h +=
    '</tbody>' +
    '</table>';

  return h;
}

const KOLOM_REKAP_ABSENSI = [
  {
    key: 'lambat_datang',
    label: 'REKAP<br>LAMBAT<br>DATANG<br>(mnt)',
    placeholder: true
  },
  {
    key: 'cepat_pulang',
    label: 'REKAP<br>CEPAT<br>PULANG<br>(mnt)',
    placeholder: true
  },
  {
    key: 'lupa_absen_datang',
    label: 'LUPA<br>ABSEN<br>DATANG',
    placeholder: true
  },
  {
    key: 'lupa_absen_pulang',
    label: 'LUPA<br>ABSEN<br>PULANG',
    placeholder: true
  },
  {
    key: 'tidak_hadir',
    label: 'TIDAK<br>HADIR<br>TANPA<br>ALASAN',
    placeholder: true
  },
  {
    key: 'sakit_cuti_tahunan',
    label: 'SAKIT<br>DENGAN<br>CUTI<br>TAHUNAN',
    kodePelapis: 'SKC'
  },
  {
    key: 'sakit_surat_sakit',
    label: 'SAKIT<br>DENGAN<br>SURAT<br>SAKIT',
    kodePelapis: 'SK'
  }
];

/** Kode pelapis yang sudah punya kolom tetap sendiri di atas, supaya tidak
 *  dobel muncul lagi sebagai kolom generik `kolomPelapis`. */
function kodePelapisTerpakaiDiAbsensi() {
  return KOLOM_REKAP_ABSENSI
    .filter(function (k) { return k.kodePelapis; })
    .map(function (k) { return k.kodePelapis; });
}


// ------------------------------------------------------------------
// BARIS
// ------------------------------------------------------------------

function gambarBarisRekapHtml(
  b,
  nomor,
  kolomPelapis,
  hasil,
  cfg
) {
  const pegawai = b.pegawai;

  const hariShiftKerja =
    hitungHariShiftKerjaRekap(
      b,
      hasil
    );

  const hadir =
    b.masuk;

  const keterangan =
  keteranganRekapPegawai(
    b,
    hasil._kamusPelapis,
    cfg
  );

  let h =
    '<tr' +
    (pegawai.ketua
      ? ' class="ketua"'
      : '') +
    '>' +

      '<td class="no">' +
        nomor +
      '</td>' +

      '<td class="nama">' +
        escapeHtml(
          pegawai.nama
        ) +
      '</td>' +

      '<td class="nip">' +
        escapeHtml(
          pegawai.nipLengkap
        ) +
      '</td>';

  KOLOM_REKAP_ABSENSI.forEach(function (kolom) {
    if (kolom.kodePelapis) {
      const jumlah = b.perPelapis[kolom.kodePelapis] || 0;
      h += '<td class="angka pelapis-cell">' + jumlah + '</td>';
    } else if (b.absensi) {
      const isiAbsen = b.absensi.adaDataMesin ? (b.absensi[kolom.key] || 0) : 0;
      h += '<td class="angka pelapis-cell">' + isiAbsen + '</td>';
    } else {
      h += '<td class="angka placeholder-cell"></td>';
    }
  });

  kolomPelapis.forEach(function (p) {
    const jumlah =
      b.perPelapis[p.kode] || 0;

    h +=
      '<td class="angka pelapis-cell">' +
        jumlah +
      '</td>';
  });

  h +=
      '<td class="angka">' +
        hariShiftKerja +
      '</td>' +

      '<td class="angka">' +
        hadir +
      '</td>' +

      '<td class="keterangan">' +
  keterangan +
'</td>' +

    '</tr>';

  return h;
}


// ------------------------------------------------------------------
// HARI / SHIFT KERJA
// ------------------------------------------------------------------

function hitungHariShiftKerjaRekap(
  b,
  hasil
) {
  let total = 0;

  const kamusShift =
    hasil && hasil._kamusShift
      ? hasil._kamusShift
      : null;

  /*
   * `hasil` lama belum membawa kamusShift.
   *
   * Karena fungsi ini dipanggil dari cetakRekapHtml(),
   * kita gunakan fallback berdasarkan perKode:
   * kode yang muncul sebagai perKode dan jumlahnya.
   *
   * Untuk membedakan MASUK secara akurat, cetakRekapHtml()
   * menyisipkan `_kamusShift` sebelum render.
   */
  if (kamusShift) {
    Object.keys(b.perKode).forEach(function (kode) {
      const item =
        kamusShift.perKode[kode];

      if (
        item &&
        item.golongan === GOLONGAN.MASUK
      ) {
        total += b.perKode[kode];
      }
    });

    return total;
  }

  /*
   * Fallback konservatif.
   *
   * Pada versi sekarang, hitungRekap memang sudah menghitung
   * `masuk`, tetapi angka ini adalah HADIR setelah pelapis.
   *
   * Jangan mengarang angka hari kerja jika kamus shift tidak
   * tersedia.
   */
  return b.masuk;
}


// ------------------------------------------------------------------
// KETERANGAN
// ------------------------------------------------------------------
function formatTanggalKeterangan(tanggal, cfg) {
  const bulan = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember'
  ];

  return (
    tanggal +
    ' ' +
    cfg.bulan +
    ' ' +
    cfg.tahun
  );
}

function keteranganRekapPegawai(
  b,
  kamusPelapis,
  cfg
) {
  const daftar = [];
  const tanggalPelapis =
    b.tanggalPelapis || {};

  // ------------------------------------------------------------
  // CUTI / SAKIT
  // ------------------------------------------------------------

  // Cuti
  const tanggalCT = tanggalPelapis.CT;
  if (tanggalCT && tanggalCT.length) {
    const pCT = kamusPelapis.perKode.CT;
    const labelCT = pCT ? pCT.label : 'Cuti';
    daftar.push(
      escapeHtml(labelCT) + ': ' +
      escapeHtml(tanggalCT.map(String).join(', ')) + ' ' +
      escapeHtml(cfg.bulan) + ' ' +
      escapeHtml(String(cfg.tahun))
    );
  }

  // Sakit (SK dan SKC digabung dengan label "Sakit")
  const tanggalSakit = []
    .concat(tanggalPelapis.SK || [])
    .concat(tanggalPelapis.SKC || [])
    .map(Number)
    .filter(function (n) { return !isNaN(n); })
    .sort(function (a, b) { return a - b; });
  if (tanggalSakit.length) {
    daftar.push(
      'Sakit: ' +
      escapeHtml(tanggalSakit.join(', ')) + ' ' +
      escapeHtml(cfg.bulan) + ' ' +
      escapeHtml(String(cfg.tahun))
    );
  }

  // ------------------------------------------------------------
  // DINAS LUAR
  // ------------------------------------------------------------

  const tanggalDL =
    tanggalPelapis.DL || [];

  const keteranganDL =
    b.keteranganDL || [];

  if (tanggalDL.length) {

    const kelompokDL = {};
    const tanpaKeterangan = [];

    // Kelompokkan Note berdasarkan isi kegiatan.
    keteranganDL.forEach(function (item) {
      const kegiatan = teks(item.isi);

      if (!kegiatan) {
        tanpaKeterangan.push(item.tanggal);
        return;
      }

      if (!kelompokDL[kegiatan]) {
        kelompokDL[kegiatan] = [];
      }

      kelompokDL[kegiatan].push(item.tanggal);
    });

    // Cari tanggal DL yang belum mempunyai Note.
    tanggalDL.forEach(function (tgl) {
      const sudahAda =
        keteranganDL.some(function (item) {
          return Number(item.tanggal) === Number(tgl);
        });

      if (!sudahAda) {
        tanpaKeterangan.push(tgl);
      }
    });

    const rincianDL = [];

    // DL dengan kegiatan.
    Object.keys(kelompokDL).forEach(function (kegiatan) {
      const tanggal =
        kelompokDL[kegiatan];

      rincianDL.push(
        tanggal.join(', ') +
        ' ' +
        cfg.bulan +
        ' ' +
        String(cfg.tahun) +
        ' — ' +
        kegiatan
      );
    });

    // DL tanpa kegiatan.
    if (tanpaKeterangan.length) {
      rincianDL.push(
        tanpaKeterangan.join(', ') +
        ' ' +
        cfg.bulan +
        ' ' +
        String(cfg.tahun)
      );
    }

    daftar.push(
      '<strong>Dinas Luar:</strong><br>' +
      rincianDL
        .map(function (teks) {
          return escapeHtml(teks);
        })
        .join('<br>')
    );
  }

  return daftar.join('<br>');
}


// ------------------------------------------------------------------
// FOOTER / TANDA TANGAN
// ------------------------------------------------------------------

function bagianBawahRekap(cfg) {
  const tanggal =
    cfg.tanggalRekap
      ? tanggalIndo(cfg.tanggalRekap)
      : '—';

  return (
    '<div class="bottom-rekap">' +

      '<div class="signature-rekap">' +

        '<div>' +
          'Demak, ' +
          escapeHtml(tanggal) +
        '</div>' +

        '<div>' +
          escapeHtml(
            cfg.jabatanPenandatangan
          ) +
        '</div>' +

        '<div>' +
          escapeHtml(
            cfg.lokasiTugas
          ) +
        '</div>' +

        '<div class="signature-space"></div>' +

        '<div class="signature-name">' +
          escapeHtml(
            cfg.namaWasatpel
          ) +
        '</div>' +

        '<div>' +
          (
            cfg.nipWasatpel
              ? 'NIP. ' +
                escapeHtml(
                  cfg.nipWasatpel
                )
              : ''
          ) +
        '</div>' +

      '</div>' +

    '</div>'
  );
}


// ------------------------------------------------------------------
// CSS CETAK
// ------------------------------------------------------------------

function gayaCetakRekap() {
  return HtmlService.createHtmlOutputFromFile('Rekap_Print_Styles').getContent();
}

function tampilkanDialogCetakRekap(html, cfg, hasil) {
  const kelompok = kelompokRekapMenurutJenis(hasil);
  const jumlahPegawai = hasil.baris.length;
  const ringkas = kelompok.map(function (g) {
    return escapeHtml(g.jenis) + ' (' + g.baris.length + ')';
  }).join(' &rarr; ');
  const namaBerkas = 'Rekapitulasi Kehadiran ' + cfg.bulan + ' ' + cfg.tahun + '.html';

  const peringatanHtml = cfg.tanggalRekap ? '' :
    '<b>Tanggal rekap belum diisi</b><br>' +
    'Dokumen ini memakai tanggal default. Isi <code>tanggal_rekap</code> di sheet Config jika diperlukan.';

  const langkahHtml =
    '<li>Klik <b>Simpan sebagai HTML</b> — berkas <code>' + escapeHtml(namaBerkas) + '</code> akan tersimpan</li>' +
    '<li>Buka berkasnya di Chrome, lalu tekan Ctrl+P atau Cmd+P</li>' +
    '<li>Pilih <b>Portrait</b>, kertas <b>A4</b>, dan aktifkan <b>Background graphics</b></li>';

  tampilkanDialogCetakUmum_({
    judulDialog: 'Dokumen Cetak Rekap A4',
    periodeLabel: cfg.bulan + ' ' + cfg.tahun,
    jumlahPegawai: jumlahPegawai,
    ringkasHtml: ringkas,
    peringatanHtml: peringatanHtml,
    langkahHtml: langkahHtml,
    catatanCetak: '',
    namaBerkas: namaBerkas,
    html: html,
    tinggi: 620
  });
}
