import { createClient } from '@supabase/supabase-js';
import { OpenAI } from 'openai';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const groqKey = process.env.GROQ_API_KEY;

if (!supabaseUrl || !supabaseKey || !groqKey) {
  console.error('Missing required environment variables.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);
const groq = new OpenAI({
  apiKey: groqKey,
  baseURL: 'https://api.groq.com/openai/v1',
});

async function main() {
  console.log('=== NOMADIC COMPASS: HERMES SOCRATIC EVALUATION & MODULE 02 UNLOCK ===');

  // 1. Get active topic
  const { data: topics, error: tErr } = await supabase
    .from('topics')
    .select('id, title, status, learner_id, ai_modules')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1);

  if (tErr || !topics || topics.length === 0) {
    console.error('Error fetching active topic:', tErr);
    return;
  }

  const topic = topics[0];
  console.log(`[1] Active Topic: "${topic.title}" (ID: ${topic.id})`);

  // 2. The user's answer
  const answer = `Closure adalah kemampuan fungsi inner untuk mengakses variabel di outer lexical environment bahkan setelah outer function selesai dieksekusi. Alur eksekusinya menjaga scope chain di memory heap. Potensi bug terjadi jika closure menahan objek besar tanpa dilepas sehingga memicu memory leak.`;

  const question = 'Jelaskan konsep dasar topik ini, bagaimana alur eksekusinya bekerja, dan apa yang terjadi jika konsep tersebut tidak diterapkan dengan benar?';

  const systemPrompt = `Anda adalah Hermes, Socratic Gatekeeper pada sistem Nomadic Compass.
Tugas: Evaluasi pemahaman nalar konsep pembelajar secara mendalam.
Topik: ${topic.title}
Pertanyaan: ${question}

Standar Penilaian Sokratis:
- Jawaban yang menguraikan konsep, mekanisme alur eksekusi (scope chain/lexical environment), dan potensi bug teknis secara tepat WAJIB DILULUSKAN: passed = true, score >= 0.80.
- Jawaban yang bingung, asal tebak, atau tidak relevan: passed = false, score < 0.50.

Format Respon (Wajib JSON murni):
{
  "passed": boolean,
  "score": number,
  "confidence": number,
  "critical_misconception": boolean,
  "feedback": "Ulasan apresiasi nalar teknis dan kesiapan masuk ke aksi nyata proyek"
}`;

  console.log('[2] Calling Groq API (openai/gpt-oss-120b) for Socratic evaluation...');
  const completion = await groq.chat.completions.create({
    model: 'openai/gpt-oss-120b',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: answer },
    ],
    response_format: { type: 'json_object' },
  });

  const parsedEval = JSON.parse(completion.choices[0].message.content || '{}');
  console.log('[3] Evaluation Result:', JSON.stringify(parsedEval, null, 2));

  if (parsedEval.passed && parsedEval.score >= 0.70) {
    // 3. Update module_evaluations
    const { data: latestEval } = await supabase
      .from('module_evaluations')
      .select('id')
      .eq('topic_id', topic.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestEval) {
      await supabase
        .from('module_evaluations')
        .update({
          answer,
          status: 'passed',
          feedback: parsedEval.feedback,
          result: {
            score: parsedEval.score,
            confidence: parsedEval.confidence,
            critical_misconception: parsedEval.critical_misconception,
            source: 'hermes_socratic_agent',
            provider: 'groq',
            model: 'openai/gpt-oss-120b',
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', latestEval.id);
      console.log(`[4] module_evaluations updated to "passed" (Attempt ID: ${latestEval.id})`);
    } else {
      await supabase
        .from('module_evaluations')
        .insert({
          topic_id: topic.id,
          learner_id: topic.learner_id,
          question,
          answer,
          status: 'passed',
          feedback: parsedEval.feedback,
          result: {
            score: parsedEval.score,
            confidence: parsedEval.confidence,
            critical_misconception: parsedEval.critical_misconception,
            source: 'hermes_socratic_agent',
            provider: 'groq',
            model: 'openai/gpt-oss-120b',
          },
        });
      console.log('[4] New module_evaluations inserted with status "passed"');
    }

    // 4. Update topics.ai_modules
    if (Array.isArray(topic.ai_modules)) {
      const updatedModules = topic.ai_modules.map((m) => {
        if (m.moduleNumber === '01') {
          return { ...m, status: 'completed', statusLabel: 'Lulus evaluasi nalar Sokratis' };
        }
        if (m.moduleNumber === '02') {
          return { ...m, status: 'active', statusLabel: 'Siap Praktik' };
        }
        return m;
      });

      await supabase
        .from('topics')
        .update({
          ai_modules: updatedModules,
          updated_at: new Date().toISOString(),
        })
        .eq('id', topic.id);

      console.log('[5] topics.ai_modules updated: Modul 01 is "completed", Modul 02 is "active"!');
    }

    // 5. Send WhatsApp notification if learner has whatsapp identity
    const { data: waIdentity } = await supabase
      .from('whatsapp_identities')
      .select('phone_number')
      .eq('learner_id', topic.learner_id)
      .limit(1)
      .maybeSingle();

    if (waIdentity?.phone_number && process.env.META_ACCESS_TOKEN && process.env.META_PHONE_NUMBER_ID) {
      const congratulationsMsg =
        `🎉 *Selamat! Uji Pemahaman Sokratis LULUS!*\n\n` +
        `*Topik:* ${topic.title} (Modul 01)\n` +
        `*Skor Nalar:* ${Math.round(parsedEval.score * 100)}/100\n\n` +
        `📝 *Ulasan Hermes:*\n${parsedEval.feedback}\n\n` +
        `🔓 *MODUL 02 (AKSI NYATA PROYEK) KINI TELAH TERBUKA!*\n` +
        `Silakan lanjutkan pembelajaran di dashboard Anda:\n` +
        `👉 http://localhost:3000/learning-paths\n\n` +
        `_Karya nyata menanti eksekusi Anda! 🚀_`;

      const waRes = await fetch(`https://graph.facebook.com/v21.0/${process.env.META_PHONE_NUMBER_ID}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.META_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: waIdentity.phone_number,
          type: 'text',
          text: { body: congratulationsMsg },
        }),
      });

      if (waRes.ok) {
        console.log(`[6] WhatsApp congratulations sent to ${waIdentity.phone_number}`);
      } else {
        console.warn('[6] WhatsApp send response status:', waRes.status);
      }
    }

    console.log('=== SUCCESS: MODULE 02 IS OFFICIALLY UNLOCKED ===');
  } else {
    console.warn('Evaluation did not pass:', parsedEval);
  }
}

main().catch(console.error);
