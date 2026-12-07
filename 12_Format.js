/**
 * 12_Format.js — Pembuat Jadwal v4.0
 *
 * Dropdown dan pewarnaan bersyarat untuk area jadwal (dioptimalkan dengan batch rentang).
 */

/** Semua nilai sah untuk sebuah sel jadwal: label shift + kode pelapis. */
function nilaiSahSel(kamusShift, kamusPelapis) {
  const label = kamusShift.daftar.map(function (i) { return i.labelSel; });
  const pelapis = kamusPelapis.daftar.map(function (p) { return p.kode; });

  const unik = {};
  return label.concat(pelapis).filter(function (v) {
    if (!v || unik[v]) return false;
    unik[v] = true;
    return true;
  });
}

/**
 * Pasang dropdown di seluruh area tanggal dengan menggabungkan baris berurutan
 * yang memiliki blok & konteks sama (mengurangi ~50 RPC menjadi ~10 RPC).
 */
function pasangValidasiJadwal(sheet, struktur, kamusShift, kamusPelapis, blokInfo, blok) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) return;
  const index = sheet.getRange(1, KOLOM.IDX_ID, lastRow, 3).getValues();
  const rules = {};

  [BERLAKU.ADMIN, BERLAKU.LAPANGAN].forEach(function (context) {
    const values = kodeShiftUntuk(kamusShift, context)
      .map(function (s) { return s.labelSel; })
      .concat(kamusPelapis.daftar.map(function (p) { return p.kode; }))
      .concat([LABEL_NONAKTIF]);
    rules[context] = SpreadsheetApp.newDataValidation()
      .requireValueInList(values, false)
      .setAllowInvalid(false)
      .build();
  });

  let span = null;
  function flushSpan() {
    if (!span) return;
    sheet.getRange(span.startRow, KOLOM.TGL_AWAL, span.count, span.width)
      .setDataValidation(span.rule);
    span = null;
  }

  for (let i = 0; i < index.length; i++) {
    const row = index[i];
    const b = blok[Number(row[1]) - 1];
    const ctx = row[2];
    if (!row[0] || !b || !rules[ctx]) {
      flushSpan();
      continue;
    }
    const width = b.sampai - b.dari + 1;
    const rowNum = i + 1;
    if (span && span.ctx === ctx && span.width === width && span.startRow + span.count === rowNum) {
      span.count++;
    } else {
      flushSpan();
      span = { startRow: rowNum, count: 1, width: width, ctx: ctx, rule: rules[ctx] };
    }
  }
  flushSpan();
}

/**
 * Aturan pewarnaan bersyarat untuk area tanggal yang terpakai saja
 * (tanpa duplikasi aturan dan tidak melebar ke 1000 baris kosong).
 */
function pasangPewarnaanOtomatis(sheet, kamusShift, kamusPelapis) {
  const tinggiData = Math.max(10, sheet.getLastRow() - 3);
  const area = [sheet.getRange(4, KOLOM.TGL_AWAL, tinggiData, 20)];
  const aturan = [];
  const sudahAda = {};

  kamusPelapis.daftar.forEach(function (p) {
    if (!p.kode || sudahAda[p.kode]) return;
    sudahAda[p.kode] = true;
    aturan.push(
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(p.kode)
        .setBackground(p.warnaBg)
        .setFontColor(p.warnaFont)
        .setBold(true)
        .setRanges(area)
        .build()
    );
  });

  kamusShift.daftar.forEach(function (item) {
    if (!item.labelSel || sudahAda[item.labelSel]) return;
    sudahAda[item.labelSel] = true;
    aturan.push(
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(item.labelSel)
        .setBackground(item.warnaBg)
        .setFontColor(item.warnaFont)
        .setBold(true)
        .setRanges(area)
        .build()
    );
  });

  aturan.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(LABEL_NONAKTIF)
      .setBackground('#f3f4f6')
      .setFontColor('#6b7280')
      .setBold(false)
      .setRanges(area)
      .build()
  );

  sheet.setConditionalFormatRules(aturan);
}

function segarkanValidasiJadwal() {
  try {
    const p = muatJadwalTersimpan_();
    pasangValidasiJadwal(p.sheet, p.struktur, p.mesin.kamusShift, p.kamusPelapis, null, bagiBlok(p.cfg.jumlahHari, 16));
    pasangPewarnaanOtomatis(p.sheet, p.mesin.kamusShift, p.kamusPelapis);
    pesan('Selesai', 'Dropdown dan warna dipulihkan dari snapshot bulan ini.');
  } catch (e) {
    pesan('Error', e.message);
  }
}
