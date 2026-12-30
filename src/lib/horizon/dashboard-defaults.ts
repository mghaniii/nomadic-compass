import type {
  HorizonDashboardData, LearnerProfile, ManifestationCycle, DailyCompassReflection,
  LearningPipelineModule, MemoryVaultSummary, NeuroscienceArchiveItem,
  MentalHealthStatus, EmotionalDynamicsPoint, ContemplationQuote, LearningPathsPageData,
} from './types';
import { NEUROSCIENCE_MYTH_FACTS } from './neuroscience-content';

export const DEFAULT_CONTEMPLATION_QUOTES: ContemplationQuote[] = [
  {
    id: 'quote-stuck',
    targetEmotion: 'Stuck',
    category: 'sokratis',
    quote: 'Kebuntuan nalar bukanlah kegagalan; itu adalah tanda bahwa peta lamamu sudah habis, dan pikiranmu sedang bersiap membentuk pemahaman baru yang lebih mendalam.',
    subQuote: 'Dekomposisi masalah besar menjadi bagian-bagian kecil yang dapat diuji satu per satu tanpa terburu-buru.',
    authorOrSource: 'Catatan Peziarah Pengetahuan • Ruang Hening',
  },
  {
    id: 'quote-lelah',
    targetEmotion: 'Lelah',
    category: 'sirkadian',
    quote: 'Berhenti sejenak bukanlah kekalahan; itu adalah cara otak menganyam pemahaman menjadi kebijaksanaan sejati.',
    subQuote: 'Tutup layar gawai, tatap horizon kejauhan, biarkan Default Mode Network merapikan ingatanmu.',
    authorOrSource: 'Catatan Peziarah Pengetahuan • Ruang Hening',
  },
  {
    id: 'quote-overwhelmed',
    targetEmotion: 'Overwhelmed',
    category: 'fokus',
    quote: 'Tutup sepuluh tab yang berisik. Fokuslah pada satu hembusan nafas dan satu baris penalaran yang ada di hadapanmu saat ini.',
    subQuote: 'Kebermaknaan pemahaman tidak ditentukan oleh kecepatan orang lain, melainkan kedalaman hadirmu.',
    authorOrSource: 'Catatan Peziarah Pengetahuan • Ruang Hening',
  },
  {
    id: 'quote-tenang',
    targetEmotion: 'Tenang',
    category: 'detox_ego',
    quote: 'Bumi ini luas, kamu tidak sendirian. Belajar adalah perjalanan pribadi menemukan pijakan diri, bukan ajang kompetisi media sosial.',
    subQuote: 'Pertahankan ketenangan batin ini untuk meresapi intisari konsep secara utuh dan berkesadaran.',
    authorOrSource: 'Catatan Peziarah Pengetahuan • Ruang Hening',
  },
];



/**
 * Curated baseline Heutagogy state (fallback when database is fresh or empty).
 * Guarantees zero downtime and consistent visual fidelity matching screen.png.
 */
export function getDefaultHorizonDashboardData(userName = 'Pembelajar'): HorizonDashboardData {
  const learner: LearnerProfile = {
    id: 'default-learner',
    displayName: userName,
    locale: 'id-ID',
    timezone: 'Asia/Jakarta',
    personaMode: 'sokratis',
    schedulerMode: 'hybrid',
    whatsappNumber: null,
    streakDays: 1,
    activeStartTime: '07:00:00',
    dndStartTime: '22:00:00',
  };

  const manifestation: ManifestationCycle = {
    cycleNumber: 1,
    title: 'Alur Manifestasi Belajar',
    subtitle: 'Siklus Aktif #01 • Dari sintesis pemahaman ke artefak nyata',
    stages: [
      {
        id: 'stage-1',
        stepNumber: '01 PAHAM',
        title: 'Eksplorasi Konsep',
        statusLabel: 'Mulai',
        subtext: 'Pahami Prinsip Dasar',
        isActive: true,
        isCompleted: false,
      },
      {
        id: 'stage-2',
        stepNumber: '02 REFLEKSI',
        title: 'Refleksi Nalar Sokratis',
        statusLabel: 'Menunggu',
        subtext: 'Kuis & Jurnal Belajar',
        isPending: true,
      },
      {
        id: 'stage-3',
        stepNumber: '03 AKSI FISIK',
        title: 'Praktik Lapangan (Nglakoni)',
        statusLabel: 'Menunggu',
        subtext: 'Bukti Karya Lapangan',
        isPending: true,
      },
      {
        id: 'stage-4',
        stepNumber: '04 KARYA',
        title: 'Publikasi Portofolio',
        statusLabel: '0/1',
        subtext: 'Arsip Karya Otentik',
        isPending: true,
      },
    ],
  };

  const compass: DailyCompassReflection = {
    id: 'compass-today',
    quote: '“Di bawah langit yang tak bertepi, belajarlah bukan untuk mengalahkan dunia, melainkan untuk menemukan pijakan diri.”',
    attribution: 'Catatan Peziarah Pengetahuan • Ruang Hening',
    timeWib: '05:42 WIB',
    cognitivePhase: 'Fajar Kognitif: Siap menerima sintesis',
    totalReflectionsCount: 0,
    principleTitle: 'Prinsip Detoks Ego',
    principleContent: 'Ukur pertumbuhan dari kedalaman pemahaman kemarin, bukan kecepatan orang lain.',
    reflectionSavedNumber: 0,
  };

  const pipeline: LearningPipelineModule[] = [];

  const memoryVault: MemoryVaultSummary = {
    preservedCount: 0,
    fadingCount: 0,
    dueReviewCount: 0,
    preservedItems: [],
    fadingItems: [],
    quickSessionDuration: 'Siap dimulai',
  };

  const featuredMythFact = NEUROSCIENCE_MYTH_FACTS[0];
  const neuroscience: NeuroscienceArchiveItem = {
    id: featuredMythFact.id,
    title: featuredMythFact.title,
    categoryTag: featuredMythFact.category,
    readDuration: featuredMythFact.readDuration,
    snippet: featuredMythFact.snippet,
    imageUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=400&q=80',
  };

  const mentalStatus: MentalHealthStatus = {
    conditionLabel: 'Kondisi: Tenang & Fokus',
    frictionState: 'Tenang',
    energyLevel: 4,
    isReadyForAction: false,
    lastReflectedAt: null,
  };

  const emotionalDynamics: EmotionalDynamicsPoint[] = [];

  return {
    learner,
    activeTopicId: null,
    manifestation,
    compass,
    pipeline,
    memoryVault,
    activeCircadianPlan: null,
    neuroscience,
    mentalStatus,
    emotionalDynamics,
    contemplationQuotes: DEFAULT_CONTEMPLATION_QUOTES,
    activeContemplationQuote: DEFAULT_CONTEMPLATION_QUOTES.find((q) => q.targetEmotion === 'Tenang') || DEFAULT_CONTEMPLATION_QUOTES[0],
  };
}

export function getDefaultLearningPathsData(userName = 'Pembelajar'): LearningPathsPageData {
  return {
    learnerName: userName,
    activeTargetCount: 0,
    streakDays: 1,
    sprint: {
      sprintNumber: 1,
      sprintTitle: 'Target Utama Aktif (Sprint #01)',
      lastUpdatedLabel: 'Siklus Pembelajaran Baru',
      targetGoal: {
        id: 'target-initial',
        badge: 'Target Baru',
        difficulty: 'Mulai Mandiri',
        timeEstimate: 'Fleksibel',
        title: 'Belum Ada Target Pembelajaran Aktif',
        description:
          'Rancang target kurikulum pertama Anda menggunakan AI Breakdown Generator di atas atau kirimkan topik belajar yang ingin Anda kuasai via chat WhatsApp.',
        progressPercent: 0,
        milestoneRatioLabel: '0 milestone dimulai',
      },
      modules: [
        {
          id: 'mod-init-1',
          moduleNumber: '01',
          moduleType: 'course',
          typeLabel: 'MODUL 01 • SINTESIS KONSEP',
          title: 'Pahami Prinsip Esensial Topik',
          description:
            'Eksplorasi konsep dasar bersama AI Sokratis melalui dialog nalar reflektif.',
          status: 'active',
          statusLabel: 'Siap Dimulai',
          durationLabel: '15 Menit Refleksi',
        },
        {
          id: 'mod-init-2',
          moduleNumber: '02',
          moduleType: 'project',
          typeLabel: 'MODUL 02 • AKSI NYATA',
          title: 'Praktik Lapangan (Nglakoni)',
          description:
            'Terapkan pemahaman dalam bentuk karya fisik atau proyek nyata setelah memahami konsep dasar.',
          status: 'locked',
          statusLabel: 'Terkunci',
          durationLabel: 'Aksi Nyata',
          prerequisiteLabel: 'Prasyarat: Selesaikan Modul 01',
          waitingLabel: 'Menunggu Modul 01 selesai',
        },
        {
          id: 'mod-init-3',
          moduleNumber: '03',
          moduleType: 'review',
          typeLabel: 'MODUL 03 • RETENSI NALAR',
          title: 'Active Recall & Evaluasi',
          description:
            'Uji ingatan jangka panjang melalui kuis nalar Sokratis. Terbuka setelah Aksi Nyata terverifikasi.',
          status: 'locked',
          statusLabel: 'Terkunci',
          durationLabel: 'Kuis Kilat',
          prerequisiteLabel: 'Prasyarat: Selesaikan Modul 02',
          waitingLabel: 'Menunggu Modul 02 selesai',
        },
      ],
    },
    backlog: [],
    mindfulQuote: {
      text: '“Ilmu iku kelakone kanthi laku — Pemahaman mendalam tidak lahir dari menimbun bacaan, melainkan dari mengeksekusi aksi nyata terkecil.”',
      consistencyLabel: 'Konsistensi: Mulai Hari Ini',
    },
  };
}
