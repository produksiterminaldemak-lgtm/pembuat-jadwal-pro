/** 
 * 20_Formulir_Cuti.gs 
 * Pembuat Jadwal v4.0
 * Modul Cuti - Integrasi Formulir HTML ke PDF & Duplikasi Template Google Docs
 */

function bukaFormulirCuti() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Formulir_Cuti')
      .setWidth(1180)
      .setHeight(800);
    SpreadsheetApp.getUi().showModalDialog(html, 'Dokumen Cuti');
  } catch (e) {
    pesan('Formulir Cuti', e.message);
  }
}

function ambilInfoAwalCutiAsync() {
  const daftarPegawai = daftarPegawaiCuti();
  const target = daftarPegawai.find(function (p) { return p.jabatan === 'Pengawas Satuan Pelayanan'; })
    || daftarPegawai[0]
    || null;
  let profilAwal = null;
  let profilError = '';
  if (target) {
    try {
      profilAwal = ambilProfilCuti(target.id);
    } catch (e) {
      profilError = e && e.message ? e.message : String(e);
    }
  }
  return {
    daftarPegawai: daftarPegawai,
    selectedId: target ? target.id : '',
    profilAwal: profilAwal,
    profilError: profilError
  };
}

// ====================================================================
// CORE GENERATOR (Dipanggil saat tombol Generate diklik di UI)
// ====================================================================
function prosesCutiGenerator(payload) {
  validasiPayloadCuti_(payload);
  const cfg = bacaConfig();
  const profil = ambilProfilCuti(payload.idPegawai || payload.nama, cfg);
  const dataSurat = siapkanDataNotaDinas(payload, profil, cfg);

  // 1. Siapkan Struktur Folder (Tahun dan Bulan berdasarkan Tanggal Pengajuan)
  const tglPengajuan = keTanggal(payload.tanggalPengajuan);
  const tahunStr = String(tglPengajuan.getFullYear());
  const bulanStr = BULAN_INDO[tglPengajuan.getMonth()];

  const parentFolderId = cfg.idFolderArsip;
  if (!parentFolderId) throw new Error("ID Folder Arsip belum disetting di sheet Config.");
  const parentFolder = DriveApp.getFolderById(parentFolderId);

  const folderPegawai = getOrCreateFolder_(parentFolder, profil.nama);
  const folderTahun = getOrCreateFolder_(folderPegawai, tahunStr);
  const folderBulan = getOrCreateFolder_(folderTahun, bulanStr);

  const hasil = {
    folderUrl: folderBulan.getUrl(),
    files: []
  };

  // 2. Buat Halaman 1 (Formulir Utama) sebagai PDF dari HTML Template
  const htmlFormulir = renderFormulirCuti(payload, profil, dataSurat);
  const namaFileBase = buatNamaFileNotaDinasFinal({
    nomorNotaDinas: dataSurat.nomorNotaDinas,
    namaPegawai: dataSurat.namaPegawai,
    tanggalPengajuan: payload.tanggalPengajuan,
    tanggalMulai: payload.tanggalMulai,
    tanggalSelesai: payload.tanggalSelesai,
    jumlahHari: dataSurat.jumlahCuti
  }).replace(".pdf", ""); // Hapus .pdf sementara karena nanti Docs tidak butuh ekstensi itu

  const blobFormulir = HtmlService.createHtmlOutput(htmlFormulir).getAs(MimeType.PDF).setName("[Formulir] " + namaFileBase + ".pdf");
  const filePdf = folderBulan.createFile(blobFormulir);
  hasil.files.push({ nama: "Formulir Cuti (PDF)", url: filePdf.getUrl() });

  // 3. Susun Logika Teks {{PERIODE_CUTI}} (1 hari vs lebih dari 1 hari)
  let periodeTeks = "";
  if (payload.tanggalMulai === payload.tanggalSelesai) {
    periodeTeks = `${dataSurat.jumlahCuti} (${dataSurat.jumlahCutiTerbilang.toLowerCase()}) hari kerja pada tanggal ${dataSurat.tanggalMulai}`;
  } else {
    periodeTeks = `${dataSurat.jumlahCuti} (${dataSurat.jumlahCutiTerbilang.toLowerCase()}) hari kerja, mulai tanggal ${dataSurat.tanggalMulai} sampai dengan ${dataSurat.tanggalSelesai}`;
  }

  // 4. Siapkan Dictionary Placeholder untuk Docs
  const replacements = {
    "{{UNIT_KERJA}}": dataSurat.unitKerja,
    "{{LOKASI_TUGAS}}": dataSurat.lokasiTugas,
    "{{TEMPAT_PENGAJUAN}}": dataSurat.tempatPengajuan,
    "{{NAMA_WASATPEL}}": dataSurat.namaWasatpel,
    "{{ttdWasatpel}}": dataSurat.namaWasatpel,
    "{{NIP_WASATPEL}}": dataSurat.nipWasatpel,
    "{{nipWasatpel}}": dataSurat.nipWasatpel,
    "{{DARI}}": dataSurat.dari,
    "{{NOMOR_NOTA_DINAS}}": dataSurat.nomorNotaDinas,
    "{{TANGGAL_PENGAJUAN}}": dataSurat.tanggalPengajuan,
    "{{nama_pejabat_berwenang}}": dataSurat.tujuanSurat,
    "{{Jenis_Cuti}}": dataSurat.jenisCuti,
    "{{Sdr/i}}": profil.jenisKelamin === 'Wanita' ? 'Sdri.' : 'Sdr.',
    "{{Nama_ProperCase}}": profil.namaProperCase || profil.nama,
    "{{NIP_Pegawai}}": dataSurat.nipLengkap, //Untuk blok tanda tangan (Pakai Prefix)
    "{{NIP_Angka_Saja}}": profil.nip,                // Untuk blok isi surat (Angka Saja)
    "{{Jabatan_Pegawai}}": dataSurat.jabatan,
    "{{Alasan_Cuti}}": dataSurat.alasanCuti,
    "{{Alamat_Pegawai}}": dataSurat.alamat,
    "{{PERIODE_CUTI}}": periodeTeks,
    "{{Regu}}": profil.kategori,
    "{{nama_danru}}": "", // Default kosong
    "{{nip_danru}}": "",  // Default kosong
    "{{nip_danru_angka}}": ""                        // Tambahan untuk isi surat
  };

  // Jika Pegawai Lapangan, ambil data Danru
  if (/^REGU [ABCD]$/i.test(profil.kategori)) {
    const danruData = ambilDataPersetujuanRegu(profil);
    replacements["{{nama_danru}}"] = danruData.namaKetua;
    replacements["{{nip_danru}}"] = danruData.nipLengkapKetua;       // Untuk tanda tangan
    replacements["{{nip_danru_angka}}"] = danruData.nipKetua;        // Untuk isi surat
  }

  // 5. Duplikasi Template Google Docs dan Replace Text
  if (cfg.idTemplateNota) {
    const fileNota = duplicateAndReplaceDoc_(cfg.idTemplateNota, folderBulan, "[Nota Dinas] " + namaFileBase, replacements);
    hasil.files.push({ nama: "Nota Dinas", url: fileNota.getUrl() });
  }

  if (cfg.idTemplatePermohonan) {
    const filePermohonan = duplicateAndReplaceDoc_(cfg.idTemplatePermohonan, folderBulan, "[Permohonan] " + namaFileBase, replacements);
    hasil.files.push({ nama: "Surat Permohonan", url: filePermohonan.getUrl() });
  }

  if (/^REGU [ABCD]$/i.test(profil.kategori) && cfg.idTemplatePersetujuan) {
    const filePersetujuan = duplicateAndReplaceDoc_(cfg.idTemplatePersetujuan, folderBulan, "[Persetujuan Regu] " + namaFileBase, replacements);
    hasil.files.push({ nama: "Lembar Persetujuan Regu", url: filePersetujuan.getUrl() });
  }

  return hasil;
}

// ====================================================================
// HELPER DOCS & DRIVE
// ====================================================================
function getOrCreateFolder_(parentFolder, folderName) {
  const folders = parentFolder.getFoldersByName(folderName);
  if (folders.hasNext()) {
    return folders.next();
  }
  return parentFolder.createFolder(folderName);
}

function duplicateAndReplaceDoc_(templateId, destFolder, newName, replacements) {
  const templateFile = DriveApp.getFileById(templateId);
  const newFile = templateFile.makeCopy(newName, destFolder);
  const doc = DocumentApp.openById(newFile.getId());
  const body = doc.getBody();

  for (let key in replacements) {
    body.replaceText(key, replacements[key]);
  }
  
  doc.saveAndClose();
  return newFile;
}

// ====================================================================
// RENDER HALAMAN 1 (HTML TO PDF)
// ====================================================================
function renderFormulirCuti(payload, profil, dataSurat) {
  const pejabat = profil.pejabat;
  const atasanJabatan = pecahJabatanCuti(pejabat.atasanLangsung);
  const pejabatJabatan = pecahJabatanCuti(pejabat.pejabatBerwenang);
  const tanggalPengajuan = tanggalValid(payload.tanggalPengajuan) || new Date();

  const data = {
    fileName: profil.nama + ' - ' + formatTanggalCuti(tanggalPengajuan),
    tempatTanggal: profil.tempatPengajuan + ', ' + formatTanggalCuti(tanggalPengajuan),
    tujuanSurat: pejabat.tujuanSurat,
    nama: profil.nama,
    nip: profil.nip,
    prefixNip: profil.prefixNip,
    jabatan: profil.jabatan,
    masaKerja: hitungMasaKerja(profil.tmtKerja, tanggalPengajuan),
    unitKerja: profil.unitKerja,
    
    // Checkbox V
    vCutiTahunan: dataSurat.jenisCuti === 'Cuti Tahunan' ? 'V' : '',
    vCutiBesar: dataSurat.jenisCuti === 'Cuti Besar' ? 'V' : '',
    vCutiSakit: dataSurat.jenisCuti === 'Cuti Sakit' ? 'V' : '',
    vCutiMelahirkan: dataSurat.jenisCuti === 'Cuti Melahirkan' ? 'V' : '',
    vCutiAlasanPenting: dataSurat.jenisCuti === 'Cuti Karena Alasan Penting' ? 'V' : '',
    vCutiLuarTanggungan: dataSurat.jenisCuti === 'Cuti di Luar Tanggungan Negara' ? 'V' : '',

    alasanCuti: dataSurat.alasanCuti,
    jumlahCuti: dataSurat.jumlahCuti,
    tanggalMulai: dataSurat.tanggalMulai,
    tanggalSelesai: dataSurat.tanggalSelesai,
    alamat: dataSurat.alamat,
    telepon: dataSurat.telepon,

    atasanJabatan1: atasanJabatan.baris1,
    atasanJabatan2: atasanJabatan.baris2,
    atasanNama: pejabat.namaAtasan,
    atasanNip: pejabat.nipAtasan,

    pejabatJabatan1: pejabatJabatan.baris1,
    pejabatJabatan2: pejabatJabatan.baris2,
    pejabatNama: pejabat.namaPejabatBerwenang,
    pejabatNip: pejabat.nipPejabatBerwenang
  };

  const template = HtmlService.createTemplateFromFile('Formulir_Cuti_Template');
  template.data = data;
  return template.evaluate().getContent();
}

// ====================================================================
// FUNGSI PENGOLAH DATA CUTI & PEGAWAI
// ====================================================================
function daftarPegawaiCuti() {
  return bacaPegawai().map(function(p) { return { id: p.id, nama: p.nama, jabatan: p.jabatan }; }).sort(function(a, b) { return a.nama.localeCompare(b.nama, 'id'); });
}

function ambilProfilCuti(idAtauNama, cfgOpt) {
  const rows = bacaTabel(SHEET.REGU_MAPPING, { wajib: true });
  const active = rows.filter(function(p) { return !Object.prototype.hasOwnProperty.call(p, 'aktif') || benar(p.aktif); });
  const targetKey = teks(idAtauNama);
  const exact = active.filter(function(p) { return (teks(p.id) || teks(p.nip)) === targetKey; });
  const matches = exact.length ? exact : active.filter(function(p) { return teks(p.nama) === targetKey; });
  
  if (matches.length !== 1) throw new Error('Pegawai tidak ditemukan atau ambigu. Pilih pegawai melalui ID/NIP.');
  
  const p = matches[0], tmt = keTanggal(p.tmt_kerja);
  if (!tmt) throw new Error('TMT kerja tidak valid: ' + p.nama);
  
  const cfg = cfgOpt || bacaConfig(), jenis = cariJenis(bacaJenisPegawai(), p.jenis);
  if (!jenis) throw new Error('Jenis pegawai tidak dikenali: ' + p.jenis);
  
  return {
    id: teks(p.id) || teks(p.nip),
    nama: teks(p.nama),
    nip: teks(p.nip),
    prefixNip: jenis.prefixNip,
    jabatan: teks(p.jabatan),
    jenis: teks(p.jenis),
    kategori: teks(p.kategori),
    tmtKerja: keIso(tmt),
    alamat: teks(p.alamat),
    telepon: teks(p.telp),
    unitKerja: cfg.unitKerja,
    tempatPengajuan: cfg.tempatPengajuan,
    pejabat: cariPejabatCuti(p.jabatan, p.jenis),
    namaProperCase: p.nama_propercase,
    jenisKelamin: p.jenis_kelamin
  };
}

function cariPejabatCuti(jabatan, jenis) {
  const jabNorm = teksNormal(jabatan);
  const jenisNorm = teksNormal(jenis);
  const semuaBaris = bacaTabel(SHEET.PEJABAT_CUTI, { wajib: true }).filter(function (p) {
    return teksNormal(p.jabatan_pegawai) === jabNorm;
  });

  // 1. Utamakan baris yang cocok persis dengan jenis_pegawai (PNS / PPPK / PPPK PW)
  let matches = jenisNorm
    ? semuaBaris.filter(function (p) { return teksNormal(p.jenis_pegawai) === jenisNorm; })
    : [];

  // 2. Fallback ke baris umum (jenis_pegawai kosong atau "SEMUA") bila tidak ada yang spesifik
  if (!matches.length) {
    matches = semuaBaris.filter(function (p) {
      const jp = teksNormal(p.jenis_pegawai);
      return !jp || jp === 'SEMUA';
    });
  }

  const labelTarget = jenis ? (jabatan + ' (' + jenis + ')') : jabatan;
  if (matches.length === 0) {
    throw new Error('Mapping Pejabat_Cuti belum diatur untuk jabatan "' + labelTarget + '". Silakan tambahkan di sheet Pejabat_Cuti.');
  }
  if (matches.length > 1) {
    throw new Error('Mapping Pejabat_Cuti ganda untuk jabatan "' + labelTarget + '". Pastikan hanya ada satu baris yang cocok.');
  }

  const p = matches[0];
  const keys = ['atasan_langsung', 'nama_atasan', 'nip_atasan', 'pejabat_berwenang', 'nama_pejabat_berwenang', 'nip_pejabat_berwenang', 'tujuan_surat'];
  keys.forEach(function (k) {
    if (!teks(p[k])) throw new Error('Pejabat_Cuti: kolom "' + k + '" masih kosong untuk ' + labelTarget);
  });
  
  return {
    atasanLangsung: teks(p.atasan_langsung),
    namaAtasan: teks(p.nama_atasan),
    nipAtasan: teks(p.nip_atasan),
    pejabatBerwenang: teks(p.pejabat_berwenang),
    namaPejabatBerwenang: teks(p.nama_pejabat_berwenang),
    nipPejabatBerwenang: teks(p.nip_pejabat_berwenang),
    tujuanSurat: teks(p.tujuan_surat)
  };
}

function siapkanDataNotaDinas(payload, profilOpt, cfgOpt) {
  const cfg = cfgOpt || bacaConfig();
  const profil = profilOpt || ambilProfilCuti(payload.idPegawai || payload.nama, cfg);
  const jumlah = hitungJumlahCuti(payload.tanggalMulai, payload.tanggalSelesai, profil.kategori, profil.id);
  
  if (jumlah < 1) throw new Error('Tidak ada hari kerja pada rentang yang dipilih.');
  
  return {
    nomorNotaDinas: buatNomorNotaDinas(payload.nomorNotaDinas, payload.tanggalPengajuan),
    tujuanSurat: profil.pejabat.tujuanSurat,
    dari: cfg.jabatanPenandatangan,
    tanggalPengajuan: formatTanggalCuti(payload.tanggalPengajuan),
    namaPegawai: profil.nama,
    nipLengkap: rakitNip(profil.nip, { prefixNip: profil.prefixNip }),
    jabatan: profil.jabatan,
    jenisCuti: teks(payload.jenisCuti),
    jumlahCuti: jumlah,
    jumlahCutiTerbilang: angkaTerbilang(jumlah),
    tanggalMulai: formatTanggalCuti(payload.tanggalMulai),
    tanggalSelesai: formatTanggalCuti(payload.tanggalSelesai),
    namaWasatpel: cfg.namaWasatpel,
    nipWasatpel: cfg.nipWasatpel,
    unitKerja: cfg.unitKerja,
    lokasiTugas: cfg.lokasiTugas,
    tempatPengajuan: profil.tempatPengajuan,
    alasanCuti: teks(payload.alasanCuti),
    alamat: teks(payload.alamat),
    telepon: teks(payload.telepon)
  };
}

function ambilDataPersetujuanRegu(idAtauProfil) {
  const profile = (idAtauProfil && typeof idAtauProfil === 'object' && idAtauProfil.kategori)
    ? idAtauProfil
    : ambilProfilCuti(idAtauProfil);
  const members = bacaPegawai().filter(function(p) { return teksAtas(p.kategori) === teksAtas(profile.kategori); });
  const leaders = members.filter(function(p) { return p.ketua; });
  
  if (leaders.length !== 1) throw new Error('Regu harus memiliki tepat satu ketua aktif: ' + profile.kategori);
  
  return {
    namaRegu: profile.kategori,
    namaKetua: leaders[0].namaProperCase || leaders[0].nama, 
    nipKetua: teks(leaders[0].nip), // <-- INI DATA MENTAH BARU
    nipLengkapKetua: leaders[0].nipLengkap,
    namaPegawai: profile.nama,
    nipLengkapPegawai: rakitNip(profile.nip, { prefixNip: profile.prefixNip })
  };
}

// ====================================================================
// UTILITY & VALIDASI
// ====================================================================
function validasiPayloadCuti_(p) {
  if (!p) throw new Error('Data pengajuan kosong.');
  ['nama', 'nomorNotaDinas', 'tanggalPengajuan', 'tanggalMulai', 'tanggalSelesai', 'jenisCuti', 'alasanCuti'].forEach(function(k) { if (!teks(p[k])) throw new Error(k + ' wajib diisi.'); });
  const a = keTanggal(p.tanggalMulai), b = keTanggal(p.tanggalSelesai), submitted = keTanggal(p.tanggalPengajuan);
  if (!a || !b || !submitted || b < a) throw new Error('Tanggal pengajuan/rentang cuti tidak valid.');
  if (selisihHari(a, b) > 366) throw new Error('Rentang dokumen maksimal 367 tanggal; pecah pengajuan yang lebih panjang.');
  
  const daftarJenis = ['Cuti Tahunan', 'Cuti Besar', 'Cuti Sakit', 'Cuti Melahirkan', 'Cuti Karena Alasan Penting', 'Cuti di Luar Tanggungan Negara'];
  if (daftarJenis.indexOf(teks(p.jenisCuti)) === -1) throw new Error('Jenis cuti belum dipilih.');
}

function hitungJumlahCuti(mulai, selesai, kategori, idPegawai) {
  const a = keTanggal(mulai), b = keTanggal(selesai);
  if (!a || !b || b < a) throw new Error('Rentang cuti tidak valid.');
  const kat = teksNormal(kategori);
  if (kat === 'ADMIN') return hitungCutiAdmin(a, b);
  if (/^REGU [ABCD]$/.test(kat)) return hitungCutiRegu(a, b, idPegawai);
  throw new Error('Kategori cuti tidak dikenali: ' + kategori);
}

function hitungCutiAdmin(awal, akhir) {
  const cache = {}; let count = 0;
  for (let d = new Date(awal.getTime()); d <= akhir; d.setDate(d.getDate() + 1)) {
    const key = d.getFullYear() + '-' + d.getMonth();
    if (!cache[key]) cache[key] = bacaHariLibur(d.getMonth(), d.getFullYear()).peta;
    if (d.getDay() !== 0 && d.getDay() !== 6 && !cache[key][keIso(d)]) count++;
  }
  return count;
}

function hitungCutiRegu(awal, akhir, id) {
  const cache = {}; let count = 0;
  for (let d = new Date(awal.getTime()); d <= akhir; d.setDate(d.getDate() + 1)) {
    const cfg = { tahun: d.getFullYear(), indexBulan: d.getMonth() }, period = kodePeriode(cfg);
    if (!cache[period]) {
      const sheet = ambilSheet(namaSheetJadwal(cfg), true), meta = bacaMeta(sheet);
      if (!meta || meta.schema !== 2) throw new Error('Migrasikan snapshot jadwal ' + period + ' dahulu.');
      const structure = pulihkanStruktur_(meta.struktur); let found = null;
      structure.grup.forEach(function(g) { g.baris.forEach(function(row) { if (row.pegawai.id === id) found = { row: row, context: g.konteks }; }); });
      if (!found) throw new Error('Pegawai ' + id + ' tidak ditemukan pada jadwal ' + period);
      cache[period] = { meta: meta, found: found, grid: bacaGridJadwal(sheet, structure.hari.length)[id] || {} };
    }
    const p = cache[period], day = d.getDate(), base = p.found.row.sel[day - 1].kode;
    const r = resolusiSel(p.grid[day], base, petaLabelKonteks(p.meta.mesin.kamusShift, p.found.context), p.meta.kamusPelapis);
    if (!r.kode) throw new Error('Sel jadwal kosong/tidak dikenal: ' + id + ' / ' + keIso(d));
    if (p.meta.mesin.kamusShift.perKode[r.kode].golongan === GOLONGAN.MASUK) count++;
  }
  return count;
}

function buatNomorNotaDinas(nomor, tanggal) {
  const n = teks(nomor), d = keTanggal(tanggal); if (!n || !d) throw new Error('Nomor dan tanggal nota wajib diisi.');
  return n.indexOf('/') >= 0 ? n : n + '/TTA-DEMAK/' + bulanKeRomawi(d.getMonth() + 1) + '/' + d.getFullYear();
}

function buatNamaFileNotaDinasFinal(data) {
  const nomorFile = String(data.nomorNotaDinas || '').trim().replace(/\//g, '_');
  const tanggalMulai = formatTanggalCuti(data.tanggalMulai);
  const tanggalSelesai = formatTanggalCuti(data.tanggalSelesai);
  const jumlahHari = Number(data.jumlahHari);
  const periode = (tanggalMulai === tanggalSelesai) ? (tanggalMulai + ' - ' + jumlahHari + ' Hari') : (tanggalMulai + ' sd ' + tanggalSelesai + ' - ' + jumlahHari + ' Hari');
  return '(' + nomorFile + ') - Nota Dinas Cuti a.n ' + String(data.namaPegawai || '').trim() + ' - ' + periode + '.pdf';
}

function pecahJabatanCuti(jabatan) {
  const teksJabatan = teks(jabatan), pola = ' Kelas I ', posisi = teksJabatan.indexOf(pola);
  if (posisi === -1) return { baris1: teksJabatan, baris2: '' };
  return { baris1: teksJabatan.substring(0, posisi), baris2: teksJabatan.substring(posisi + 1) };
}

function hitungMasaKerja(tmt, sampai) {
  const awal = tanggalValid(tmt), akhir = tanggalValid(sampai);
  if (!awal || !akhir) return '';
  if (awal > akhir) throw new Error('TMT kerja tidak boleh lebih baru dari tanggal pengajuan.');
  let tahun = akhir.getFullYear() - awal.getFullYear(), bulan = akhir.getMonth() - awal.getMonth();
  if (akhir.getDate() < awal.getDate()) bulan--;
  if (bulan < 0) { tahun--; bulan += 12; }
  if (tahun > 0 && bulan > 0) return tahun + ' Tahun ' + bulan + ' Bulan';
  if (tahun > 0) return tahun + ' Tahun';
  if (bulan > 0) return bulan + ' Bulan';
  return '0 Bulan';
}

function formatTanggalCuti(nilai) {
  const d = tanggalValid(nilai);
  if (!d) return '';
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return d.getDate() + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear();
}

function angkaTerbilang(angka) {
  const angkaNormal = Number(angka);
  if (!Number.isFinite(angkaNormal)) return '';
  const bilangan = Math.floor(angkaNormal);
  const kata = ['Nol', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  if (bilangan < 12) return kata[bilangan];
  if (bilangan < 20) return angkaTerbilang(bilangan - 10) + ' Belas';
  if (bilangan < 100) {
    const puluhan = Math.floor(bilangan / 10), satuan = bilangan % 10;
    return (angkaTerbilang(puluhan) + ' Puluh' + (satuan ? ' ' + angkaTerbilang(satuan) : ''));
  }
  if (bilangan < 1000) {
    const ratusan = Math.floor(bilangan / 100), sisa = bilangan % 100;
    return ((ratusan === 1 ? 'Seratus' : angkaTerbilang(ratusan) + ' Ratus') + (sisa ? ' ' + angkaTerbilang(sisa) : ''));
  }
  return String(bilangan);
}

function teksNormal(nilai) { return teks(nilai).replace(/\s+/g, ' ').trim().toUpperCase(); }

function bulanKeRomawi(bulan) {
  const romawi = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return romawi[bulan];
}

function tanggalValid(nilai) { return keTanggal(nilai); }