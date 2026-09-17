import { aiGateway } from './gateway';
import type { EmotionalFrictionState } from '@/lib/horizon/types';
import { evaluateCircadianSchedule, type LearnerCircadianProfile } from '@/lib/horizon/circadian-guard';

export interface HermesEthicalInput {
  topicTitle: string;
  screenTimeMinutes?: number;
  localTimeFormatted?: string;
  isQuietHoursWindow?: boolean;
  dndStart?: string;
  dndEnd?: string;
  latestReflectionNotes?: string;
  frictionState?: EmotionalFrictionState | null;
  learnerProfile?: LearnerCircadianProfile | null;
  targetDate?: Date;
}

export interface HermesEthicalDecision {
  shouldHold: boolean;
  status: 'active' | 'quiet_hours' | 'fatigued_hold';
  ethicalReasoning: string;
  restRecommendation: string;
  actionAdvice: string;
  providerUsed: string;
}

/**
 * Invokes the Nous Research Hermes Pamong Socratic Agent to perform
 * autonomous ethical circadian evaluation before challenging the learner.
 * Fail-Closed & Graceful Degradation: Defaults to deterministic circadian guard on timeout or network error.
 */
export async function evaluateHermesEthicalDecision(
  input: HermesEthicalInput
): Promise<HermesEthicalDecision> {
  // 1. Initial fast local evaluation (baseline rule)
  const localEval = evaluateCircadianSchedule(input.learnerProfile, input.frictionState, input.targetDate);

  // If local evaluation states it's normal active daylight learning, verify whether high screen time warrants a pause
  const screenTime = input.screenTimeMinutes ?? 0;
  const isHighScreenTime = screenTime >= 120;
  const mustHold = !localEval.canDispatchSocratic || isHighScreenTime;

  if (!mustHold) {
    return {
      shouldHold: false,
      status: 'active',
      ethicalReasoning: 'Kondisi energi mental pembelajar stabil dan berada di dalam jam aktif sirkadian.',
      restRecommendation: 'Lanjutkan penalaran Sokratis secara bertahap dan berkesadaran.',
      actionAdvice: 'Pertahankan fokus bernalar tanpa tergesa-gesa.',
      providerUsed: 'hermes-local-fastpath',
    };
  }

  // 2. Invoke Nous Research Hermes Persona to formulate empathetic rest reasoning
  const promptContext = `[Konteks Pembelajar Nomadic Compass]
- Topik Belajar: "${input.topicTitle}"
- Jam Lokal Pembelajar: ${input.localTimeFormatted || localEval.localTimeFormatted} WIB
- Jendela Jam Tenang (DND): ${input.dndStart || localEval.dndWindow.start} - ${input.dndEnd || localEval.dndWindow.end}
- Status Jam Tenang: ${localEval.isQuietHours ? 'AKTIF (Waktu Istirahat Biologis)' : 'Tidak Aktif'}
- Akumulasi Waktu Layar Hari Ini: ${screenTime} Menit (${isHighScreenTime ? 'Tinggi - Perlu Jeda' : 'Normal'})
- Status Gesekan Emosi / Refleksi Terakhir: "${input.frictionState || 'Normal'}"
- Catatan Refleksi Terakhir: "${input.latestReflectionNotes || '-'}"

Tugas Anda sebagai Pamong Sokratis Hermes:
Evaluasi secara etis mengapa kuis penalaran Sokratis ini harus ditahan (hold) demi melindungi kesehatan biologis dan kejernihan akal pembelajar.
Susun pesan rekomendasi istirahat yang empatik, berwawasan, dan menenangkan hati (BUKAN klise motivasi kosong, DILARANG menggunakan karakter emoji apapun).

Kembalikan HANYA JSON valid:
{
  "ethicalReasoning": "1-2 kalimat penalaran filosofis mengapa kuis ditahan saat ini",
  "restRecommendation": "1-2 kalimat pesan penenangan bijak dari Pamong Hermes",
  "actionAdvice": "1 kalimat anjuran aksi fisik relaksasi (misal: aturan 20-20-20 tatap 6 meter, atau tidur cukup)"
}`;

  try {
    const aiResponse = await aiGateway.chat({
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah Pamong Sokratis Hermes (Nous Research Agent) beretika tinggi. Balas HANYA dengan JSON valid sesuai skema yang diminta, dalam Bahasa Indonesia elegan, dan DILARANG MENGGUNAKAN EMOJI.',
        },
        { role: 'user', content: promptContext },
      ],
      maxTokens: 350,
      temperature: 0.2,
      timeoutMs: 3500, // Strict 3.5s SLA to keep WhatsApp ACK fast
      preferredProvider: 'groq',
    });

    if (aiResponse.content) {
      const cleaned = aiResponse.content.replace(/```json\n?|```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed.ethicalReasoning && parsed.restRecommendation) {
        return {
          shouldHold: true,
          status: localEval.isQuietHours ? 'quiet_hours' : 'fatigued_hold',
          ethicalReasoning: parsed.ethicalReasoning.replace(/[\u{1F300}-\u{1F9FF}]/u, ''),
          restRecommendation: parsed.restRecommendation.replace(/[\u{1F300}-\u{1F9FF}]/u, ''),
          actionAdvice: (parsed.actionAdvice || 'Lakukan istirahat sejenak untuk memulihkan otot mata dan pikiran.').replace(/[\u{1F300}-\u{1F9FF}]/u, ''),
          providerUsed: aiResponse.provider || 'nous-hermes-gateway',
        };
      }
    }
  } catch (err) {
    console.warn('[hermes-circadian-evaluator] Fallback to deterministic guard:', err);
  }

  // 3. Graceful Fallback (Deterministic Fail-Closed)
  return {
    shouldHold: true,
    status: localEval.status === 'quiet_hours' ? 'quiet_hours' : 'fatigued_hold',
    ethicalReasoning: localEval.reason,
    restRecommendation: localEval.isQuietHours
      ? 'Berhentilah sejenak dari layar gawai. Nalar dan pemahamanmu akan diasah jauh lebih tajam esok pagi setelah tidur yang cukup.'
      : 'Istirahatkan sejenak pandanganmu. Belajar adalah perjalanan panjang yang membutuhkan jeda sadar berkala.',
    actionAdvice: localEval.isQuietHours
      ? 'Tutup laptop atau ponsel Anda, dan bersiaplah untuk beristirahat malam.'
      : 'Aturan 20-20-20: Tatap objek sejauh 6 meter selama 20 detik.',
    providerUsed: 'circadian-guard-fallback',
  };
}
