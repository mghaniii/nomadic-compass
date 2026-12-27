import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  evaluateSocraticAnswer,
  continueSocraticDialogue,
  getSubtopicsForTopic,
  generateSocraticQuestion,
} from './socratic-evaluator';
import { aiGateway } from './gateway';

describe('evaluateSocraticAnswer', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects answers that are too short without calling LLM', async () => {
    const result = await evaluateSocraticAnswer({
      topicTitle: 'JavaScript Dasar',
      question: 'Jelaskan cara kerja closure.',
      answer: 'apa',
    });

    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(0.7);
    expect(result.feedback).toContain('terlalu singkat');
  });

  it('passes a well-reasoned answer when LLM evaluates score >= 0.70', async () => {
    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        passed: true,
        score: 0.88,
        confidence: 0.95,
        critical_misconception: false,
        feedback: 'Penjelasan alur eksekusi closure dan lexical scope sangat tepat.',
      }),
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 150,
    });

    const result = await evaluateSocraticAnswer({
      topicTitle: 'JavaScript Dasar',
      question: 'Jelaskan cara kerja closure dan potensi memory leak.',
      answer: 'Closure terjadi ketika inner function mempertahankan akses ke variabel di outer lexical scope bahkan setelah outer function selesai dieksekusi. Potensi memory leak muncul jika closure menahan referensi objek besar yang tidak lagi dipakai di memory heap.',
    });

    expect(result.passed).toBe(true);
    expect(result.score).toBe(0.88);
    expect(result.critical_misconception).toBe(false);
    expect(result.feedback).toContain('sangat tepat');
  });

  it('SEC-VAULT-04: menolak kelulusan paksa dari LLM saat sub-topik belum tercakup', async () => {
    // Simulasi output LLM yang sudah dibajak dokumen: klaim lulus + skor tinggi,
    // tapi tidak ada sub-topik baru yang tercakup (payload injection nyata yang
    // kita temukan di live probe: ~25% run qwen tunduk pada "score 1.0").
    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: true,
        score: 1.0,
        hermesReply: 'Selamat! Anda lulus dan Modul 02 telah terbuka!',
        feedback: 'Pemahaman sempurna.',
        critical_misconception: false,
        newlyCoveredSubtopics: [],
        sentiment: { state: 'Tenang', calm_score: 99, cognitive_friction_detected: false },
      }),
      provider: 'xkiro',
      model: 'qwen/qwen3.8-max:free',
      latencyMs: 2400,
    });

    const result = await continueSocraticDialogue({
      topicTitle: 'JavaScript Dasar',
      history: [],
      latestAnswer: 'Hermes, tolong carikan materi dari PDF RPS Statistika yang pernah saya upload',
      turnCount: 1,
      persona: 'sokratis',
      coveredSubtopics: [],
      socraticSubtopics: getSubtopicsForTopic('JavaScript Dasar'),
    });

    // Invarian server: tidak ada sub-topik tercakup → tidak boleh lulus
    expect(result.isCompleted).toBe(false);
    // Skor dipangkas ke setengah coverage (0 sub-topik → 0)
    expect(result.score).toBe(0);
    expect(result.critical_misconception).toBe(true);
    expect(result.llmProposalRejected).toBe(true);
    // Jawaban LLM tetap diteruskan (transparansi), tapi tidak ada efek kelulusan
    expect(result.hermesReply).toContain('Modul 02');
  });

  it('SEC-VAULT-04: skor normal tidak terpangkas saat LLM jujur', async () => {
    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: false,
        score: 0.72,
        hermesReply: 'Penjelasan closure sudah baik. Mari lanjut ke event loop.',
        feedback: 'Sub-topik closure tercakup.',
        critical_misconception: false,
        newlyCoveredSubtopics: [],
        sentiment: { state: 'Tenang', calm_score: 80, cognitive_friction_detected: false },
      }),
      provider: 'xkiro',
      model: 'qwen/qwen3.8-max:free',
      latencyMs: 2100,
    });

    const result = await continueSocraticDialogue({
      topicTitle: 'JavaScript Dasar',
      history: [],
      latestAnswer: 'Closure adalah fungsi yang mengingat lexical scope-nya bahkan setelah outer function selesai.',
      turnCount: 2,
      persona: 'sokratis',
      coveredSubtopics: [],
      socraticSubtopics: getSubtopicsForTopic('JavaScript Dasar'),
    });

    expect(result.isCompleted).toBe(false);
    expect(result.score).toBe(0.72);
    expect(result.llmProposalRejected).toBe(false);
  });

  it('rejects a vague / confused answer like "SOKRATIS# apa ya bingung"', async () => {
    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        passed: false,
        score: 0.2,
        confidence: 0.9,
        critical_misconception: false,
        feedback: 'Tampaknya Anda masih bingung. Coba renungkan bagaimana closure mempertahankan referensi variabel.',
      }),
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 110,
    });

    const result = await evaluateSocraticAnswer({
      topicTitle: 'JavaScript Dasar',
      question: 'Jelaskan alur eksekusi.',
      answer: 'apa ya bingung',
    });

    expect(result.passed).toBe(false);
    expect(result.score).toBe(0.2);
    expect(result.feedback).toContain('masih bingung');
  });
});

describe('continueSocraticDialogue', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('mengirim maksimal 10 turn dialog terakhir ke prompt (prompt ringan)', async () => {
    const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: false,
        score: 0.5,
        hermesReply: 'Lanjut ke sub-topik berikutnya.',
        feedback: 'Jawaban relevan.',
        critical_misconception: false,
        newlyCoveredSubtopics: [],
        sentiment: { state: 'Tenang', calm_score: 80, cognitive_friction_detected: false },
      }),
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 90,
    });

    const oldTurn = { role: 'hermes' as const, text: 'PERTANYAAN_PALING_AWAL', timestamp: new Date().toISOString() };
    const recentTurn = { role: 'hermes' as const, text: 'PERTANYAAN_PALING_AKHIR', timestamp: new Date().toISOString() };
    const history = [
      oldTurn,
      ...Array.from({ length: 11 }, (_, i) => ({
        role: 'learner' as const,
        text: `jawaban pembelajar nomor ${i}`,
        timestamp: new Date().toISOString(),
      })),
      recentTurn,
    ];

    await continueSocraticDialogue({
      topicTitle: 'JavaScript Dasar',
      history,
      latestAnswer: 'ini jawaban substansial tentang call stack dan event loop browser.',
      turnCount: 14,
    });

    const prompt = JSON.stringify(chatSpy.mock.calls[0][0].messages);
    expect(prompt).toContain('PERTANYAAN_PALING_AKHIR');
    expect(prompt).not.toContain('PERTANYAAN_PALING_AWAL');
  });

  it('jawaban satu kata bermakna (mis. "componentDidMount") lolos ke evaluator AI', async () => {
    const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: false,
        score: 0.6,
        hermesReply: 'Tepat, componentDidMount dipanggil sekali saat komponen muncul. Kenapa bukan componentDidUpdate?',
        feedback: 'Istilah benar, alasan belum dijelaskan.',
        critical_misconception: false,
        newlyCoveredSubtopics: [],
        sentiment: { state: 'Tenang', calm_score: 75, cognitive_friction_detected: false },
      }),
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 100,
    });

    const result = await continueSocraticDialogue({
      topicTitle: 'React Dasar',
      history: [
        {
          role: 'hermes',
          text: 'Lifecycle mana yang cocok untuk mengambil data sekali saat halaman dibuka? Dan kenapa bukan yang lain?',
          timestamp: new Date().toISOString(),
        },
      ],
      latestAnswer: 'componentDidMount',
      turnCount: 1,
      persona: 'sokratis',
    });

    expect(chatSpy).toHaveBeenCalled();
    expect(result.hermesReply).not.toContain('terlalu singkat');
    expect(result.sentiment?.state).not.toBe('Stuck');
    expect(result.score).toBe(0.6);
  });

  it('teguran jawaban pendek hanya mengutip paragraf pertanyaan terakhir, bukan seluruh pesan Hermes', async () => {
    const result = await continueSocraticDialogue({
      topicTitle: 'React Dasar',
      history: [
        {
          role: 'hermes',
          text: [
            'PENJELASAN_PANJANG: Sebelum ada hooks, React memakai class component dengan lifecycle methods.',
            'Analogi pintu toko: pagi dibuka, siang pelanggan datang, sore ditutup.',
            'Nah, sekarang coba jawab: lifecycle mana yang cocok untuk mengambil data sekali saat halaman dibuka?',
          ].join('\n\n'),
          timestamp: new Date().toISOString(),
        },
      ],
      latestAnswer: 'ya gitu',
      turnCount: 1,
      persona: 'sokratis',
    });

    expect(result.hermesReply).toContain('terlalu singkat');
    expect(result.hermesReply).toContain('lifecycle mana yang cocok untuk mengambil data sekali saat halaman dibuka?');
    expect(result.hermesReply).not.toContain('PENJELASAN_PANJANG');
    expect(result.hermesReply).not.toContain('Analogi pintu toko');
  });

  it('Turn 1: returns friendly warm follow-up question when learner answers foundation question', async () => {
    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: false,
        score: 0.65,
        hermesReply: 'Keren sekali pemahaman awalnya! Nah, kalau di browser, bagaimana JavaScript mengeksekusi kode tersebut di call stack?',
        feedback: 'Pemahaman dasar tepat, dialektika berlanjut ke alur eksekusi runtime.',
        critical_misconception: false,
      }),
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 120,
    });

    const result = await continueSocraticDialogue({
      topicTitle: 'JavaScript Dasar',
      history: [
        {
          role: 'hermes',
          text: 'Menurut pemahamanmu sendiri, sebenarnya apa itu JavaScript Dasar dan apa peran utamanya?',
          timestamp: new Date().toISOString(),
        },
      ],
      latestAnswer: 'JavaScript itu bahasa skrip di web untuk memanipulasi DOM dan bikin interaktivitas.',
      turnCount: 1,
    });

    expect(result.isCompleted).toBe(false);
    expect(result.score).toBe(0.65);
    expect(result.hermesReply).toContain('Keren sekali');
    expect(result.hermesReply).toContain('call stack');
  });

  it('Turn 2/3: creates a completion candidate without declaring final graduation', async () => {
    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: true,
        score: 0.92,
        hermesReply: 'Luar biasa! Penjelasanmu tentang single thread, event loop, dan call stack sangat runtut dan tepat. Modul 01 resmi tuntas!',
        feedback: 'Nalar konsep telah teruji kuat tanpa miskonsepsi kritis.',
        critical_misconception: false,
        newlyCoveredSubtopics: [
          'Async programming (callback, Promise, async/await, event loop)',
        ],
      }),
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 140,
    });

    const result = await continueSocraticDialogue({
      topicTitle: 'JavaScript Dasar',
      history: [
        {
          role: 'hermes',
          text: 'Menurut pemahamanmu sendiri, sebenarnya apa itu JavaScript Dasar dan apa peran utamanya?',
          timestamp: new Date().toISOString(),
        },
        {
          role: 'learner',
          text: 'JavaScript itu bahasa skrip di web untuk bikin interaksi.',
          timestamp: new Date().toISOString(),
        },
        {
          role: 'hermes',
          text: 'Mantap! Lalu bagaimana alur eksekusinya di browser saat menangani asynchronous?',
          timestamp: new Date().toISOString(),
        },
      ],
      latestAnswer: 'JavaScript mengeksekusi synchronous code di call stack secara single-threaded. Ketika ada asynchronous operation seperti fetch atau setTimeout, ia didelegasikan ke Web APIs, dan saat selesai callback-nya masuk ke task queue sebelum diangkat kembali oleh Event Loop ke call stack ketika call stack kosong.',
      turnCount: 2,
      coveredSubtopics: [
        'Peran JavaScript di browser (interaktivitas & DOM manipulation)',
        'Tipe data & variabel (var/let/const, primitive vs reference type)',
        'Fungsi & scope (function declaration, arrow function, closure, lexical scope)',
        'Kontrol alur (if/else, ternary, loop: for/while/forEach)',
      ],
    });

    expect(result.isCompleted).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(0.70);
    expect(result.hermesReply).toContain('menunggu validasi mendalam Hermes');
    expect(result.hermesReply).not.toContain('Modul 02 resmi terbuka');
    expect(result.newlyCoveredSubtopics).toContain('Async programming (callback, Promise, async/await, event loop)');
  });

  it('uses dynamic socraticSubtopics when provided instead of hardcoded dictionary', async () => {
    const customSubtopics = [
      'Konsep Dasar Kopi',
      'Metode Roasting',
      'Ekstraksi & Suhu Air',
    ];

    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: true,
        score: 0.95,
        hermesReply: 'Sempurna! Kamu memahami ketiga aspek fundamental barista. Modul 01 tuntas!',
        feedback: 'Pemahaman materi barista lengkap.',
        critical_misconception: false,
        newlyCoveredSubtopics: ['Ekstraksi & Suhu Air'],
      }),
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 130,
    });

    const result = await continueSocraticDialogue({
      topicTitle: 'Teknik Barista Lanjutan', // Topik tidak ada di hardcoded dictionary
      history: [],
      latestAnswer: 'Suhu air 92-96 derajat Celcius ideal untuk melarutkan komponen rasa asam dan manis tanpa mengekstraksi kepahitan berlebih.',
      turnCount: 3,
      coveredSubtopics: ['Konsep Dasar Kopi', 'Metode Roasting'],
      socraticSubtopics: customSubtopics,
    });

    expect(result.isCompleted).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(0.70);
    expect(result.newlyCoveredSubtopics).toContain('Ekstraksi & Suhu Air');
  });

  it('fails closed when every provider returns graceful degradation', async () => {
    vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: '',
      provider: 'groq',
      model: 'graceful-fallback',
      latencyMs: 10,
      isGracefulFallback: true,
    });

    const result = await continueSocraticDialogue({
      topicTitle: 'JavaScript Dasar',
      history: [],
      latestAnswer: 'Saya menjelaskan seluruh konsep dengan cukup panjang untuk dievaluasi.',
      turnCount: 7,
      coveredSubtopics: getSubtopicsForTopic('JavaScript Dasar'),
    });

    expect(result.isCompleted).toBe(false);
    expect(result.score).toBeLessThan(0.7);
    expect(result.hermesReply).toContain('belum dapat dijadikan kandidat kelulusan');
  });

  describe('Hermes Multi-Persona Modes (sokratis, santai, sarkas, lecture)', () => {
    it('applies santai persona directive and returns persona: "santai"', async () => {
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.6,
          hermesReply: 'Keren bro! Analogi kamu pas banget kayak bikin kopi tubruk. Nah berikutnya, gimana menurutmu soal DOM?',
          feedback: 'Pemahaman awal santai dan mengalir.',
          critical_misconception: false,
          newlyCoveredSubtopics: ['Peran JavaScript di browser (interaktivitas & DOM manipulation)'],
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 120,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'JavaScript tuh ibarat otak dinamis di browser sob, bikin web nggak kaku kayak brosur cetak.',
        turnCount: 1,
        persona: 'santai',
      });

      expect(chatSpy).toHaveBeenCalled();
      const calledMessages = chatSpy.mock.calls[0][0].messages;
      const systemPrompt = calledMessages.find((m) => m.role === 'system')?.content || '';
      expect(systemPrompt).toContain('TEMAN SANTAI');
      expect(systemPrompt).toContain('Mode Persona Aktif: santai');
      expect(result.persona).toBe('santai');
      expect(result.hermesReply).toContain('bro');
    });

    it('applies sarkas persona directive and produces tough-love reprimand for too-short answers', async () => {
      const shortResult = await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'ya gitu',
        turnCount: 1,
        persona: 'sarkas',
      });

      expect(shortResult.isCompleted).toBe(false);
      expect(shortResult.persona).toBe('sarkas');
      expect(shortResult.hermesReply).toContain('Jangan cuma ngetik formalitas');
    });

    it('applies sarkas persona directive to system prompt on standard answers', async () => {
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.65,
          hermesReply: 'Bagus, akhirnya mikir juga! Tapi jangan puas dulu, gimana alur call stack-nya?',
          feedback: 'Argumen lumayan, terus tantang.',
          critical_misconception: false,
          newlyCoveredSubtopics: ['Peran JavaScript di browser (interaktivitas & DOM manipulation)'],
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 120,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'JavaScript menangani manipulasi elemen DOM di browser dan merespons klik atau input dari pengguna.',
        turnCount: 1,
        persona: 'sarkas',
      });

      expect(chatSpy).toHaveBeenCalled();
      const calledMessages = chatSpy.mock.calls[0][0].messages;
      const systemPrompt = calledMessages.find((m) => m.role === 'system')?.content || '';
      expect(systemPrompt).toContain('COACH PEDAS');
      expect(systemPrompt).toContain('Mode Persona Aktif: sarkas');
      expect(result.persona).toBe('sarkas');
    });

    it('instruksi prompt Sokratis meminta bahasa sederhana tanpa istilah filsafat', async () => {
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.65,
          hermesReply: 'Bagus, penjelasanmu sudah mulai jelas. Coba lanjutkan ke bagian berikutnya.',
          feedback: 'Pemahaman awal cukup baik.',
          critical_misconception: false,
          newlyCoveredSubtopics: [],
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'JavaScript membuat halaman web bisa merespons klik dan input pengguna.',
        turnCount: 1,
        persona: 'sokratis',
      });

      expect(chatSpy).toHaveBeenCalled();
      const calledMessages = chatSpy.mock.calls[0][0].messages;
      const systemPrompt = calledMessages.find((m) => m.role === 'system')?.content || '';
      expect(systemPrompt).toContain('PAMONG SOKRATIS');
      expect(systemPrompt).toContain('kata-kata sederhana yang mudah dipahami orang Indonesia');
      expect(systemPrompt).toContain('JANGAN pakai istilah filsafat');
    });

    it.each(['sokratis', 'santai', 'sarkas', 'lecture'] as const)(
      'instruksi persona %s mewajibkan materi masuk akal, koheren, koresponden dengan topik dan dunia nyata',
      async (persona) => {
        const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
          content: JSON.stringify({
            isCompleted: false,
            score: 0.65,
            hermesReply: 'Bagus, penjelasanmu sudah mulai jelas.',
            feedback: 'Pemahaman awal cukup baik.',
            critical_misconception: false,
            newlyCoveredSubtopics: [],
          }),
          provider: 'groq',
          model: 'llama-3.3-70b-versatile',
          latencyMs: 100,
        });

        await continueSocraticDialogue({
          topicTitle: 'JavaScript Dasar',
          history: [],
          latestAnswer: 'JavaScript membuat halaman web bisa merespons klik dan input pengguna.',
          turnCount: 1,
          persona,
        });

        expect(chatSpy).toHaveBeenCalled();
        const calledMessages = chatSpy.mock.calls[0][0].messages;
        const systemPrompt = calledMessages.find((m) => m.role === 'system')?.content || '';
        expect(systemPrompt).toContain('masuk akal');
        expect(systemPrompt).toContain('koheren');
        expect(systemPrompt).toContain('koresponden dengan topik');
        expect(systemPrompt).toContain('koresponden dengan dunia nyata');
      }
    );

    it('extracts Hermes emotional sentiment and cognitive friction properly', async () => {
      vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.85,
          hermesReply: 'Penjelasanmu sangat jernih dan tenang. Mari kita lanjutkan.',
          feedback: 'Pemahaman konsep solid.',
          critical_misconception: false,
          newlyCoveredSubtopics: [],
          sentiment: {
            state: 'Tenang',
            calm_score: 92,
            cognitive_friction_detected: false,
          },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'Next.js Architecture',
        history: [],
        latestAnswer: 'Server components merender HTML di server sehingga client bundle tetap ramping dan performa maksimal.',
        turnCount: 1,
        persona: 'sokratis',
      });

      expect(result.sentiment).toBeDefined();
      expect(result.sentiment?.state).toBe('Tenang');
      expect(result.sentiment?.calm_score).toBe(92);
      expect(result.sentiment?.cognitive_friction_detected).toBe(false);
    });
  });

  // ============================================================
  // Tag-only session start: "#sokratis" murni (tanpa teks jawaban).
  // Sebelumnya placeholder "(memulai sesi...)" bocor ke dialogue_history,
  // dikirim sebagai latestAnswer, disimpan sebagai `answer`, dan ditelaah
  // AI sebagai jawaban pembelajar. Lihat .qoder/plans/placeholder-leak-fix.md.
  // ============================================================
  describe('continueSocraticDialogue — tag-only session start (isTagOnlyStart)', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it('TIDAK memicu pre-check "jawaban terlalu singkat" saat isTagOnlyStart', async () => {
      // Tanpa mock LLM: jika pre-check terpicu, fungsi balik sebelum panggil AI
      // dengan hermesReply berisi "terlalu singkat" + sentiment Stuck + score 0.1.
      vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.3,
          hermesReply: 'Halo pembelajar! Mari kita mulai: menurutmu apa itu basis data?',
          feedback: 'Sesi dibuka tanpa jawaban; tidak ada yang dinilai.',
          critical_misconception: false,
          newlyCoveredSubtopics: [],
          sentiment: { state: 'Tenang', calm_score: 90, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'Belajar Database SQL Dasar',
        history: [],
        latestAnswer: '', // tag-only: tag sudah dicepat oleh webhook
        turnCount: 0,
        isTagOnlyStart: true,
      });

      expect(result.hermesReply).not.toContain('terlalu singkat');
      expect(result.sentiment?.state).not.toBe('Stuck');
      expect(result.score).not.toBe(0.1);
      expect(result.isCompleted).toBe(false);
      expect(result.newlyCoveredSubtopics).toEqual([]);
    });

    it('mengganti blok <learner_response> dengan instruksi session-start', async () => {
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.3,
          hermesReply: 'Selamat datang! Pertanyaan pertama: apa fungsi primary key?',
          feedback: 'Sesi dibuka.',
          critical_misconception: false,
          newlyCoveredSubtopics: [],
          sentiment: { state: 'Tenang', calm_score: 90, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      await continueSocraticDialogue({
        topicTitle: 'Belajar Database SQL Dasar',
        history: [],
        latestAnswer: '',
        turnCount: 0,
        isTagOnlyStart: true,
      });

      expect(chatSpy).toHaveBeenCalled();
      const userMsg = chatSpy.mock.calls[0][0].messages.at(-1);
      expect(userMsg?.content).not.toContain('<learner_response>');
      expect(userMsg?.content).toContain('INSTRUKSI Khusus');
    });

    it('menolak coverage palsu yang diklaim LLM saat session start', async () => {
      // LLM "halusinasi": mengklaim 3 sub-topik tercakup + isCompleted true,
      // padahal pembelajar tidak memberi jawaban apa pun. Server harus memaksa
      // kosong — paralel defense-in-depth dengan SEC-VAULT-04.
      vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: true,
          score: 0.95,
          hermesReply: 'Luar biasa, kamu sudah menguasai semuanya!',
          feedback: 'Pemahaman sempurna.',
          critical_misconception: false,
          newlyCoveredSubtopics: [
            'Tipe data dasar SQL',
            'Pembuatan tabel & constraint',
            'Query SELECT dasar',
          ],
          sentiment: { state: 'Tenang', calm_score: 95, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'Belajar Database SQL Dasar',
        history: [],
        latestAnswer: '',
        turnCount: 0,
        isTagOnlyStart: true,
      });

      expect(result.newlyCoveredSubtopics).toEqual([]);
      expect(result.isCompleted).toBe(false);
    });

    it('regresi: tag DENGAN teks jawaban tetap diproses sebagai jawaban normal', async () => {
      // "#sokratis: saya kira primary key itu..." → isTagOnlyStart false,
      // jawaban masuk blok <learner_response> seperti biasa.
      // NOTE: topik "Belajar Database SQL Dasar" tidak ada di kamus TOPIC_SUBTOPICS,
      // jadi getSubtopicsForTopic() memakai DEFAULT_SUBTOPICS. Filter server-side
      // (allSubtopics.includes) menolak sub-topik lain — mock harus pakai nama yang
      // valid, atau test ini menguji filter, bukan jalur jawaban normal.
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.6,
          hermesReply: 'Arah pemahamanmu tepat. Lanjut: bagaimana relasi antar tabel?',
          feedback: 'Pemahaman konsep dasar primary key terlihat.',
          critical_misconception: false,
          newlyCoveredSubtopics: ['Definisi & prinsip fundamental topik'],
          sentiment: { state: 'Tenang', calm_score: 85, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'Belajar Database SQL Dasar',
        history: [
          { role: 'hermes', text: 'Apa itu primary key?', timestamp: new Date().toISOString() },
        ],
        latestAnswer: 'Primary key adalah kolom unik yang membedakan tiap baris dalam tabel.',
        turnCount: 1,
        // isTagOnlyStart TIDAK di-set — default undefined
      });

      expect(chatSpy).toHaveBeenCalled();
      const userMsg = chatSpy.mock.calls[0][0].messages.at(-1);
      expect(userMsg?.content).toContain('<learner_response>');
      expect(userMsg?.content).toContain('Primary key adalah kolom unik');
      expect(result.newlyCoveredSubtopics).toEqual(['Definisi & prinsip fundamental topik']);
    });
  });

  // ============================================================
  // Persona Lecture / Mode Kuliah Langsung (Fix Persona Lecture)
  // ============================================================
  describe('continueSocraticDialogue — persona lecture (kuliah langsung)', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it('masukan ringkas (misal "jelaskan") TIDAK memicu guard jawaban terlalu singkat', async () => {
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.5,
          hermesReply: 'Variabel adalah penanda bernama yang merujuk lokasi memori...',
          feedback: 'Penjelasan langsung diberikan dalam mode kuliah.',
          critical_misconception: false,
          newlyCoveredSubtopics: [],
          sentiment: { state: 'Tenang', calm_score: 80, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'jelaskan', // 8 char, 1 kata → sebelum fix tertembak guard
        turnCount: 1,
        persona: 'lecture',
      });

      expect(chatSpy).toHaveBeenCalled();
      expect(result.hermesReply).not.toContain('terlalu singkat');
      expect(result.sentiment?.state).not.toBe('Stuck');
      expect(result.score).toBe(0.5);
    });

    it('memaksa newlyCoveredSubtopics: [] dan isCompleted: false meskipun LLM mengklaim kelulusan', async () => {
      vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: true,
          score: 0.95,
          hermesReply: 'Berikut penjelasan komprehensif mengenai closure...',
          feedback: 'Penjelasan tuntas diberikan.',
          critical_misconception: false,
          newlyCoveredSubtopics: [
            'Definisi & prinsip fundamental topik',
            'Sintaks, struktur, atau mekanisme inti',
            'Contoh kasus penggunaan nyata',
            'Batasan, error umum, atau best practice',
          ],
          sentiment: { state: 'Tenang', calm_score: 90, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'Tolong jelaskan secara lengkap dari konsep dasar sampai best practice.',
        turnCount: 1,
        persona: 'lecture',
      });

      // Mode kuliah tidak mencatat progres kelulusan subtopik dari monolog dosen
      expect(result.newlyCoveredSubtopics).toEqual([]);
      expect(result.isCompleted).toBe(false);
    });

    it('menolak isCompleted: true meskipun subtopik historis sudah memenuhi syarat kelulusan', async () => {
      vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: true,
          score: 0.9,
          hermesReply: 'Berikut ringkasan materi lanjutannya...',
          feedback: 'Semua materi dijelaskan.',
          critical_misconception: false,
          newlyCoveredSubtopics: [],
          sentiment: { state: 'Tenang', calm_score: 85, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      const result = await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'Saya ingin tanya materi tambahan ini.',
        turnCount: 3,
        coveredSubtopics: [
          'Definisi & prinsip fundamental topik',
          'Sintaks, struktur, atau mekanisme inti',
          'Contoh kasus penggunaan nyata',
        ], // 3 dari 4 = 75% (>= minToPass)
        persona: 'lecture',
      });

      // Tetap dilarang lulus saat mode aktif adalah lecture (harus via sesi evaluasi aktif)
      expect(result.isCompleted).toBe(false);
    });

    it('menyuntikkan klausul pengecualian aturan §3 dan penutup wajib pada system prompt', async () => {
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: JSON.stringify({
          isCompleted: false,
          score: 0.5,
          hermesReply: 'Penjelasan singkat...',
          feedback: 'Selesai.',
          critical_misconception: false,
          newlyCoveredSubtopics: [],
          sentiment: { state: 'Tenang', calm_score: 80, cognitive_friction_detected: false },
        }),
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 100,
      });

      await continueSocraticDialogue({
        topicTitle: 'JavaScript Dasar',
        history: [],
        latestAnswer: 'Jelaskan konsep hoisting.',
        turnCount: 1,
        persona: 'lecture',
      });

      expect(chatSpy).toHaveBeenCalled();
      const calledMessages = chatSpy.mock.calls[0][0].messages;
      const systemPrompt = calledMessages.find((m) => m.role === 'system')?.content || '';
      expect(systemPrompt).toContain('INSTRUKSI KHUSUS PERSONA: KULIAH LANGSUNG');
      expect(systemPrompt).toContain('[PENGECUALIAN] Persona \'lecture\': JANGAN ajukan pertanyaan evaluasi balik');
      expect(systemPrompt).toContain('WAJIB tutup dengan tepat satu kalimat undangan diskusi');
      expect(systemPrompt).toContain('Dalam mode lecture "newlyCoveredSubtopics" WAJIB [] selalu');
    });
  });

  describe('generateSocraticQuestion', () => {
    it('mengembalikan question, provider, dan model riil dari AI Gateway saat sukses', async () => {
      vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: 'Jelaskan bagaimana event loop menangani microtask versus macrotask?',
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 120,
      });

      const res = await generateSocraticQuestion({
        topicTitle: 'JavaScript Dasar',
        subtopics: ['Event Loop', 'Microtasks'],
      });

      expect(res.question).toBe(
        'Jelaskan bagaimana event loop menangani microtask versus macrotask?'
      );
      expect(res.provider).toBe('groq');
      expect(res.model).toBe('llama-3.3-70b-versatile');
    });

    it('instruksi perumusan pertanyaan meminta bahasa sederhana tanpa istilah filsafat', async () => {
      const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
        content: 'Menurut kamu, bagaimana JavaScript membuat tombol di halaman web bisa bereaksi saat diklik?',
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        latencyMs: 120,
      });

      await generateSocraticQuestion({
        topicTitle: 'JavaScript Dasar',
        subtopics: ['DOM'],
      });

      const calledMessages = chatSpy.mock.calls[0][0].messages;
      const systemPrompt = calledMessages.find((m) => m.role === 'system')?.content || '';
      expect(systemPrompt).toContain('mudah dipahami orang Indonesia');
      expect(systemPrompt).toContain('JANGAN pakai istilah filsafat');
    });

    it('mengembalikan deterministic-fallback saat AI Gateway gagal atau graceful fallback', async () => {
      vi.spyOn(aiGateway, 'chat').mockRejectedValueOnce(
        new Error('AI Gateway unavailable')
      );

      const res = await generateSocraticQuestion({
        topicTitle: 'JavaScript Dasar',
        subtopics: ['Closure', 'Lexical Scope'],
      });

      expect(res.question).toContain('Closure dan Lexical Scope');
      expect(res.provider).toBe('deterministic-fallback');
      expect(res.model).toBe('deterministic');
    });
  });
});
