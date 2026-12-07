/**
 * 00_Konstanta.gs — Pembuat Jadwal v3.0
 *
 * Konstanta domain dan benih sheet. Gaya cetak berada pada renderer.
 *
 * Revisi slice0.1: pola siklus dipindah ke sheet `Pola_Siklus` (satu baris =
 * satu posisi). Kolom `urutan_pola` berisi "1,2" terbukti tidak bisa dipakai:
 * di locale Indonesia, Sheets membaca "1,2" sebagai ANGKA 1,2 — bukan teks —
 * sehingga separuh siklus hilang tanpa pesan error.
 */

const VERSI_APLIKASI = '4.0.0';
const ID_LOGO_REKAP = '1tu4yumTtyE98NqmKDHbUmoJjdRu92L5Q';
const ID_KOP_PERSONIL = '1zXVqPN-thIJd9yFAZl6gDZqaLWuGcXWH';
/** Nama sheet. Ubah di sini kalau sheet di-rename. */
const SHEET = {
  CONFIG:         '🏠 Beranda',
  REGU_MAPPING:   'Regu_Mapping',
  JADWAL_LIBUR:   'Jadwal_Libur',
  KODE_SHIFT:     'Kode_Shift',
  KODE_PELAPIS:   'Kode_Pelapis',
  JENIS_PEGAWAI:  'Jenis_Pegawai',
  POLA_SIKLUS:    'Pola_Siklus',
  PEJABAT_CUTI: 'Pejabat_Cuti',
  JANGKAR:        'Jangkar',
  MUTASI_BULAN:   'Mutasi_Bulan',
  // Perubahan manual disimpan pada lembar kerja.
};

/** Kunci di kolom A sheet Config. Bukan alamat sel — urutan baris bebas. */
const KUNCI = {
  UNIT_KERJA: 'unit_kerja',
  TEMPAT_PENGAJUAN: 'tempat_pengajuan',
  FOLDER_CUTI: 'folder_cuti',
  // --- TAMBAHAN UNTUK MILESTONE 2 ---
  ID_TEMPLATE_NOTA: 'id_template_nota',
  ID_TEMPLATE_PERMOHONAN: 'id_template_permohonan',
  ID_TEMPLATE_PERSETUJUAN: 'id_template_persetujuan',
  ID_FOLDER_ARSIP: 'id_folder_arsip',
  // ----------------------------------
  BULAN:              'bulan',
  TAHUN:              'tahun',
  DITETAPKAN_TGL:     'ditetapkan_tgl',
  TANGGAL_REKAP:      'tanggal_rekap',
  NAMA_WASATPEL:      'nama_wasatpel',
  NIP_WASATPEL:       'nip_wasatpel',
  MODE_CETAK:         'mode_cetak',
  LOKASI_TUGAS:       'lokasi_tugas',
  ZONA_WAKTU:         'zona_waktu',
  JUDUL_DOKUMEN:      'judul_dokumen',
  JABATAN_PENANDATANGAN: 'jabatan_penandatangan',
  URUTAN_KATEGORI:    'urutan_kategori',
  CATATAN_1:          'catatan_1',
  CATATAN_2:          'catatan_2',
};

const GOLONGAN = {
  MASUK:          'MASUK',
  LIBUR:          'LIBUR',
  LIBUR_NASIONAL: 'LIBUR_NASIONAL',
  CUTI_BERSAMA:   'CUTI_BERSAMA',
  NONAKTIF:       'NONAKTIF'
};

const KODE_NONAKTIF = 'NA';
const LABEL_NONAKTIF = '-';

const HITUNG_PELAPIS = {
  IKUT_DASAR:  'IKUT_DASAR',
  TIDAK_MASUK: 'TIDAK_MASUK'
};

const BERLAKU = {
  LAPANGAN: 'LAPANGAN',
  ADMIN:    'ADMIN',
  SEMUA:    'SEMUA'
};

/**
 * Panjang siklus TIDAK lagi konstan — dihitung dari jumlah baris Pola_Siklus.
 * Nilai di bawah hanya dipakai untuk pesan bantuan dan nilai awal sheet.
 */

const DAFTAR_REGU = ['A', 'B', 'C', 'D'];

const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const HARI_INDO = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/**
 * Pilihan pola siap pakai untuk menu "Ganti Pola Siklus".
 * Menambah pilihan di sini = menambah opsi di menu, tanpa sentuh kode lain.
 */
const POLA_SIAP_PAKAI = [
  {
    nama:    'Malam dulu (berlaku sekarang)',
    urutan:  ['M', 'M', 'S', 'S', 'P', 'P', 'L', 'L'],
    catatan: 'Malam -> Siang -> Pagi -> Libur. Sesuai jadwal Juli-Agustus 2026.'
  },
  {
    nama:    'Pagi dulu',
    urutan:  ['P', 'P', 'S', 'S', 'M', 'M', 'L', 'L'],
    catatan: 'Pagi -> Siang -> Malam -> Libur. Arah rotasi maju.'
  },
  {
    nama:    'Malam dulu, libur 1 hari (siklus 7)',
    urutan:  ['M', 'M', 'S', 'S', 'P', 'P', 'L'],
    catatan: 'Siklus 7 hari. Hari kerja per bulan bertambah.'
  },
  {
    nama:    'Rotasi cepat (siklus 4)',
    urutan:  ['M', 'S', 'P', 'L'],
    catatan: 'Satu hari per shift.'
  }
];

/** Nilai awal sheet referensi. Dipakai 90_Setup.gs saat memasang sheet. */
const BENIH = {

  KODE_SHIFT: {
    header: ['kode', 'label', 'label_sel', 'jam_mulai', 'jam_selesai', 'jam_kerja',
             'lewat_tengah_malam', 'warna_bg', 'warna_font', 'golongan', 'berlaku'],
    // jam_kerja = jam kerja EFEKTIF, sudah dikurangi istirahat.
    // Admin 07.30-16.00 itu 8,5 jam kotor; dikurangi istirahat 1 jam
    // menjadi 7,5 jam - angka normatif yang disebut di catatan dokumen.
    // Shift lapangan 8 jam penuh karena istirahatnya bergantian di tempat.
    baris: [
      ['M',  'Malam',          'Malam', '23.00', '07.00', 8,   true,  '#3e2b56', '#ffffff', GOLONGAN.MASUK,          BERLAKU.LAPANGAN],
      ['S',  'Siang',          'Siang', '15.00', '23.00', 8,   false, '#01bcd5', '#00323a', GOLONGAN.MASUK,          BERLAKU.LAPANGAN],
      ['P',  'Pagi',           'Pagi',  '07.00', '15.00', 8,   false, '#ffcca5', '#6b4a2f', GOLONGAN.MASUK,          BERLAKU.LAPANGAN],
      ['L',  'Libur',          'Libur', '',      '',      0,   false, '#b0b0b0', '#3a3a3a', GOLONGAN.LIBUR,          BERLAKU.LAPANGAN],
      ['MK', 'Masuk',          'Masuk', '07.30', '16.00', 7.5, false, '#a8dadc', '#12283f', GOLONGAN.MASUK,          BERLAKU.ADMIN],
      ['LB', 'Libur',          'Libur', '',      '',      0,   false, '#b0b0b0', '#3a3a3a', GOLONGAN.LIBUR,          BERLAKU.ADMIN],
      ['LN', 'Libur Nasional', 'LN',    '',      '',      0,   false, '#c62828', '#ffffff', GOLONGAN.LIBUR_NASIONAL, BERLAKU.ADMIN],
      ['CB', 'Cuti Bersama',   'CB',    '',      '',      0,   false, '#f57c00', '#33190a', GOLONGAN.CUTI_BERSAMA,   BERLAKU.ADMIN]
    ],
    /** Dipakai migrasi kalau kolom jam_kerja belum ada. */
    jamKerjaBawaan: { M: 8, S: 8, P: 8, L: 0, MK: 7.5, LB: 0, LN: 0, CB: 0 },
    /** Dipakai migrasi kalau kolom label_sel belum ada di sheet yang sudah terpasang. */
    labelSelBawaan: { M: 'Malam', S: 'Siang', P: 'Pagi', L: 'Libur',
                      MK: 'Masuk', LB: 'Libur', LN: 'LN', CB: 'CB' }
  },

  /**
   * Satu baris = satu posisi dalam siklus. Satu angka per sel — kebal locale.
   * Ganti pola = ubah kolom kode_shift, atau tambah/hapus baris.
   */
  POLA_SIKLUS: {
    header: ['posisi', 'kode_shift', 'catatan'],
    baris: [
      [1, 'M', ''],
      [2, 'M', ''],
      [3, 'S', ''],
      [4, 'S', ''],
      [5, 'P', ''],
      [6, 'P', ''],
      [7, 'L', ''],
      [8, 'L', '']
    ]
  },

  KODE_PELAPIS: {
  header: [
    'kode',
    'label',
    'warna_bg',
    'warna_font',
    'hitung_sebagai',
    'kolom_rincian',
    'kolom_rekap',
    'keterangan'
  ],

  baris: [
    [
      'WFH',
      'WFH',
      '#ffd54f',
      '#4a3800',
      HITUNG_PELAPIS.IKUT_DASAR,
      false,
      false,
      'Work From Home'
    ],

    [
      'DL',
      'Dinas Luar',
      '#8bc34a',
      '#17330a',
      HITUNG_PELAPIS.IKUT_DASAR,
      false,
      true,
      'Dinas luar kantor'
    ],

    [
      'CT',
      'Cuti',
      '#f8bbd0',
      '#6d0d3f',
      HITUNG_PELAPIS.TIDAK_MASUK,
      false,
      true,
      'Cuti tahunan/lainnya'
    ],

    [
  'SK',
  'Sakit dengan Surat Sakit',
  '#e1bee7',
  '#4a148c',
  HITUNG_PELAPIS.TIDAK_MASUK,
  false,
  true,
  'Sakit dengan surat keterangan dokter'
],

[
  'SKC',
  'Sakit dengan Cuti Tahunan',
  '#90caf9',
  '#0d47a1',
  HITUNG_PELAPIS.TIDAK_MASUK,
  false,
  true,
  'Sakit tanpa surat dokter, dipotong dari jatah cuti tahunan'
]
  ]
},

  JENIS_PEGAWAI: {
    header: ['jenis', 'prefix_nip', 'keterangan'],
    baris: [
      ['PNS',     'NIP.',    'Pegawai Negeri Sipil'],
      ['PPPK',    'NIPPPK.', 'Pegawai Pemerintah dengan Perjanjian Kerja'],
      ['PPPK PW', 'NIPPPK.', 'PPPK Paruh Waktu']
    ]
  },

  /**
   * Jangkar siklus. Menyimpan LABEL shift ("Malam 1"), bukan nomor posisi.
   *
   * Sengaja begitu: kalau pola diubah urutannya, "Malam 1" tetap punya arti
   * dan otomatis menunjuk ke posisi barunya. Nomor posisi akan diam-diam
   * berubah makna dan menghasilkan jadwal salah tanpa peringatan apa pun.
   */
  JANGKAR: {
    header: ['regu', 'tanggal_jangkar', 'shift_awal', 'keterangan'],
    baris: [
      ['A', '2026-08-01', 'Malam 1', 'Terverifikasi dari Regu-Juli & Regu-Agustus 2026'],
      ['B', '2026-08-01', 'Siang 1', ''],
      ['C', '2026-08-01', 'Pagi 1',  ''],
      ['D', '2026-08-01', 'Libur 1', '']
    ]
  },

  /**
   * Sheet Config lengkap. Dipakai kalau Config hilang atau dibuat ulang.
   *
   * Kolom `keterangan` bukan sekadar hiasan: sheet ini yang paling sering
   * dibuka orang lain, dan tanpa penjelasan di sebelahnya, kunci seperti
   * `zona_waktu` mudah diisi asal.
   */
  CONFIG: {
    header: ['key', 'value', 'keterangan'],
    baris: [
      [KUNCI.UNIT_KERJA, "BPTD Kelas I Jawa Tengah", "Unit kerja dokumen cuti"],
      [KUNCI.TEMPAT_PENGAJUAN, "Demak", "Tempat pengajuan dan penandatanganan"],
      [KUNCI.FOLDER_CUTI, "", "ID folder Drive opsional; kosong = unduh saja"],
      [KUNCI.BULAN,             '',                        'Bulan jadwal yang akan dibuat. Pilih dari dropdown.'],
      [KUNCI.TAHUN,             '',                        'Tahun jadwal, 4 digit.'],
      [KUNCI.DITETAPKAN_TGL,    '',                        'Tanggal yang tercetak di atas tanda tangan.'],
      [KUNCI.TANGGAL_REKAP, '', 'Tanggal yang tercetak pada tanda tangan Dokumen Cetak Rekap A4.'],
      [KUNCI.NAMA_WASATPEL,     'HERU ARMOKO, ST, MA',     'Nama pejabat penanda tangan.'],
      [KUNCI.NIP_WASATPEL,      '198605222008121001',      'NIP pejabat, tanpa awalan "NIP.".'],
      [KUNCI.JABATAN_PENANDATANGAN, 'Pengawas Satuan Pelayanan', 'Jabatan di atas nama penanda tangan.'],
      [KUNCI.LOKASI_TUGAS,      'Terminal Tipe A Demak',   'Nama unit kerja pada judul dan blok tanda tangan.'],
      [KUNCI.JUDUL_DOKUMEN,     'JADWAL KERJA PEGAWAI',    'Judul besar di kepala dokumen cetak.'],
      [KUNCI.URUTAN_KATEGORI,   'Admin, Regu A, Regu B, Regu C, Regu D',
                                 'Urutan kelompok pada dokumen cetak. Pisahkan dengan koma.'],
      [KUNCI.CATATAN_1,
       'APABILA BERDASARKAN URGENSI TERKAIT KEDINASAN DI LUAR JAM KERJA MAKA PEGAWAI YANG ' +
       'DITUNJUK WAJIB MELAKSANAKAN TUGAS SESUAI ARAHAN PIMPINAN',
       'Catatan nomor 1 di bawah dokumen. Boleh diubah bebas.'],
      [KUNCI.CATATAN_2,
       'SETIAP PEGAWAI WAJIB MEMENUHI JUMLAH JAM KERJA NORMATIF YAITU 7,5 JAM DALAM 1 HARI, ' +
       'DAN 37,5 JAM DALAM 1 MINGGU',
       'Catatan nomor 2. Tambah catatan_3, catatan_4, dst bila perlu.'],
      [KUNCI.MODE_CETAK,        '2_halaman',               '2_halaman = tanggal 1-16 dan 17-31 dipisah halaman.'],
      [KUNCI.ZONA_WAKTU,        '+07:00',                  'Dipakai ekspor JSONL ke Google Calendar.']
    ]
  },

  /** Ditambahkan ke Config yang sudah ada, kalau kuncinya belum tersedia. */
  CONFIG_TAMBAHAN: [
    [KUNCI.UNIT_KERJA, "BPTD Kelas I Jawa Tengah"],
    [KUNCI.TEMPAT_PENGAJUAN, "Demak"],
    [KUNCI.FOLDER_CUTI, ""],
    [KUNCI.MODE_CETAK,        '2_halaman'],
    [KUNCI.TANGGAL_REKAP,      ''],
    [KUNCI.LOKASI_TUGAS,      'Terminal Tipe A Demak'],
    [KUNCI.ZONA_WAKTU,        '+07:00'],
    [KUNCI.JUDUL_DOKUMEN,     'JADWAL KERJA PEGAWAI'],
    [KUNCI.JABATAN_PENANDATANGAN, 'Pengawas Satuan Pelayanan'],
    [KUNCI.URUTAN_KATEGORI,   'Admin, Regu A, Regu B, Regu C, Regu D'],
    [KUNCI.CATATAN_1,
     'APABILA BERDASARKAN URGENSI TERKAIT KEDINASAN DI LUAR JAM KERJA MAKA PEGAWAI YANG ' +
     'DITUNJUK WAJIB MELAKSANAKAN TUGAS SESUAI ARAHAN PIMPINAN'],
    [KUNCI.CATATAN_2,
     'SETIAP PEGAWAI WAJIB MEMENUHI JUMLAH JAM KERJA NORMATIF YAITU 7,5 JAM DALAM 1 HARI, ' +
     'DAN 37,5 JAM DALAM 1 MINGGU']
  ]
};

/** Pilihan untuk kunci Config yang bertipe daftar. */
const PILIHAN_CONFIG = {
  MODE_CETAK: ['1_halaman', '2_halaman']
};

/** Teks petunjuk yang ditempel di samping tabel Config. */
const PETUNJUK_CONFIG =
  'PETUNJUK PENGISIAN\n' +
  '\n' +
  '1.  Pilih Bulan dan isi Tahun jadwal yang akan dibuat.\n' +
  '2.  Isi Tanggal Penetapan — tanggal yang tercetak di atas tanda tangan.\n' +
  '3.  Nama dan NIP Wasatpel boleh diubah kapan saja.\n' +
  '4.  Buka menu  Jadwal v4 -> Cek Kesiapan Data (Preflight)  untuk memeriksa data.\n' +
  '5.  Jalankan  1. Buat / Perbarui Jadwal.\n' +
  '\n' +
  'CATATAN PENTING\n' +
  '\n' +
  '*  Start shift per regu SUDAH TIDAK DIPAKAI lagi. Siklus dihitung\n' +
  '   otomatis dari sheet Jangkar, jadi tidak perlu lagi mengecek regu\n' +
  '   bulan sebelumnya sebelum membuat jadwal.\n' +
  '\n' +
  '*  Baris di tabel ini dibaca berdasarkan nama di kolom "key", bukan\n' +
  '   nomor selnya. Urutan baris boleh diubah dan boleh disisipi baris\n' +
  '   baru tanpa merusak apa pun.\n' +
  '\n' +
  '*  Kalau sheet ini hilang atau kacau, jalankan\n' +
  '   Jadwal v4 -> Alat Lanjutan (Admin) -> Buat Ulang Sheet Config.';



  // ------------------------------------------------------------------
// MASTER GOLONGAN / PANGKAT
// ------------------------------------------------------------------

const MASTER_PANGKAT = {
  PNS: [
    { kode: 'IV/e', pangkat: 'Pembina Utama' },
    { kode: 'IV/d', pangkat: 'Pembina Utama Madya' },
    { kode: 'IV/c', pangkat: 'Pembina Utama Muda' },
    { kode: 'IV/b', pangkat: 'Pembina Tingkat I' },
    { kode: 'IV/a', pangkat: 'Pembina' },

    { kode: 'III/d', pangkat: 'Penata Tingkat I' },
    { kode: 'III/c', pangkat: 'Penata' },
    { kode: 'III/b', pangkat: 'Penata Muda Tingkat I' },
    { kode: 'III/a', pangkat: 'Penata Muda' },

    { kode: 'II/d', pangkat: 'Pengatur Tingkat I' },
    { kode: 'II/c', pangkat: 'Pengatur' },
    { kode: 'II/b', pangkat: 'Pengatur Muda Tingkat I' },
    { kode: 'II/a', pangkat: 'Pengatur Muda' },

    { kode: 'I/d', pangkat: 'Juru Tingkat I' },
    { kode: 'I/c', pangkat: 'Juru' },
    { kode: 'I/b', pangkat: 'Juru Muda Tingkat I' },
    { kode: 'I/a', pangkat: 'Juru Muda' }
  ],

  PPPK: [
    { kode: 'XVII', pangkat: 'Ahli Utama' },
    { kode: 'XVI',  pangkat: 'Ahli Utama' },
    { kode: 'XV',   pangkat: 'Ahli Madya' },
    { kode: 'XIV',  pangkat: 'Ahli Madya' },
    { kode: 'XIII', pangkat: 'Ahli Madya' },
    { kode: 'XII',  pangkat: 'Ahli Muda' },
    { kode: 'XI',   pangkat: 'Ahli Muda' },
    { kode: 'X',    pangkat: 'Ahli Pertama' },
    { kode: 'IX',   pangkat: 'Ahli Pertama' },
    { kode: 'VIII', pangkat: 'Mahir / Ahli Pertama' },
    { kode: 'VII',  pangkat: 'Terampil' },
    { kode: 'VI',   pangkat: 'Terampil' },
    { kode: 'V',    pangkat: 'Pemula' },
    { kode: 'IV',   pangkat: 'Pengatur' },
    { kode: 'III',  pangkat: 'Juru' },
    { kode: 'II',   pangkat: 'Juru' },
    { kode: 'I',    pangkat: 'Juru' }
  ],

  'PPPK PW': [
    {
      kode: 'Non-Kelas / Fleksibel',
      pangkat: 'Beban Kerja Fleksibel'
    }
  ]
};
