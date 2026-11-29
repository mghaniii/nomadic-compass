import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import './landing-auth.css';
import { LandingScrollEffects } from '@/components/landing/landing-scroll-effects';

export const metadata: Metadata = {
  title: 'Nomadic Compass | Belajar dengan AI, berpikir mandiri',
  description:
    'Belajar dengan AI sambil tetap berpikir mandiri bersama Nomadic Compass.',
};

export default function LandingPage() {
  return (
    <div className="landing-page min-h-screen">
      <LandingScrollEffects />

      <header className="landing-header">
        <nav className="landing-nav" aria-label="Navigasi utama">
          <a
            className="landing-brand"
            href="#beranda"
            aria-label="Nomadic Compass, beranda"
          >
            <Image
              src="/images/logo.png"
              alt="Nomadic Compass"
              width={40}
              height={40}
              priority
            />
            <span>Nomadic Compass</span>
          </a>
          <div className="landing-nav__links">
            <a href="#filosofi">Filosofi</a>
            <a href="#pendekatan">Pendekatan</a>
            <a href="#cara-kerja">Cara Kerja</a>
          </div>
          <Link className="landing-nav__cta" href="/signup">
            Mulai Sekarang
            <span aria-hidden="true">→</span>
          </Link>
        </nav>
      </header>

      <main>
        <section className="landing-hero" id="beranda" aria-labelledby="hero-title">
          <div className="landing-hero__copy">
            <h1 id="hero-title">
              <span>Belajar dengan AI, tapi</span>
              <span>
                tetap <em>berpikir sendiri</em>
              </span>
            </h1>
            <p>
              Pecah materi jadi kurikulum mikro, uji pemahaman lewat dialog
              Sokratis, dan bangun retensi nyata tanpa distraksi.
            </p>
            <div className="landing-hero__actions">
              <a className="landing-button landing-button--dark" href="#cara-kerja">
                Jelajahi Cara Kerja
                <span aria-hidden="true">→</span>
              </a>
              <a className="landing-button landing-button--light" href="#filosofi">
                Pelajari Filosofi
              </a>
            </div>
          </div>

          <div
            className="learning-preview"
            aria-label="Pratinjau visual antarmuka, bukan percakapan aktif"
          >
            <div className="learning-preview__bar">
              <div className="learning-preview__dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <span className="learning-preview__url">
                pratinjau / contoh-sesi
              </span>
              <span className="learning-preview__status">Pratinjau</span>
            </div>
            <div className="learning-preview__body">
              <div className="learning-preview__lesson">
                <p className="learning-preview__eyebrow">Modul terarah</p>
                <h2>Arsitektur Informasi &amp; Sistem Navigasi</h2>
                <div className="learning-question">
                  <h3>
                    <span aria-hidden="true">◎</span> Pertanyaan Sokratis
                  </h3>
                  <p>
                    “Mengapa hierarki informasi berjenjang lebih tepat dibanding
                    linear flow untuk katalog produk berskala dinamis?”
                  </p>
                  <span>Menunggu argumen mandiri Anda</span>
                </div>
              </div>
              <div className="learning-preview__conversation" aria-hidden="true">
                <div className="learning-preview__chat-header">
                  <span className="learning-preview__avatar">NC</span>
                  <span>
                    <strong>AI</strong>
                    <small>Contoh tampilan percakapan</small>
                  </span>
                  <i />
                </div>
                <p>Apa perbedaan kunci antara Design Token dan UI Component?</p>
                <p className="learning-preview__reply">
                  Token menyimpan nilai (hex/spacing); komponen
                  mengimplementasikan token tersebut.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          className="landing-principles"
          id="filosofi"
          aria-labelledby="principles-title"
        >
          <div className="landing-section-heading">
            <h2 id="principles-title">3 Kunci Pemahaman</h2>
            <p>
              Terapkan 3 kunci utama ini agar ilmu benar-benar melekat, bukan
              sekadar dihafal.
            </p>
          </div>
          <div className="principle-list" id="pendekatan">
            <article className="principle-card">
              <span className="principle-card__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M4 5.5h16v12H9l-5 3v-15Z" />
                </svg>
              </span>
              <h3>Dialog Sokratis</h3>
              <p>
                AI tidak memberikan jawaban siap saji. Anda ditantang lewat
                pertanyaan pemantik untuk merumuskan argumen dan logika mandiri.
              </p>
              <div className="principle-card__note">
                <span aria-hidden="true">✓</span> Melatih nalar kritis
              </div>
            </article>
            <article className="principle-card">
              <span className="principle-card__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="m12 3 9 5-9 5-9-5 9-5Z" />
                  <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
                </svg>
              </span>
              <h3>Tri-Nga: Paham, Rasa, Laku</h3>
              <p>
                Pondasi Ki Hadjar Dewantara. Dari sekadar memahami (Ngerti),
                merefleksikan konteks (Ngroso), hingga membuktikan lewat karya
                nyata (Nglakoni).
              </p>
              <div className="principle-card__note">
                <span aria-hidden="true">✓</span> Bukan ilusi paham
              </div>
            </article>
            <article className="principle-card">
              <span className="principle-card__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M20 7v5h-5M4 17v-5h5" />
                  <path d="M5.5 9a7 7 0 0 1 11.8-2L20 9M4 15l2.7 2a7 7 0 0 0 11.8-2" />
                </svg>
              </span>
              <h3>Active Recall</h3>
              <p>
                Kuis singkat sesuai topik yang aktif sehingga dapat
                mengembalikan ingatan apa yang telah dipelajari.
              </p>
              <div className="principle-card__note">
                <span aria-hidden="true">✓</span> Lawan kurva lupa
              </div>
            </article>
          </div>
        </section>

        <section
          className="learning-path"
          id="cara-kerja"
          aria-labelledby="path-title"
        >
          <div className="learning-path__intro">
            <p className="landing-kicker">Alur belajar</p>
            <h2 id="path-title">Empat langkah menuju penguasaan.</h2>
            <p>Dirancang tanpa gesekan kognitif agar fokus pada esensi materi.</p>
          </div>
          <ol className="learning-steps">
            <div className="learning-steps__line" aria-hidden="true">
              <div className="learning-steps__line-fill" id="learning-path-fill" />
            </div>
            <li className="learning-step">
              <span className="learning-step__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M12 3a7 7 0 0 0-4 12.7V19h8v-3.3A7 7 0 0 0 12 3Z" />
                  <path d="M9 22h6M9 17h6" />
                </svg>
              </span>
              <div>
                <p className="learning-step__eyebrow">Langkah 01 · Inisiasi Topik</p>
                <h3>Tentukan Topik &amp; Arah Belajar</h3>
                <p>
                  Ketikkan bidang atau keterampilan yang ingin dikuasai. AI
                  merancang kurikulum mikro terstruktur dan realistis sesuai
                  ritme Anda.
                </p>
              </div>
            </li>
            <li className="learning-step">
              <span className="learning-step__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="m13 2-9 12h7l-1 8 10-13h-7V2Z" />
                </svg>
              </span>
              <div>
                <p className="learning-step__eyebrow">Langkah 02 · Dialog Sokratis</p>
                <h3>Uji Nalar &amp; Konstruksi Argumen</h3>
                <p>
                  Jawab pertanyaan pemantik studi kasus yang diajukan AI untuk
                  menguji kedalaman konsep dan membongkar miskonsepsi sejak
                  awal.
                </p>
              </div>
            </li>
            <li className="learning-step">
              <span className="learning-step__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
                  <path d="m19.4 15 .1.1 1.4 1.1-1.5 2.6-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-3l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.5-2.6 1.4-1.1A8 8 0 0 1 7 13l-1.7-1 1.5-2.6 1.8.5a8 8 0 0 1 1.4-1.1L10 7h3l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.5 2.6-1.4 1.1" />
                </svg>
              </span>
              <div>
                <p className="learning-step__eyebrow">
                  Langkah 03 · Implementasi Nyata
                </p>
                <h3>Terapkan Menjadi Karya Nyata</h3>
                <p>
                  Wujudkan konsep ke dalam artefak kerja konkret, selesaikan
                  tantangan terapan, dan arsipkan bukti pemahaman ke portofolio
                  belajar Anda.
                </p>
              </div>
            </li>
            <li className="learning-step">
              <span className="learning-step__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
                </svg>
              </span>
              <div>
                <p className="learning-step__eyebrow">
                  Langkah 04 · Retensi Terjadwal
                </p>
                <h3>Active Recall &amp; Penguatan Ingatan</h3>
                <p>
                  Terima kuis pengingat berkala langsung melalui WhatsApp untuk
                  melawan kurva lupa tanpa perlu repot membuka dashboard setiap
                  saat.
                </p>
              </div>
            </li>
          </ol>
        </section>

        <section
          className="landing-final"
          id="mulai-belajar"
          aria-labelledby="final-title"
        >
          <div className="landing-final__panel">
            <p className="landing-final__eyebrow">Nomadic Compass</p>
            <h2 id="final-title">
              Mulai belajar dengan arah yang lebih jelas hari ini.
            </h2>
            <p>
              Pilih topik perdana Anda. Ikatkan daya pikir mandiri, dan nikmati
              cara belajar yang lebih bermakna.
            </p>
            <div className="landing-final__actions">
              <Link className="landing-button landing-button--mint" href="/login">
                Mulai Sesi Pertama
              </Link>
              <a className="landing-button landing-button--outline" href="#filosofi">
                Pelajari Lebih Lanjut
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer__container">
          <div className="landing-footer__top">
            <a
              className="landing-brand"
              href="#beranda"
              aria-label="Nomadic Compass, kembali ke beranda"
            >
              <Image
                src="/images/logo.png"
                alt="Nomadic Compass"
                width={24}
                height={24}
              />
              <span>Nomadic Compass</span>
            </a>
            <nav className="landing-footer__links" aria-label="Navigasi footer">
              <a href="#filosofi">Filosofi</a>
              <a href="#cara-kerja">Cara Kerja</a>
              <span className="landing-footer__placeholder">Privasi</span>
            </nav>
          </div>

          <div className="landing-footer__message">
            <h2>IF YOU NEVER TRY, YOU NEVER KNOW!</h2>
            <p>
              Nomadic Compass membantu Anda menentukan arah belajar dan menguji
              pemahaman secara mandiri.
            </p>
            <Link className="landing-footer__contact" href="/login">
              Masuk ke Akun
            </Link>
          </div>

          <div className="landing-footer__bottom">
            <p className="landing-footer__copy">
              &copy; 2026 <span aria-hidden="true">&bull;</span> Pendamping Belajar
              Mandiri.
            </p>

            <div className="landing-footer__socials flex items-center justify-center gap-3.5 md:ml-auto">
              <a
                href="https://linkedin.com"
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d6e2de] bg-[#edf5f2] text-[#102125] transition-colors duration-200 hover:bg-[#dcefe9] hover:border-[#126a58] hover:text-[#126a58]"
                aria-label="LinkedIn"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.2V10.9H6.46M7.83 6.45a1.64 1.64 0 1 0 0 3.28 1.64 1.64 0 0 0 0-3.28Z" />
                </svg>
              </a>
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d6e2de] bg-[#edf5f2] text-[#102125] transition-colors duration-200 hover:bg-[#dcefe9] hover:border-[#126a58] hover:text-[#126a58]"
                aria-label="Facebook"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 8H6v4h3v12h5V12h3.642L18 8h-4V6.333C14 5.374 14.5 5 15.667 5H18V0h-3.808C10.596 0 9 1.583 9 4.615V8z" />
                </svg>
              </a>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d6e2de] bg-[#edf5f2] text-[#102125] transition-colors duration-200 hover:bg-[#dcefe9] hover:border-[#126a58] hover:text-[#126a58]"
                aria-label="Instagram"
              >
                <svg
                  className="h-4 w-4 fill-none stroke-current stroke-2"
                  viewBox="0 0 24 24"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <path d="M17.5 6.5h.01" />
                </svg>
              </a>
              <a
                href="https://youtube.com"
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d6e2de] bg-[#edf5f2] text-[#102125] transition-colors duration-200 hover:bg-[#dcefe9] hover:border-[#126a58] hover:text-[#126a58]"
                aria-label="YouTube"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                </svg>
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
