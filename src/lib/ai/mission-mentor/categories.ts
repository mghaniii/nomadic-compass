export type MissionCategory = 'study' | 'action' | 'reminder';

export const MISSION_CATEGORIES: Record<MissionCategory, {
  label: string;
  icon: string;
  description: string;
  contextForPrompt: string;
}> = {
  study: {
    label: 'Belajar',
    icon: 'BookOpen',
    description: 'Konsep, Sokratis, dan Active Recall',
    contextForPrompt: 'misi belajar mandiri (sintesis konsep, eksplorasi teori, atau retensi ingatan)',
  },
  action: {
    label: 'Bertindak',
    icon: 'Zap',
    description: 'Aksi Nyata & Karya Proyek Fisik',
    contextForPrompt: 'misi aksi nyata / proyek fisik (misal: koding modul, membuat sketsa, implementasi langsung)',
  },
  reminder: {
    label: 'Pengingat',
    icon: 'BellRing',
    description: 'Agenda Fleksibel & Tugas Kuliah',
    contextForPrompt: 'agenda atau janji temu lapangan penting (misal: bimbingan dosen, tenggat tugas kuliah, konsultasi proyek)',
  },
};

export function getCategoryContext(category: MissionCategory): string {
  return MISSION_CATEGORIES[category].contextForPrompt;
}

export function getCategoryLabel(category: MissionCategory): string {
  return MISSION_CATEGORIES[category].label;
}

export function getCategoryIcon(category: MissionCategory): string {
  return MISSION_CATEGORIES[category].icon;
}

export function getCategoryDescription(category: MissionCategory): string {
  return MISSION_CATEGORIES[category].description;
}