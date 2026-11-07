import { AiGateway } from '@/lib/ai/gateway';
import type { MissionCategory } from './categories';
import { getCategoryContext } from './categories';

const MOTIVATION_SYSTEM_PROMPT = `Anda adalah Pamong Sokratis Hermes dari Nomadic Compass.
Tugas: Berikan 1-2 kalimat motivasi bijak, empatik, dan berorientasi fokus nyata untuk pembelajar.
Keluarkan HANYA teks kalimat motivasinya saja, tanpa tanda petik, tanpa pembukaan, tanpa markdown.`;

const FALLBACK_MOTIVATIONS: Record<MissionCategory, string> = {
  reminder:
    'Tepat waktu adalah bentuk penghargaan tertinggi pada diri sendiri dan orang lain. Siapkan poin inti Anda dengan tenang; kelancaran akan mengikuti.',
  action:
    'Satu baris kode atau tindakan nyata bernilai seribu kali lebih berharga daripada berjam-jam sekadar memikirkan teori. Mulailah dari langkah pertama!',
  study:
    'Fokus mendalam selama 45 menit tanpa distraksi jauh lebih bermakna daripada belajar berjam-jam sambil terdistraksi. Selami pemahamannya.',
};

export async function generateContextualMotivation(
  missionTitle: string,
  category: MissionCategory,
  notes?: string
): Promise<string> {
  try {
    const gateway = new AiGateway();

    const categoryContext = getCategoryContext(category);

    const prompt = `Anda adalah Hermes, Pamong Sokratis dari Nomadic Compass.
Tugas Anda: Berikan 1-2 kalimat pesan motivasi bijak, empatik, dan berorientasi pada fokus nyata (BUKAN kalimat klise motivasi kosong) untuk pembelajar yang akan menjalankan misi berikut:

Judul Misi: "${missionTitle}"
Kategori Misi: ${categoryContext}
Catatan Pengguna: "${notes || '-'}"

Ketentuan:
1. Tulis dalam Bahasa Indonesia yang hangat, berwawasan, dan menyemangati.
2. Maksimal 2 kalimat padat.
3. Fokuskan pada ketenangan pikiran, memulai dari langkah kecil, dan konsistensi.

Keluarkan HANYA teks kalimat motivasinya saja, tanpa tanda petik pembuka/penutup, tanpa pembukaan ("Tentu"), tanpa markdown.`;

    const aiResponse = await gateway.chat({
      messages: [
        { role: 'system', content: MOTIVATION_SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
      maxTokens: 250,
      temperature: 0.3,
      timeoutMs: 15_000,
      preferredProvider: 'groq',
    });

    if (aiResponse.content && aiResponse.content.trim().length > 10) {
      return aiResponse.content.trim().replace(/^["']|["']$/g, '');
    }
  } catch (error) {
    console.warn('[mission-mentor] Motivation generation fallback:', error);
  }

  return FALLBACK_MOTIVATIONS[category];
}