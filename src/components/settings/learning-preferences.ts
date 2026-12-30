export const TAG_KEY = 'nomadic-compass:learning-tags';
export const TEMPLATE_KEY = 'nomadic-compass:learning-templates';

const DEFAULT_TAGS = [
  'Self-Directed Learning',
  'Heutagogy',
  'Active Recall',
  'Spaced Repetition',
  'Tri-Nga',
];

export interface LearningTemplate {
  id: string;
  name: string;
  content: string;
  category: 'recall' | 'reflection' | 'nglakoni' | 'custom';
}

const DEFAULT_TEMPLATES: LearningTemplate[] = [
  {
    id: 'default-socratic',
    name: 'Uji Pemahaman Sokratis',
    content:
      'Uji pemahaman saya tentang materi ini. Ajukan satu pertanyaan Sokratis setiap kali saya selesai menjawab.',
    category: 'recall',
  },
  {
    id: 'default-analogy',
    name: 'Jelaskan dengan Analogi',
    content:
      'Jelaskan konsep ini dengan analogi sederhana dari kehidupan sehari-hari.',
    category: 'recall',
  },
  {
    id: 'default-reflection',
    name: 'Refleksi Harian',
    content:
      'Bantu saya mengingat apa yang saya pahami hari ini, apa yang masih membingungkan, dan satu langkah kecil untuk besok.',
    category: 'reflection',
  },
  {
    id: 'default-nglakoni',
    name: 'Ide Aksi Nyata',
    content:
      'Berikan satu ide aksi nyata (Nglakoni) untuk menguji pemahaman saya tentang topik ini.',
    category: 'nglakoni',
  },
];

export function saveList(
  key: typeof TAG_KEY | typeof TEMPLATE_KEY,
  list: string[] | LearningTemplate[]
) {
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

function readList<T>(
  key: string,
  fallback: T[],
  valid: (item: T) => boolean
): T[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    if (Array.isArray(value) && value.every(valid)) return value;
  } catch {
    // Storage can be unavailable or contain invalid JSON.
  }
  return fallback;
}

export function loadTags() {
  return readList(TAG_KEY, DEFAULT_TAGS, (tag) => typeof tag === 'string');
}

export function loadTemplates() {
  return readList(
    TEMPLATE_KEY,
    DEFAULT_TEMPLATES,
    (item) =>
      typeof item?.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.content === 'string' &&
      ['recall', 'reflection', 'nglakoni', 'custom'].includes(item.category)
  );
}
