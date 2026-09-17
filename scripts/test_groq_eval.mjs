import { OpenAI } from 'openai';

const client = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: 'https://api.groq.com/openai/v1',
});

async function main() {
  const systemPrompt = `Anda adalah Hermes, Socratic Gatekeeper pada sistem Nomadic Compass.
Tugas: Evaluasi pemahaman nalar konsep pembelajar secara mendalam.
Topik: JavaScript Dasar
Pertanyaan: Jelaskan konsep dasar topik ini, bagaimana alur eksekusinya bekerja, dan apa potensi bug jika salah diterapkan?

Standar Penilaian:
- Jika jawaban menunjukkan penalaran konsep yang jelas dan alur eksekusinya tepat: passed: true, score >= 0.70.
- Jika tebakan atau bingung: passed: false, score < 0.50.

Format JSON:
{
  "passed": boolean,
  "score": number,
  "confidence": number,
  "critical_misconception": boolean,
  "feedback": string
}`;

  const userMsg = 'Closure adalah kemampuan fungsi inner untuk mengakses variabel di outer lexical environment bahkan setelah outer function selesai dieksekusi. Alur eksekusinya menjaga scope chain di memory heap. Potensi bug terjadi jika closure menahan objek besar tanpa dilepas sehingga memicu memory leak.';

  const res = await client.chat.completions.create({
    model: 'openai/gpt-oss-120b',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMsg }
    ],
    response_format: { type: 'json_object' }
  });

  console.log('REAL EVALUATION RESULT:', res.choices[0].message.content);
}

main().catch(console.error);
