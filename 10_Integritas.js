/** Integritas struktur, snapshot bulanan, dan bootstrap tanpa posisi kolom tetap. */
function pastikanKolom_(sheet, names) {
 const n=sheet.getLastColumn();
 const headers=n ? sheet.getRange(1,1,1,n).getValues()[0].map(normalisasiHeader):[];
 const cols={};
 headers.forEach(function(h,i){if(h && cols[h])throw new Error('Header ganda: '+h);if(h)cols[h]=i+1;});
 names.forEach(function(h){
 if(cols[h])return;
 const col=headers.length+1;
 if(sheet.getMaxColumns()<col)sheet.insertColumnsAfter(sheet.getMaxColumns(),col-sheet.getMaxColumns());
 sheet.getRange(1,col).setValue(h).setFontWeight('bold');headers.push(h);cols[h]=col;
 });
 return cols;
}
function pasangStrukturDasar_() {
 const ss=ambilSpreadsheet();
 const specs=[
 [SHEET.REGU_MAPPING,['nama','nip','jabatan','pendidikan','jenis','kategori','tmt_kerja','alamat','telp']],
 [SHEET.JADWAL_LIBUR,['tanggal','jenis','keterangan']],
 [SHEET.PEJABAT_CUTI,['jabatan_pegawai','jenis_pegawai','atasan_langsung','nama_atasan','nip_atasan','pejabat_berwenang','nama_pejabat_berwenang','nip_pejabat_berwenang','tujuan_surat']]
 ];
 specs.forEach(function(spec){
 const sheet=ss.getSheetByName(spec[0]) || ss.insertSheet(spec[0]);
 const cols=pastikanKolom_(sheet,spec[1]);
 spec[1].filter(function(h){return /nip|telp|^id$/.test(h);}).forEach(function(h){
 sheet.getRange(2,cols[h],sheet.getMaxRows()-1,1).setNumberFormat('@');
 });
 sheet.setFrozenRows(1);
 });
 // Only append new configuration; user values stay unchanged.
 [[KUNCI.UNIT_KERJA,'BPTD Kelas I Jawa Tengah'],[KUNCI.TEMPAT_PENGAJUAN,'Demak'],[KUNCI.FOLDER_CUTI,'']].forEach(function(p){
 if(!BENIH.CONFIG.baris.some(function(b){return b[0]===p[0];})) BENIH.CONFIG.baris.push([p[0],p[1],p[0]==='folder_cuti'?'Opsional: ID folder Drive. Kosong = hanya unduh PDF.':'Konfigurasi dokumen cuti']);
 if(!BENIH.CONFIG_TAMBAHAN.some(function(b){return b[0]===p[0];}))BENIH.CONFIG_TAMBAHAN.push(p);
 });
 return {kelas:'ok',pesan:'Struktur pegawai, libur, dan pejabat cuti tersedia. Data kosong perlu diisi sebelum dipakai.'};
}
function perbaruiPangkat_(sheet,row,cols) {
 if(!cols.jenis || !cols.golongan || !cols.pangkat_jabatan)return;
 const jenis=teksAtas(sheet.getRange(row,cols.jenis).getValue());
 const daftar=MASTER_PANGKAT[jenis] || [],choices=daftar.map(function(p){return p.kode;});
 const cell=sheet.getRange(row,cols.golongan);
 if(choices.length)cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(choices,true).setAllowInvalid(false).build());
 else cell.clearDataValidations();
 const value=teks(cell.getValue()),entry=daftar.find(function(p){return p.kode===value;});
 // Invalid values are preserved for review; never silently erase master data.
 const target=sheet.getRange(row,cols.pangkat_jabatan);
 if(entry)target.setValue(entry.pangkat);
 else if(!value)target.clearContent();
 else target.setNote('Golongan tidak cocok dengan jenis pegawai. Periksa nilai sebelum mencetak.');
 if(entry || !value)target.clearNote();
}
function validasiStruktur_(struktur,mesin,kamusPelapis) {
 const ids={};
 struktur.grup.forEach(function(g){
 petaLabelKonteks(mesin.kamusShift,g.konteks);
 g.baris.forEach(function(b){
 const id=teks(b.pegawai.id);if(!id)throw new Error('ID wajib diisi: '+b.pegawai.nama);
 if(ids[id])throw new Error('ID pegawai ganda: '+id);ids[id]=true;
 if(b.sel.length!==struktur.hari.length)throw new Error('Panjang deret tidak sesuai: '+id);
 b.sel.forEach(function(s){if(s.kode!==KODE_NONAKTIF && !mesin.kamusShift.perKode[s.kode])throw new Error('Shift dasar tidak dikenal: '+id);});
 });});
 const last=bagiBlok(struktur.hari.length,16).slice(-1)[0];
 if(KOLOM.TGL_AWAL+(last.sampai-last.dari+1)+pelapisBerkolom(kamusPelapis).length-1>=KOLOM.IDX_ID)
 throw new Error('Terlalu banyak kolom_rincian: bertabrakan dengan kolom ID. Nonaktifkan beberapa kolom_rincian.');
}
function pulihkanStruktur_(struktur) {
 struktur.cfg.ditetapkanTgl=keTanggal(teks(struktur.cfg.ditetapkanTgl).slice(0,10));
 struktur.cfg.tanggalRekap=keTanggal(teks(struktur.cfg.tanggalRekap).slice(0,10));
 struktur.hari.forEach(function(h){h.tanggal=keTanggal(teks(h.tanggal).slice(0,10));});
 struktur.grup.forEach(function(g){g.baris.forEach(function(b){if(b.pegawai.tanggalLahir)b.pegawai.tanggalLahir=keTanggal(teks(b.pegawai.tanggalLahir).slice(0,10));});});
 const libur=struktur.hariLibur || {peta:{},liburNasional:[],cutiBersama:[]};
 libur.liburNasional.concat(libur.cutiBersama).forEach(function(h){h.tanggal=keTanggal(teks(h.tanggal).slice(0,10));});
 struktur.hariLibur=libur;
 return struktur;
}
function muatJadwalTersimpan_() {
 const aktif=bacaConfig(),sheet=ambilSheet(namaSheetJadwal(aktif),true),meta=bacaMeta(sheet);
 if(!meta || meta.schema!==2)throw new Error('Jadwal lama belum memiliki snapshot lengkap. Jalankan menu Migrasi Snapshot Jadwal Lama setelah memeriksa master pegawai dan pola bulan tersebut. Jangan generate ulang lembar yang sudah diedit.');
 if(meta.periode!==kodePeriode(aktif))throw new Error('Periode snapshot tidak cocok dengan Config.');
 const struktur=pulihkanStruktur_(meta.struktur),mesin=meta.mesin;
 Object.keys(mesin.jangkar).forEach(function(r){mesin.jangkar[r].tanggal=keTanggal(teks(mesin.jangkar[r].tanggal).slice(0,10));});
 // Only document presentation fields follow current Config; historical business data stays frozen.
 ['modeCetak','tanggalRekap','ditetapkanTgl','namaWasatpel','nipWasatpel','jabatanPenandatangan','judulDokumen','catatan'].forEach(function(k){struktur.cfg[k]=aktif[k];});
 validasiStruktur_(struktur,mesin,meta.kamusPelapis);
 return {sheet:sheet,cfg:struktur.cfg,struktur:struktur,mesin:mesin,kamusPelapis:meta.kamusPelapis,hariLibur:struktur.hariLibur};
}
function migrasiSnapshotJadwalLama() {
 try {
 const cfg=bacaConfig(),sheet=ambilSheet(namaSheetJadwal(cfg),true),old=bacaMeta(sheet);
 if(old && old.schema===2){pesan('Sudah siap','Snapshot lengkap sudah tersedia.');return;}
 const ui=SpreadsheetApp.getUi();
 if(ui.alert('Migrasi jadwal lama','Data shift, jam kerja, dan pelapis akan memakai master saat ini. Pastikan master sesuai periode '+kodePeriode(cfg)+'. Roster lama dipertahankan jika tersedia. Isi sel tidak diubah. Lanjutkan?',ui.ButtonSet.YES_NO)!==ui.Button.YES)return;
 const current=bacaPegawai({aktifSaja:false});
 let roster=current.filter(function(p){return p.aktif;});
 if(old && old.roster){roster=old.roster.map(function(p,i){
 const now=current.find(function(n){return n.id===p.id;}) || {};
 const result=Object.assign({},now,p,{aktif:true,_baris:i+2});
 result.nipLengkap=rakitNip(result.nip,cariJenis(bacaJenisPegawai(),result.jenis));return result;
 });}
 const mesin=muatMesinJadwal();if(mesin.masalah.length)throw new Error(mesin.masalah.join('\n'));
 // Old metadata includes exact cycle and anchors, so prefer those when available.
 if(old && old.polaSiklus && old.jangkar){
 const seq=old.polaSiklus,labels=rakitLabelPola(seq,mesin.kamusShift),index={};labels.forEach(function(l,i){index[l.toUpperCase()]=i;});
 mesin.pola={urutan:seq,label:labels,indexLabel:index,panjang:seq.length,masalah:[]};mesin.jangkar={};
 old.jangkar.forEach(function(j){const i=index[teksAtas(j.shiftAwal)];if(i===undefined)throw new Error('Label jangkar lama tidak cocok: '+j.shiftAwal);mesin.jangkar[j.regu]={regu:j.regu,tanggal:keTanggal(j.tanggal),shiftAwal:j.shiftAwal,index:i};});
 }
 const pelapis=bacaKodePelapis(),libur=bacaHariLibur(cfg.indexBulan,cfg.tahun);
 const struktur=bangunJadwalGabungan(cfg,mesin,pelapis,pegawaiLapangan(roster),pegawaiAdmin(roster),libur);
 validasiStruktur_(struktur,mesin,pelapis);
 const grid=bacaGridJadwal(sheet,cfg.jumlahHari),expected=[];
 struktur.grup.forEach(function(g){g.baris.forEach(function(b){const id=b.pegawai.id;expected.push(id);if(!grid[id] || Object.keys(grid[id]).length!==cfg.jumlahHari)throw new Error('ID/blok jadwal lama tidak lengkap: '+id);});});
 if(Object.keys(grid).some(function(id){return expected.indexOf(id)<0;}))throw new Error('Ada pegawai di grid yang tidak ada dalam roster. Pulihkan master periode lama sebelum migrasi.');
 // Backup before adding metadata; no writes to the schedule grid.
 sheet.copyTo(ambilSpreadsheet()).setName('_CADANGAN-'+kodePeriode(cfg)+'-'+Utilities.getUuid().slice(0,8));
 tulisMeta(sheet,struktur,mesin);rapikanSheetOutput(sheet);
 pesan('Selesai','Snapshot dibuat; isi jadwal dipertahankan. Periksa rekap dan cetak sebelum penggunaan resmi.');
 }catch(e){pesan('Migrasi dibatalkan',e.message);}
}
