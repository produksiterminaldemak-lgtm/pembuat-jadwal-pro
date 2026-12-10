/**
 * 11_Render_Umum.gs — Pembuat Jadwal v4.0
 *
 * Bagian render yang dipakai bersama jadwal lapangan dan admin.
 *
 * FILE INI TIDAK BOLEH MENGHITUNG SHIFT.
 * Semua nilai sel sudah jadi sejak dari 08_Builder.gs.
 */

/** Geometri kolom. Disetel untuk A4 landscape, fit-to-width. */
const KOLOM = {
  NO:       1,
  NAMA:     2,
  NIP:      3,
  TGL_AWAL: 4,
  TTD:      14,
  IDX_ID:      23,   // tersembunyi — dibaca rekap, ekspor, dan cetak
  IDX_BLOK:    24,   // tersembunyi
  IDX_KONTEKS: 25,   // tersembunyi — LAPANGAN / ADMIN per baris
  META:     30    // tersembunyi — snapshot roster (Opsi A)
};

const LEBAR = {
  NO:      30,
  NAMA:    205,
  NIP:     152,   // "NIPPPK. " + 18 digit pada 8pt
  TANGGAL: 48,
  RINCIAN: 54
};

/** Ukuran font. Kolom identitas lebih kecil karena isinya paling panjang. */
const UKURAN = {
  JUDUL:     14,
  HEADER:    9,
  SEL:       9,
  IDENTITAS: 8,
  KECIL:     8
};

const FONT = 'Montserrat';

// ------------------------------------------------------------------
// JUDUL
// ------------------------------------------------------------------

function tulisJudul(sheet, isi, jumlahKolom) {
  sheet.getRange(1, 1, 2, jumlahKolom).merge();
  sheet.getRange(1, 1)
    .setValue(isi)
    .setFontFamily(FONT)
    .setFontSize(UKURAN.JUDUL)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
}

// ------------------------------------------------------------------
// BLOK TABEL
// ------------------------------------------------------------------

/**
 * Gambar satu blok tabel (mis. tanggal 1-16).
 *
 * Semua nilai, warna, dan font disusun dulu sebagai array lalu ditulis
 * sekali jalan. v2.1 memanggil getRange() per sel — untuk 17 pegawai x 31
 * hari itu ribuan panggilan API dan sering kena batas waktu eksekusi.
 *
 * @return {{barisSetelah: number, petaBaris: Object}}
 */
function gambarBlok(sheet, struktur, barisAwal, dari, sampai, opsi) {
  opsi = opsi || {};
  const kamus = opsi.kamusShift;
  const kamusPelapis = opsi.kamusPelapis;
  const rincian = opsi.rincian || [];   // pelapis berkolom, hanya di blok terakhir
  const nomorBlok = opsi.nomorBlok || 1;

  const jumlahTanggal = sampai - dari + 1;
  const kolomTerakhir = KOLOM.TGL_AWAL + jumlahTanggal - 1 + rincian.length;

  // ---------- header ----------
  const barisHeader = barisAwal;
  const headerAtas = ['NO', 'NAMA', 'NIP/NIK'];
  const headerBawah = ['', '', ''];

  for (let i = dari; i <= sampai; i++) {
    headerAtas.push(struktur.hari[i].tgl);
    headerBawah.push(struktur.hari[i].namaHari);
  }
  rincian.forEach(function (p) {
    headerAtas.push(p.kode);
    headerBawah.push('total');
  });

  sheet.getRange(barisHeader, 1, 1, kolomTerakhir).setValues([headerAtas]);
  sheet.getRange(barisHeader + 1, 1, 1, kolomTerakhir).setValues([headerBawah]);

  gayaHeader(sheet, barisHeader, 1, kolomTerakhir);
  gayaHeader(sheet, barisHeader + 1, 1, kolomTerakhir);

  // NO / NAMA / NIP dan kolom rincian tidak punya baris kedua — digabung
  // vertikal supaya tidak menyisakan deretan sel kosong di bawah judulnya.
  [KOLOM.NO, KOLOM.NAMA, KOLOM.NIP].forEach(function (k) {
    sheet.getRange(barisHeader, k, 2, 1).merge().setVerticalAlignment('middle');
  });
  rincian.forEach(function (p, i) {
    const k = KOLOM.TGL_AWAL + jumlahTanggal + i;
    sheet.getRange(barisHeader + 1, k).setFontSize(7);
  });

  sheet.setRowHeights(barisHeader, 2, 22);

  // ---------- data ----------
  const barisData = barisHeader + 2;
  const nilai = [];
  const warnaBg = [];
  const warnaFont = [];
  const tebal = [];
  const petaBaris = {};
  const rentangGrup = [];
  const barisPemisah = [];

  let offset = 0;

  struktur.grup.forEach(function (grup, indexGrup) {
    if (indexGrup > 0) {
      // baris pemisah tipis antar regu
      nilai.push(new Array(kolomTerakhir).fill(''));
      warnaBg.push(new Array(kolomTerakhir).fill(null));
      warnaFont.push(new Array(kolomTerakhir).fill(null));
      tebal.push(new Array(kolomTerakhir).fill(false));
      barisPemisah.push(barisData + offset);
      offset++;
    }

    const grupMulai = barisData + offset;

    grup.baris.forEach(function (item, indexAnggota) {
      const p = item.pegawai;
      const barisNilai = [indexAnggota + 1, p.nama, p.nipLengkap];
      const barisBg    = [null, null, null];
      const barisFont  = [null, null, null];
      const barisTebal = [false, p.ketua, p.ketua];

      for (let i = dari; i <= sampai; i++) {
        const sel = item.sel[i];
        const gaya = gayaSel(sel, kamus, kamusPelapis);
        barisNilai.push(sel.label);
        barisBg.push(gaya.bg);
        barisFont.push(gaya.font);
        barisTebal.push(true);
      }

      rincian.forEach(function () {
        barisNilai.push('');       // diisi rumus setelah semua blok tergambar
        barisBg.push('#ffffff');
        barisFont.push('#000000');
        barisTebal.push(true);
      });

      nilai.push(barisNilai);
      warnaBg.push(barisBg);
      warnaFont.push(barisFont);
      tebal.push(barisTebal);

      petaBaris[p.id || p.nama] = barisData + offset;
      offset++;
    });

    rentangGrup.push({ mulai: grupMulai, jumlah: grup.baris.length });
  });

  const jumlahBaris = nilai.length;
  if (jumlahBaris) {
    const rentang = sheet.getRange(barisData, 1, jumlahBaris, kolomTerakhir);
    rentang.setValues(nilai);
    rentang.setBackgrounds(warnaBg);
    rentang.setFontColors(warnaFont);
    rentang.setFontWeights(tebal.map(function (b) {
      return b.map(function (v) { return v ? 'bold' : 'normal'; });
    }));
    rentang.setFontFamily(FONT).setFontSize(UKURAN.SEL).setVerticalAlignment('middle');

    // Nama dan NIP paling panjang isinya, jadi diberi font lebih kecil
    // ketimbang melebarkan kolom dan mengorbankan lebar cetak.
    sheet.getRange(barisData, KOLOM.NAMA, jumlahBaris, 2).setFontSize(UKURAN.IDENTITAS);

    sheet.getRange(barisData, KOLOM.TGL_AWAL, jumlahBaris, kolomTerakhir - KOLOM.TGL_AWAL + 1)
      .setHorizontalAlignment('center');
    sheet.getRange(barisData, KOLOM.NO, jumlahBaris, 1).setHorizontalAlignment('center');
    sheet.getRange(barisData, KOLOM.NAMA, jumlahBaris, 2).setHorizontalAlignment('left');
    sheet.setRowHeights(barisData, jumlahBaris, 18);
  }

  // Border per grup supaya baris pemisah tetap kosong tanpa garis
  rentangGrup.forEach(function (g) {
    sheet.getRange(g.mulai, 1, g.jumlah, kolomTerakhir)
      .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);
  });
  sheet.getRange(barisHeader, 1, 2, kolomTerakhir)
    .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  barisPemisah.forEach(function (b) { sheet.setRowHeight(b, 5); });

  // ---------- index tersembunyi ----------
  // Rekap membaca ID dari sini, bukan menebak "data mulai baris 6" seperti
  // v2.1 — cara lama itulah yang membuat header blok 2 ikut terhitung
  // sebagai pegawai.
  const indexNilai = [];
  struktur.grup.forEach(function (grup, indexGrup) {
    if (indexGrup > 0) indexNilai.push(['', '', '']);
    grup.baris.forEach(function (item) {
      indexNilai.push([
        item.pegawai.id || item.pegawai.nama,
        nomorBlok,
        grup.konteks || struktur.konteks
      ]);
    });
  });
  if (indexNilai.length) {
    sheet.getRange(barisData, KOLOM.IDX_ID, indexNilai.length, 3).setValues(indexNilai);
  }

  return { barisSetelah: barisData + jumlahBaris, petaBaris: petaBaris, kolomTerakhir: kolomTerakhir };
}

function gayaSel(sel, kamusShift, kamusPelapis) {
  if (sel.pelapis) {
    const p = kamusPelapis.perKode[sel.pelapis];
    // Font memakai warna milik PELAPIS, bukan milik shift dasar.
    //
    // Aturan lama membuat WFH di atas shift Malam tampil putih di atas
    // kuning: rasio kontras 1,3:1 alias praktis tak terbaca. Jejak shift
    // dasar tetap tersimpan dan ditampilkan di dokumen cetak sebagai
    // tulisan kecil, jadi tidak ada informasi yang hilang.
    return {
      bg:   p ? p.warnaBg : '#ffd54f',
      font: p ? p.warnaFont : '#4a3800'
    };
  }
  if (sel.kode === KODE_NONAKTIF) {
    return { bg: '#f3f4f6', font: '#6b7280' };
  }
  const item = kamusShift.perKode[sel.kode];
  return {
    bg:   item ? item.warnaBg : '#ffffff',
    font: item ? item.warnaFont : '#000000'
  };
}

function gayaHeader(sheet, baris, kolomAwal, jumlahKolom) {
  sheet.getRange(baris, kolomAwal, 1, jumlahKolom - kolomAwal + 1)
    .setFontFamily(FONT)
    .setFontWeight('bold')
    .setFontSize(UKURAN.HEADER)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBackground('#f0f4f8')
    .setFontColor('#000000');
}

// ------------------------------------------------------------------
// KOLOM RINCIAN (WFH) — rumus hidup
// ------------------------------------------------------------------

/**
 * Isi kolom rincian dengan COUNTIF yang menjumlah seluruh blok.
 *
 * Sengaja rumus, bukan angka mati: WFH diketik manual setelah generate,
 * jadi angkanya harus ikut berubah saat itu juga tanpa perlu generate ulang.
 * Ini menggantikan tulisan tangan "-> 4 x WFH" di kolom S/T.
 */
function isiKolomRincian(sheet, rincian, blokInfo, kolomRincianMulai) {
  if (!rincian.length || !blokInfo.length) return;

  const blokTerakhir = blokInfo[blokInfo.length - 1];
  const pisah = pemisahRumus(sheet);

  Object.keys(blokTerakhir.petaBaris).forEach(function (idPegawai) {
    rincian.forEach(function (pelapis, iRincian) {
      const potongan = blokInfo.map(function (b) {
        const baris = b.petaBaris[idPegawai];
        if (!baris) return null;
        const a1Awal = sheet.getRange(baris, KOLOM.TGL_AWAL).getA1Notation();
        const a1Akhir = sheet.getRange(baris, b.kolomTanggalTerakhir).getA1Notation();
        return 'COUNTIF(' + a1Awal + ':' + a1Akhir + pisah + '"' + pelapis.kode + '")';
      }).filter(function (x) { return x; });

      if (!potongan.length) return;

      sheet.getRange(blokTerakhir.petaBaris[idPegawai], kolomRincianMulai + iRincian)
        .setFormula('=' + potongan.join('+'))
        .setFontFamily(FONT).setFontSize(UKURAN.SEL).setFontWeight('bold')
        .setHorizontalAlignment('center').setVerticalAlignment('middle');
    });
  });
}

// ------------------------------------------------------------------
// KETERANGAN & FOOTER
// ------------------------------------------------------------------

function tulisKeteranganShift(sheet, baris, kamusShift, kamusPelapis, kodeDipakai, lebarTabel) {
  // Hanya kode yang benar-benar muncul di jadwal bulan ini. Sheet gabungan
  // memuat kode lapangan dan admin sekaligus, dan menampilkan semuanya
  // membuat keterangan penuh kotak yang tidak ada di tabelnya.
  const daftar = kamusShift.daftar.filter(function (i) { return kodeDipakai[i.kode]; });

  sheet.getRange(baris, KOLOM.TGL_AWAL)
    .setValue('Keterangan:')
    .setFontFamily(FONT).setFontWeight('bold').setFontSize(UKURAN.KECIL);

  // Tiap entri memakai 4 kolom: 2 untuk kotak berwarna, 2 untuk penjelasan.
  // Dengan kolom tanggal selebar 48px, 4 entri per baris pas selebar tabel
  // dan tidak ada teks yang terpotong seperti "ur Nasic".
  const kolomPerEntri = 4;
  const perBaris = Math.max(1, Math.floor((lebarTabel - KOLOM.TGL_AWAL + 1) / kolomPerEntri));

  // Kotak berwarna memakai teks yang sama persis dengan isi sel jadwal
  // (LN, CB), sedangkan nama panjangnya pindah ke kolom penjelasan.
  // Menaruh "Libur Nasional" di kotak selebar 2 kolom membuatnya menabrak
  // entri di sebelahnya.
  const semua = daftar.map(function (item) {
    const arti = item.jamMulai
      ? item.jamMulai + ' - ' + item.jamSelesai
      : (item.label !== item.labelSel ? item.label : 'Tidak masuk');
    return { teksKode: item.labelSel, teksArti: arti, bg: item.warnaBg, font: item.warnaFont };
  }).concat(kamusPelapis.daftar.map(function (p) {
    return { teksKode: p.kode, teksArti: p.label, bg: p.warnaBg, font: p.warnaFont };
  }));

  let barisKini = baris + 1;

  semua.forEach(function (entri, i) {
    if (i > 0 && i % perBaris === 0) barisKini += 1;
    const kolom = KOLOM.TGL_AWAL + (i % perBaris) * kolomPerEntri;

    sheet.getRange(barisKini, kolom, 1, 2).merge();
    sheet.getRange(barisKini, kolom)
      .setValue(entri.teksKode)
      .setBackground(entri.bg).setFontColor(entri.font)
      .setFontWeight('bold').setFontFamily(FONT).setFontSize(UKURAN.KECIL)
      .setHorizontalAlignment('center').setVerticalAlignment('middle')
      .setBorder(true, true, true, true, false, false, '#666666', SpreadsheetApp.BorderStyle.SOLID);

    sheet.getRange(barisKini, kolom + 2, 1, 2).merge();
    sheet.getRange(barisKini, kolom + 2)
      .setValue(entri.teksArti)
      .setFontFamily(FONT).setFontSize(UKURAN.KECIL)
      .setHorizontalAlignment('left').setVerticalAlignment('middle')
      .setWrap(false);
  });

  sheet.setRowHeights(baris, barisKini - baris + 1, 18);
  return barisKini + 2;
}

/**
 * Banner di baris 3 sheet kerja.
 *
 * Blok tanda tangan sengaja TIDAK ditulis di sini. Sheet ini lembar kerja
 * untuk mengisi WFH dan tukar dinas; dokumen resminya dibuat lewat menu
 * Dokumen Cetak A4 (HTML). Menaruh tanda tangan di dua tempat membuat orang
 * mencetak lembar kerja dan mengira itu dokumen resmi.
 */
function tulisBannerLembarKerja(sheet, lebarKolom) {
  sheet.getRange(3, 1, 1, lebarKolom).merge();
  sheet.getRange(3, 1)
    .setValue('LEMBAR KERJA \u2014 isi WFH atau tukar dinas langsung di sel. ' +
              'Dokumen untuk dicetak dan ditandatangani dibuat lewat menu ' +
              'Jadwal v4 \u2192 2. Cetak Jadwal A4 (PDF).')
    .setFontFamily(FONT).setFontSize(8).setFontStyle('italic')
    .setBackground('#fff8e1').setFontColor('#6b5200')
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  sheet.setRowHeight(3, 18);
}

// ------------------------------------------------------------------
// METADATA — snapshot roster (Opsi A)
// ------------------------------------------------------------------

/**
 * Simpan roster dan parameter generate ke dalam sheet output itu sendiri.
 *
 * Komposisi regu berubah antar bulan (Andy pindah Admin -> Regu A antara
 * Juli dan Agustus 2026), sedangkan Regu_Mapping hanya menyimpan kondisi
 * terkini. Dengan snapshot ini, sheet lama tetap bisa dibaca dan direkap
 * dengan benar walaupun master sudah berubah.
 */
function tulisMeta(sheet,struktur,mesin) {
 const meta={schema:2,versi:VERSI_APLIKASI,periode:struktur.periode,struktur:struktur,mesin:mesin,kamusPelapis:bacaKodePelapis()};
 const raw=JSON.stringify(meta),chunks=[];
 for(let i=0;i<raw.length;i+=40000)chunks.push([raw.slice(i,i+40000)]);
 if(sheet.getMaxColumns()<KOLOM.META)sheet.insertColumnsAfter(sheet.getMaxColumns(),KOLOM.META-sheet.getMaxColumns());
 if(sheet.getMaxRows()<chunks.length+1)sheet.insertRowsAfter(sheet.getMaxRows(),chunks.length+1-sheet.getMaxRows());
 sheet.getRange(1,KOLOM.META).setValue('SNAPSHOT2:'+chunks.length);
 sheet.getRange(2,KOLOM.META,chunks.length,1).setValues(chunks);
 return meta;
}

/** Baca kembali metadata dari sheet output. Dipakai rekap di slice berikutnya. */
function bacaMeta(sheet) {
 const first=teks(sheet.getRange(1,KOLOM.META).getValue());
 if(!first)return null;
 let raw=first;
 if(first.indexOf('SNAPSHOT2:')===0){
 const n=Number(first.split(':')[1]);if(!Number.isInteger(n)||n<1||n>1000)throw new Error('Snapshot rusak.');
 raw=sheet.getRange(2,KOLOM.META,n,1).getValues().map(function(r){return r[0];}).join('');
 }
 try{return JSON.parse(raw);}catch(e){throw new Error('Metadata jadwal tidak dapat dibaca. Pulihkan dari cadangan.');}
}

// ------------------------------------------------------------------
// GEOMETRI & KEBERSIHAN
// ------------------------------------------------------------------

function aturLebarKolom(sheet, jumlahTanggalMaks, jumlahRincian) {
  sheet.setColumnWidth(KOLOM.NO, LEBAR.NO);
  sheet.setColumnWidth(KOLOM.NAMA, LEBAR.NAMA);
  sheet.setColumnWidth(KOLOM.NIP, LEBAR.NIP);

  if (jumlahTanggalMaks > 0) {
    sheet.setColumnWidths(KOLOM.TGL_AWAL, jumlahTanggalMaks, LEBAR.TANGGAL);
  }
  if (jumlahRincian > 0) {
    sheet.setColumnWidths(KOLOM.TGL_AWAL + jumlahTanggalMaks, jumlahRincian, LEBAR.RINCIAN);
  }
}

/** Pangkas baris kosong berlebih pada sheet output (default 1000 baris -> lastRow + 5). */
function pangkasGridSheet_(sheet) {
  try {
    const batasBaris = Math.max(sheet.getLastRow() + 5, 25);
    const maksBaris = sheet.getMaxRows();
    if (maksBaris > batasBaris) {
      sheet.deleteRows(batasBaris + 1, maksBaris - batasBaris);
    }
  } catch (e) { /* diabaikan */ }
}

/** Kolom index dan metadata disembunyikan — kolom tersembunyi tidak ikut tercetak. */
function sembunyikanKolomTeknis(sheet) {
  sheet.hideColumns(KOLOM.IDX_ID, 3);
  sheet.hideColumns(KOLOM.META, 1);
}

/**
 * Rapikan sheet output di akhir, dijalankan lewat try/finally oleh pemanggil.
 */
function rapikanSheetOutput(sheet) {
  pangkasGridSheet_(sheet);
  try { sembunyikanKolomTeknis(sheet); } catch (e) { /* diabaikan */ }
  try { sheet.setHiddenGridlines(true); } catch (e) { /* diabaikan */ }
}

function siapkanSheetOutput(namaSheet, opsi) {
  opsi = opsi || {};
  const ss = ambilSpreadsheet();
  const lama = ss.getSheetByName(namaSheet);

  if (lama) {
    if (!opsi.tanpaAlert) {
      const ui = SpreadsheetApp.getUi();
      const jawab = ui.alert(
        'Sheet sudah ada',
        'Sheet "' + namaSheet + '" sudah ada dan akan ditimpa.\n\n' +
        'Salinan lama akan disimpan otomatis dengan awalan _ARSIP.\n\nLanjutkan?',
        ui.ButtonSet.YES_NO
      );
      if (jawab !== ui.Button.YES) return null;
    }
    const suffix=Utilities.formatDate(new Date(),zonaSkrip(),'yyyyMMdd-HHmmss')+'-'+Utilities.getUuid().slice(0,6);
    lama.setName(('_ARSIP-'+namaSheet+'-'+suffix).slice(0,99));
  }

  invalidasiCacheTabel(namaSheet);
  const baru=ss.insertSheet(namaSheet);
  if(baru.getMaxColumns()<KOLOM.META)baru.insertColumnsAfter(baru.getMaxColumns(),KOLOM.META-baru.getMaxColumns());
  return baru;
}