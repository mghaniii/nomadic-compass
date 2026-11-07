import type { MissionCategory } from './categories';

export interface ComposeWhatsAppMessageOptions {
  missionTitle: string;
  category: MissionCategory;
  focusMinutes: number;
  notes?: string;
  motivation: string;
  dueAt?: string | null;
}

export function composeWhatsAppMessage(options: ComposeWhatsAppMessageOptions): string {
  const { missionTitle, category, focusMinutes, notes, motivation, dueAt } = options;

  let headerLabel = 'Misi Aksi Nyata (Nglakoni)';
  let actionCallout = 'Selesaikan karya fisik Anda dan unggah buktinya di Workspace Nglakoni untuk verifikasi AI!';

  if (category === 'reminder') {
    headerLabel = 'Pengingat Agenda & Tugas Personal';
    actionCallout = 'Semoga agenda Anda berjalan lancar! Anda dapat mencatat refleksinya nanti setelah selesai.';
  } else if (category === 'study') {
    headerLabel = 'Misi Pendalaman Konsep';
    actionCallout = 'Buka dialog Sokratis di Web Dashboard untuk berdiskusi bersama Pamong Hermes!';
  }

  let scheduleStr = '';
  if (dueAt) {
    const d = new Date(dueAt);
    scheduleStr = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (d.getHours() !== 0 || d.getMinutes() !== 0) {
      scheduleStr += ` pukul ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })} WIB`;
    }
  }

  const parts = [
    `*HERMES — ${headerLabel}*`,
    '',
    `Halo Pembelajar! Pengingat untuk agenda Anda:`,
    `*Target:* ${missionTitle}`,
  ];

  if (scheduleStr) {
    parts.push(`*Jadwal Target:* ${scheduleStr}`);
  }

  if (category !== 'reminder' && focusMinutes > 0) {
    parts.push(`*Durasi Fokus:* ${focusMinutes} Menit`);
  }

  if (notes?.trim()) {
    parts.push(`*Panduan:* ${notes.trim()}`);
  }

  parts.push('');
  parts.push(`*Pesan Semangat Pamong Hermes:*`);
  parts.push(`"${motivation}"`);
  parts.push('');
  parts.push(actionCallout);

  return parts.join('\n');
}