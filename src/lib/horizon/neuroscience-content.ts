/**
 * Konten widget "Mitos vs Fakta Belajar".
 *
 * Satu sumber untuk kartu dashboard dan modal arsip agar isinya selalu sinkron.
 * Bahasa sengaja sederhana; setiap klaim menyertakan sumber ilmiah yang jelas.
 */
export interface NeuroscienceSource {
  /** Sitasi singkat yang bisa dibaca langsung oleh pembelajar. */
  citation: string;
  /** Tautan sumber (DOI / laman resmi penerbit). Opsional bila tidak ada tautan stabil. */
  url?: string;
}

export interface NeuroscienceMythFact {
  id: string;
  category: string;
  readDuration: string;
  /** Pertanyaan mitos yang tampil sebagai judul. */
  title: string;
  /** Ringkasan fakta singkat untuk kartu dashboard. */
  snippet: string;
  /** Bunyi mitos yang diluruskan. */
  myth: string;
  /** Fakta yang benar, ditulis dengan bahasa sehari-hari. */
  fact: string;
  /** Langkah kecil yang bisa langsung dilakukan hari ini. */
  action: string;
  /** Sumber ilmiah yang mendukung fakta. */
  sources: NeuroscienceSource[];
}

export const NEUROSCIENCE_MYTH_FACTS: NeuroscienceMythFact[] = [
  {
    id: 'mitos-bakat-takdir',
    category: 'Bakat & Latihan',
    readDuration: '3 mnt',
    title: 'Kalau dari lahir nggak pintar, ya sudah pasti nggak bisa jadi pintar?',
    snippet:
      'Otak bisa berubah lewat latihan yang diulang. Bakat bukan takdir.',
    myth:
      'Kepintaran itu bawaan lahir. Kalau sejak kecil nggak pintar, ya sudah, nggak bisa berubah lagi.',
    fact:
      'Otak itu lentur: saat kamu belajar sesuatu berulang kali, hubungan antarsel otak makin kuat dan bagian otak yang dipakai bisa ikut berubah. Ini sudah terbukti di penelitian orang dewasa yang berlatih keterampilan baru — bukan cuma anak-anak. Jadi orang yang rajin berlatih bisa jauh lebih paham daripada yang cuma mengandalkan bakat.',
    action:
      'Pilih 1 konsep yang paling sulit, lalu ulang pelajari 15 menit setiap hari selama seminggu.',
    sources: [
      {
        citation:
          'Draganski, B., Gaser, C., Busch, V., et al. (2004). Changes in grey matter induced by training. Nature, 427(6972), 311–312.',
        url: 'https://doi.org/10.1038/427311a',
      },
      {
        citation:
          'Maguire, E. A., Gadian, D. G., Johnsrude, I. S., et al. (2000). Navigation-related structural change in the hippocampi of taxi drivers. PNAS, 97(8), 4398–4403.',
        url: 'https://doi.org/10.1073/pnas.070039597',
      },
    ],
  },
  {
    id: 'mitos-otak-kanan-kiri',
    category: 'Cara Kerja Otak',
    readDuration: '3 mnt',
    title: 'Benarkah orang "otak kanan" itu kreatif dan "otak kiri" itu logis?',
    snippet:
      'Dua belahan otak selalu bekerja sama. Nggak ada orang yang 100% otak kanan atau otak kiri.',
    myth:
      'Setiap orang cuma dominan di satu sisi otak: otak kanan berarti kreatif, otak kiri berarti logis.',
    fact:
      'Penelitian dengan pemindaian otak menunjukkan kedua belahan otak selalu terhubung dan bekerja bersama, bahkan saat sedang istirahat. Kreativitas dan logika sama-sama butuh banyak bagian otak yang saling bekerja sama — bukan cuma satu sisi.',
    action:
      'Saat belajar, campur cara: baca materi, gambar alurnya, lalu jelaskan ulang dengan bahasa sendiri.',
    sources: [
      {
        citation:
          'Nielsen, J. A., Zielinski, B. A., Ferguson, M. A., et al. (2013). An evaluation of the left-brain vs. right-brain hypothesis with resting state functional connectivity MRI. PLoS ONE, 8(8), e71275.',
        url: 'https://doi.org/10.1371/journal.pone.0071275',
      },
    ],
  },
  {
    id: 'mitos-multitasking',
    category: 'Fokus',
    readDuration: '3 mnt',
    title: 'Beneran nggak sih multitasking bikin kerja lebih cepat?',
    snippet:
      'Otak tidak mengerjakan dua hal sekaligus — ia berganti fokus dengan cepat. Hasilnya lebih lambat dan lebih banyak salah.',
    myth:
      'Mengerjakan beberapa hal sekaligus bikin pekerjaan selesai lebih cepat dan lebih produktif.',
    fact:
      'Otak sebenarnya tidak benar-benar bisa fokus pada dua tugas berat sekaligus. Yang terjadi adalah otak bolak-balik ganti fokus, dan setiap pergantian itu memakan waktu serta tenaga. Akibatnya pekerjaan justru lebih lambat dan lebih sering salah.',
    action:
      'Kerjakan satu tugas selama 25 menit, lalu istirahat 5 menit. Taruh HP di luar jangkauan tangan.',
    sources: [
      {
        citation:
          'Rubinstein, J. S., Meyer, D. E., & Evans, J. E. (2001). Executive control of cognitive processes in task switching. Journal of Experimental Psychology: Human Perception and Performance, 27(4), 763–797.',
        url: 'https://doi.org/10.1037/0096-1523.27.4.763',
      },
      {
        citation:
          'American Psychological Association. (2006). Multitasking: Switching costs.',
        url: 'https://www.apa.org/topics/research/multitasking',
      },
    ],
  },
  {
    id: 'mitos-mozart-iq',
    category: 'Fokus & Suasana',
    readDuration: '3 mnt',
    title: 'Dengar musik klasik katanya bisa bikin IQ naik, bener nggak?',
    snippet:
      'Efek Mozart tidak terbukti menaikkan IQ. Yang penting: suasana belajar yang tidak memecah perhatian.',
    myth:
      'Mendengarkan musik klasik (terutama Mozart) bisa menaikkan kecerdasan secara permanen.',
    fact:
      'Penelitian yang menggabungkan banyak studi sebelumnya tidak menemukan bukti bahwa musik Mozart bisa menaikkan IQ. Kalaupun ada efek sesaat, itu kecil dan tidak bertahan lama. Yang lebih berpengaruh adalah kondisi belajar yang membuat kamu tidak gampang teralihkan.',
    action:
      'Coba belajar 20 menit tanpa lirik dan tanpa notifikasi, lalu bandingkan sendiri seberapa paham kamu.',
    sources: [
      {
        citation:
          'Pietschnig, J., Voracek, M., & Formann, A. K. (2010). Mozart effect–Shmozart effect: A meta-analysis. Intelligence, 38(3), 314–323.',
        url: 'https://doi.org/10.1016/j.intell.2010.03.001',
      },
    ],
  },
  {
    id: 'mitos-belajar-semalaman',
    category: 'Ingatan & Tidur',
    readDuration: '4 mnt',
    title: 'Belajar semalaman menjelang ujian itu cara paling efektif?',
    snippet:
      'Ingatan lebih kuat kalau tidur cukup dan materi diulang berkala, bukan ditumpuk dalam satu malam.',
    myth:
      'Makin larut belajar semalaman, makin banyak yang diingat besok pagi.',
    fact:
      'Tidur bukan waktu kosong — saat tidur, otak merapikan dan menguatkan ingatan yang baru dipelajari. Kurang tidur justru bikin susah fokus dan gampang lupa. Selain itu, mengulang materi di beberapa hari yang berbeda jauh lebih tahan lama daripada belajar semua sekaligus semalam.',
    action:
      'Setelah belajar, ulang 5 menit di hari berikutnya, lalu 1 minggu kemudian. Usahakan tidur minimal 7 jam.',
    sources: [
      {
        citation:
          'Rasch, B., & Born, J. (2013). About sleep\'s role in memory. Physiological Reviews, 93(2), 681–766.',
        url: 'https://doi.org/10.1152/physrev.00032.2012',
      },
      {
        citation:
          'Cepeda, N. J., Pashler, H., Vul, E., et al. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. Psychological Bulletin, 132(3), 354–380.',
        url: 'https://doi.org/10.1037/0033-2909.132.3.354',
      },
    ],
  },
  {
    id: 'mitos-10-persen-otak',
    category: 'Cara Kerja Otak',
    readDuration: '3 mnt',
    title: 'Katanya kita cuma pakai 10% otak, yang 90% masih nganggur?',
    snippet:
      'Hampir semua bagian otak aktif, walau bagian yang bekerja berbeda-beda sesuai tugasnya.',
    myth:
      'Manusia hanya memakai 10% dari kemampuan otaknya; sisanya masih belum terpakai.',
    fact:
      'Mitos 10% otak sudah lama dibantah ahli saraf. Pemindaian otak menunjukkan hampir seluruh bagian otak aktif dalam keseharian, hanya saja bagian yang paling sibuk berbeda-beda tergantung apa yang sedang kamu lakukan. Kerusakan pada bagian otak yang kecil pun biasanya sudah menimbulkan efek besar.',
    action:
      'Coba tulis 3 hal yang kamu lakukan hari ini dan bagian otak mana yang kira-kira paling banyak bekerja.',
    sources: [
      {
        citation:
          'Beyerstein, B. L. (1999). Whence cometh the myth that we only use 10% of our brains? Dalam S. Della Sala (Ed.), Mind Myths: Exploring Popular Assumptions About the Mind and Brain. Wiley.',
      },
    ],
  },
];

export function getNeuroscienceMythFact(id?: string): NeuroscienceMythFact {
  return (
    NEUROSCIENCE_MYTH_FACTS.find((item) => item.id === id) ||
    NEUROSCIENCE_MYTH_FACTS[0]
  );
}
