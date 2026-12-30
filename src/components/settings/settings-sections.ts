import {
  FileText,
  LayoutGrid,
  Palette,
  ShieldCheck,
  Tag,
  User,
} from 'lucide-react';
import { WhatsAppIcon } from './whatsapp-icon';

export const SECTION_META = {
  overview: {
    label: 'Ringkasan',
    icon: LayoutGrid,
    description: 'Akun dan ruang kerja',
    keywords: 'pengaturan',
  },
  profile: {
    label: 'Profil Saya',
    icon: User,
    description: 'Identitas, target, dan jadwal belajar',
    keywords: 'nama email ritme sirkadian waktu zona dnd tidur persona',
  },
  security: {
    label: 'Login & Keamanan',
    icon: ShieldCheck,
    description: 'Kata sandi dan sesi aktif',
    keywords: 'password perangkat keluar',
  },
  appearance: {
    label: 'Tampilan',
    icon: Palette,
    description: 'Tema dan mode tampilan',
    keywords: 'terang gelap warna aksen dark light ikuti sistem gerakan kompak nyaman kepadatan cloud sinkronisasi',
  },
  whatsapp: {
    label: 'WhatsApp',
    icon: WhatsAppIcon,
    description: 'Pengingat belajar',
    keywords: 'nomor telepon wa notifikasi',
  },
  templates: {
    label: 'Templat Belajar',
    icon: FileText,
    description: 'Prompt untuk Dialog Sokratis',
    keywords: 'template tempat salin',
  },
  fields: {
    label: 'Tag Belajar',
    icon: Tag,
    description: 'Topik fokus untuk Hermes',
    keywords: 'label preferensi',
  },
};

export type SettingsSection = keyof typeof SECTION_META;
export const SETTINGS_SECTIONS = Object.keys(SECTION_META) as SettingsSection[];

export function resolveSection(raw: string | null): SettingsSection {
  if (raw === 'tags' || raw === 'custom-fields') return 'fields';
  return SETTINGS_SECTIONS.find((id) => id === raw) ?? 'overview';
}

export function searchSections(query: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return SETTINGS_SECTIONS.filter((id) => {
    const { label, description, keywords } = SECTION_META[id];
    const text = [label, description, keywords].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
