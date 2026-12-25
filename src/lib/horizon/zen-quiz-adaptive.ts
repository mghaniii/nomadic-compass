/**
 * Sinyal adaptif Zen Focus Quiz.
 *
 * Sumber: module_evaluations.result / deep_result yang sudah dihasilkan alur
 * Sokratis. Sengaja TIDAK menyalin dialogue_history mentah ke prompt kuis —
 * hanya sinyal terstruktur yang dibatasi panjangnya.
 */
export interface AdaptiveQuizSignals {
  coveredSubtopics: string[];
  criticalMisconception: boolean;
  sentimentState: string | null;
}

const MAX_SUBTOPICS = 12;
const MAX_LABEL_CHARS = 120;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function sanitizeSignalLabel(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL_CHARS);
}

export function extractAdaptiveSignals(
  result: unknown,
  deepResult?: unknown
): AdaptiveQuizSignals {
  const evalResult = record(result);
  const deep = record(deepResult);

  const rawCovered = Array.isArray(evalResult.covered_subtopics)
    ? evalResult.covered_subtopics
    : Array.isArray(deep.covered_subtopics)
    ? deep.covered_subtopics
    : [];
  const coveredSubtopics = Array.from(
    new Set(
      rawCovered
        .map((s) => sanitizeSignalLabel(s))
        .filter((s) => s.length > 0)
    )
  ).slice(0, MAX_SUBTOPICS);

  const rawCritical =
    typeof deep.critical_misconception === 'boolean'
      ? deep.critical_misconception
      : typeof evalResult.critical_misconception === 'boolean'
      ? evalResult.critical_misconception
      : false;

  const sentimentObj = record(evalResult.sentiment);
  const sentimentState =
    sanitizeSignalLabel(sentimentObj.state) || null;

  return {
    coveredSubtopics,
    criticalMisconception: rawCritical,
    sentimentState,
  };
}

/**
 * Mengurutkan subtopik prioritas:
 * - belum tercakup percakapan lebih diprioritaskan;
 * - retensi rendah (memory fog) lebih diprioritaskan;
 * - subtopik yang belum pernah diuji mendapat bobot sedang.
 */
export function rankFocusSubtopics(input: {
  subtopics: string[];
  signals: AdaptiveQuizSignals;
  retentionBySubtopic?: Record<string, number>;
}): string[] {
  const { subtopics, signals, retentionBySubtopic = {} } = input;
  const covered = new Set(
    signals.coveredSubtopics.map((s) => s.toLowerCase())
  );
  const unique: string[] = [];
  for (const raw of subtopics) {
    const clean = sanitizeSignalLabel(raw);
    if (!clean) continue;
    if (!unique.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      unique.push(clean);
    }
  }

  const scored = unique.map((subtopic, index) => {
    let score = 0;
    if (!covered.has(subtopic.toLowerCase())) score += 0.4;
    const retention = retentionBySubtopic[subtopic.toLowerCase()];
    if (typeof retention === 'number' && Number.isFinite(retention)) {
      score += (1 - Math.max(0, Math.min(1, retention))) * 0.3;
    } else {
      score += 0.2;
    }
    if (signals.criticalMisconception) score += 0.05;
    if (signals.sentimentState === 'Stuck' || signals.sentimentState === 'Overwhelmed') {
      score += 0.05;
    }
    return { subtopic, score, index };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.index - b.index;
  });
  return scored.map((s) => s.subtopic);
}

/**
 * Blok prompt adaptif yang dibatasi & disanitasi. Semua nilai berasal dari
 * data kurikulum / sinyal terstruktur, bukan chat mentah.
 */
export function buildAdaptivePromptBlock(input: {
  topicTitle: string;
  subtopics: string[];
  signals: AdaptiveQuizSignals;
  focusSubtopics: string[];
}): string {
  const topicTitle = sanitizeSignalLabel(input.topicTitle) || 'Topik aktif';
  const subtopics = input.subtopics
    .map(sanitizeSignalLabel)
    .filter(Boolean)
    .slice(0, 8);
  const focus = input.focusSubtopics
    .map(sanitizeSignalLabel)
    .filter(Boolean)
    .slice(0, 4);
  const covered = input.signals.coveredSubtopics.slice(0, 8);

  const lines: string[] = [
    `Topik: "${topicTitle}"`,
    'Daftar subtopik kurikulum:',
    ...(subtopics.length > 0
      ? subtopics.map((s, idx) => `${idx + 1}. ${s}`)
      : ['- Fokus utama topik']),
    '',
    'Prioritas subtopik untuk diuji (dari sinyal adaptif server):',
    ...(focus.length > 0
      ? focus.map((s, idx) => `${idx + 1}. ${s}`)
      : ['- Fokus utama topik']),
    `Subtopik yang sudah tercakup dalam dialog: ${
      covered.length > 0 ? covered.join('; ') : 'belum ada catatan'
    }`,
    `Miskonsepsi kritis terdeteksi: ${
      input.signals.criticalMisconception ? 'YA' : 'tidak'
    }`,
    `Kondisi belajar terakhir: ${
      input.signals.sentimentState ?? 'tidak diketahui'
    }`,
    '',
    'ARAH ADAPTIF:',
    '- Utamakan subtopik prioritas di atas; jangan mengulang konsep yang sudah dikuasai tanpa variasi.',
    '- Jika miskonsepsi kritis YA, buat minimal 1 MCQ yang menguji jebakan/edge case tersebut.',
    '- Jika kondisi Stuck/Overwhelmed, mulai dari soal konsep inti yang lebih jernih sebelum soal sulit.',
  ];
  return lines.join('\n');
}
