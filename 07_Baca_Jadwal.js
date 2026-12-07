/** Pembacaan lembar kerja dan utilitas HTML bersama. */
function bacaGridJadwal(sheet, jumlahHari, opsi) {
  opsi = opsi || {};

  const bacaNote = opsi.bacaNote === true;

  const barisTerakhir = sheet.getLastRow();
  if (barisTerakhir < 2) return {};

  const blok = bagiBlok(jumlahHari, 16);

  const index = sheet
    .getRange(1, KOLOM.IDX_ID, barisTerakhir, 2)
    .getValues();

  const isi = sheet
    .getRange(
      1,
      1,
      barisTerakhir,
      KOLOM.TGL_AWAL + 16
    )
    .getValues();

  // Note hanya dibaca kalau diminta.
  // Pemanggil lama tetap mendapatkan string seperti sebelumnya.
  const notes = bacaNote
    ? sheet
        .getRange(
          1,
          KOLOM.TGL_AWAL,
          barisTerakhir,
          16
        )
        .getNotes()
    : null;

  const peta = {};
  const seen = {};

  for (let i = 0; i < index.length; i++) {
    const id = teks(index[i][0]);
    const nomorBlok = angka(index[i][1]);

    if (!id || !nomorBlok || !blok[nomorBlok - 1]) {
      continue;
    }

    const key=id+'|'+nomorBlok;
    if(seen[key]) throw new Error('ID/blok ganda pada lembar kerja: '+key);
    seen[key]=true;
    const b = blok[nomorBlok - 1];

    if (!peta[id]) {
      peta[id] = {};
    }

    for (let d = b.dari; d <= b.sampai; d++) {
      const offset = d - b.dari;
      const kolom =
        KOLOM.TGL_AWAL + offset - 1;

      const nilai = teks(isi[i][kolom]);

      if (bacaNote) {
        peta[id][d + 1] = {
          nilai: nilai,
          note: teks(notes[i][offset])
        };
      } else {
        // Perilaku lama — jangan rusak Ekspor/Cetak.
        peta[id][d + 1] = nilai;
      }
    }
  }

  return peta;
}

function resolusiSel(tertulis, kodeDasarMesin, perLabel, kamusPelapis, kamusShift) {
  const atas = teksAtas(tertulis);

  if (tertulis === '' || tertulis === undefined || tertulis === null) {
    return { kode: null, pelapis: null, status: 'kosong' };
  }

  if (atas === LABEL_NONAKTIF || atas === KODE_NONAKTIF) {
    return {
      kode: KODE_NONAKTIF,
      pelapis: null,
      status: kodeDasarMesin === KODE_NONAKTIF ? 'sesuai' : 'diubah_manual'
    };
  }

  // Sel berisi kode pelapis. Shift dasarnya tidak hilang — dihitung ulang
  // dari jangkar, persis alasan pelapis boleh disimpan sebagai satu kata.
  if (kamusPelapis.perKode[atas]) {
    return { kode: kodeDasarMesin, pelapis: atas, status: 'sesuai' };
  }

  if (perLabel[atas]) {
    const kodeTertulis = perLabel[atas];
    return {
      kode:    kodeTertulis,
      pelapis: null,
      status:  kodeTertulis === kodeDasarMesin ? 'sesuai' : 'diubah_manual'
    };
  }

  // Dukungan mutasi lintas konteks (mis. pegawai Admin pindah ke Regu di tengah bulan)
  if (kamusShift && kamusShift.daftar) {
    for (let i = 0; i < kamusShift.daftar.length; i++) {
      const s = kamusShift.daftar[i];
      if (teksAtas(s.kode) === atas || teksAtas(s.labelSel) === atas) {
        return {
          kode: s.kode,
          pelapis: null,
          status: s.kode === kodeDasarMesin ? 'sesuai' : 'diubah_manual'
        };
      }
    }
  }

  return { kode: null, pelapis: null, status: 'tidak_dikenal' };
}

function petaLabelKonteks(kamusShift,konteks) {
 const out=Object.create(null);
 kodeShiftUntuk(kamusShift,konteks).forEach(function(s){
   [s.kode,s.labelSel].forEach(function(label){const k=teksAtas(label); if(out[k] && out[k]!==s.kode) throw new Error('Label shift ambigu: '+label); out[k]=s.kode;});
 });
 return out;
}

function escapeHtml(s) {
 return String(s === null || s === undefined ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}