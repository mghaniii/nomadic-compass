'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  Sparkles,
  Copy,
  Check,
  Zap,
  ShieldCheck,
  BookMarked,
  Layers,
  ChevronLeft,
  Compass,
  HelpCircle,
  AlertTriangle,
  Code2,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Smartphone,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createToast } from '@/components/ui/app-toast';
import { cn } from '@/lib/utils';
import { sanitizeAiText } from '@/lib/ai/sanitize';
import type { PublicZenQuiz, ZenQuizMode } from '@/lib/horizon/zen-quiz-types';
import type { MemoryVaultSummary } from '@/lib/horizon/types';
import type {
  ActiveRecallCardListResponse,
  ActiveRecallCardPublic,
} from '@/lib/horizon/active-recall-types';
import { normalizeSubtopicKey } from '@/lib/horizon/zen-quiz-bank';
import {
  LearningContextSidebar,
  type HermesStatusData,
  type TopicSummary,
  type PedagogicalFlowData,
} from './learning-context-sidebar';
// Modal kuis berat (generator + evaluasi) dimuat saat pengguna membukanya.
const ZenFocusQuizModal = dynamic(
  () =>
    import('@/components/horizon/zen-focus-quiz-modal').then(
      (m) => m.ZenFocusQuizModal
    ),
  { ssr: false }
);
const BrainKnowledgeVaultDrawer = dynamic(
  () =>
    import('@/components/horizon/brain-knowledge-vault-drawer').then(
      (m) => m.BrainKnowledgeVaultDrawer
    ),
  { ssr: false }
);

function mapCardsToVaultSummary(
  data: Pick<ActiveRecallCardListResponse, 'cards' | 'topicId'> & {
    counts?: { due?: number };
  },
  coveredSubtopics?: string[] | null
): MemoryVaultSummary {
  const coveredKeys =
    coveredSubtopics == null
      ? null
      : new Set(
          coveredSubtopics
            .map((s) => normalizeSubtopicKey(s))
            .filter((k) => k.length > 0)
        );
  const toItem = (
    card: ActiveRecallCardPublic,
    category: 'preserved' | 'fading'
  ) => ({
    id: card.id,
    conceptTitle: card.subtopic || card.prompt,
    retentionPercent: card.retentionPercent,
    category,
    topicId: data.topicId ?? null,
    isCovered:
      coveredKeys == null
        ? undefined
        : coveredKeys.has(normalizeSubtopicKey(card.subtopic || card.prompt)),
    isDue: card.isDue,
  });
  const preservedItems = data.cards
    .filter((card) => card.isPreserved)
    .sort((a, b) => b.retentionPercent - a.retentionPercent)
    .map((card) => toItem(card, 'preserved'));
  const fadingItems = data.cards
    .filter((card) => !card.isPreserved)
    .sort((a, b) => a.retentionPercent - b.retentionPercent)
    .map((card) => toItem(card, 'fading'));
  return {
    preservedCount: preservedItems.length,
    fadingCount: fadingItems.length,
    dueReviewCount:
      data.counts?.due ?? data.cards.filter((card) => card.isDue).length,
    preservedItems,
    fadingItems,
    quickSessionDuration: fadingItems.length > 0 ? '~3 mnt' : 'Siap dimulai',
  };
}

// Di halaman inbox, notifikasi tampil di kanan atas agar tidak menutupi
// area composer di bagian bawah layar.
const toast = createToast({ position: 'top-right' });

type PersonaType = 'sokratis' | 'santai' | 'sarkas' | 'lecture';

const MIN_SIDEBAR_WIDTH = 280;
const MAX_SIDEBAR_WIDTH = 620;
const DEFAULT_SIDEBAR_WIDTH = 380;
const SNAP_COLLAPSE_THRESHOLD = 200;

interface DialogMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  persona?: PersonaType;
  provider?: string;
  channel?: 'web' | 'whatsapp';
  /** Pertukaran Jam Tenang Sirkadian: ditampilkan, tapi bukan giliran belajar. */
  softMode?: boolean;
  timestamp: string;
}

const PERSONA_CONFIG: Record<
  PersonaType,
  {
    label: string;
    badge: string;
    tagline: string;
    roleDesc: string;
    icon: React.ElementType;
  }
> = {
  sokratis: {
    label: 'Pamong Sokratis',
    badge: '/sokratis',
    tagline: 'Reflektif & Dialektis',
    roleDesc:
      'Membimbing melalui pertanyaan terarah tanpa memberi contekan instan.',
    icon: HelpCircle,
  },
  santai: {
    label: 'Teman Santai',
    badge: '/santai',
    tagline: 'Kasual & Luwes',
    roleDesc:
      'Analogi kopi dan obrolan hangat layaknya teman satu meja belajar.',
    icon: Sparkles,
  },
  sarkas: {
    label: 'Coach Pedas',
    badge: '/sarkas',
    tagline: 'Tough-Love Disiplin',
    roleDesc:
      'Sentilan tajam cerdas untuk mendobrak kebiasaan menunda dan malas.',
    icon: Zap,
  },
  lecture: {
    label: 'Kuliah Langsung',
    badge: 'Direct Mode',
    tagline: 'Tuntas & Lugas',
    roleDesc:
      'Penjelasan komprehensif dari hulu ke hilir tanpa pertanyaan balik.',
    icon: BookOpen,
  },
};

const PERSONA_THEME: Record<
  PersonaType,
  { bg: string; shadow: string; badgeBg: string; badgeText: string }
> = {
  sokratis: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow:
      'shadow-[0_2px_14px_-2px_rgba(27,67,50,0.07),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#2d6a4f]/08 dark:bg-[#2d6a4f]/25',
    badgeText: 'text-[#2d6a4f] dark:text-[#95d5b2]',
  },
  santai: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow:
      'shadow-[0_2px_14px_-2px_rgba(217,119,6,0.08),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#d97706]/10 dark:bg-[#d97706]/25',
    badgeText: 'text-[#b45309] dark:text-[#fcd34d]',
  },
  sarkas: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow:
      'shadow-[0_2px_14px_-2px_rgba(225,29,72,0.08),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#e11d48]/10 dark:bg-[#e11d48]/25',
    badgeText: 'text-[#be123c] dark:text-[#fda4af]',
  },
  lecture: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow:
      'shadow-[0_2px_14px_-2px_rgba(79,70,229,0.08),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#4f46e5]/10 dark:bg-[#4f46e5]/25',
    badgeText: 'text-[#4338ca] dark:text-[#a5b4fc]',
  },
};

const INITIAL_MESSAGES: DialogMessage[] = [];

// Cache key diisolasi per topik agar riwayat antar topik tidak saling tercampur
const getMessagesKey = (topicId?: string | null) =>
  topicId ? `wacrm:socratic:messages:${topicId}` : null;

function renderFormattedInline(
  text: string,
  keyPrefix: string,
  isUser: boolean
): React.ReactNode[] {
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong
          key={key}
          className={cn(
            'tracking-normal',
            isUser
              ? 'font-bold text-white'
              : 'font-bold text-[#122024] dark:text-[#f8fcf9]'
          )}
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={key}
          className={cn(
            'my-0.5 inline-block rounded-md px-1.5 py-0.5 align-baseline font-mono text-[11px] font-medium sm:text-xs',
            isUser
              ? 'bg-white/20 text-[#a3e6be]'
              : 'bg-[#f4efe4] text-[#1b4332] dark:bg-white/10 dark:text-[#95d5b2]'
          )}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em
          key={key}
          className={cn(
            'italic',
            isUser
              ? 'text-white/90'
              : 'text-[#16282d]/85 dark:text-[#e5ede9]/90'
          )}
        >
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

function renderTextSection(text: string, keyPrefix: string, isUser: boolean) {
  const lines = text.split(/\r?\n/);
  return (
    <div key={keyPrefix} className="space-y-2.5">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        const lineKey = `${keyPrefix}-l-${lineIdx}`;

        if (!trimmed) {
          return <div key={lineKey} className="h-2" />;
        }

        // Headers
        if (trimmed.startsWith('### ')) {
          return (
            <h4
              key={lineKey}
              className={cn(
                'mt-3.5 mb-1.5 text-[13.5px] font-bold tracking-tight sm:text-[14px]',
                isUser ? 'text-white' : 'text-[#2d6a4f] dark:text-[#95d5b2]'
              )}
            >
              {renderFormattedInline(trimmed.slice(4), lineKey, isUser)}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3
              key={lineKey}
              className={cn(
                'mt-4 mb-2 flex items-center gap-1.5 text-[15px] font-bold tracking-tight sm:text-base',
                isUser ? 'text-white' : 'text-[#1b4332] dark:text-[#95d5b2]'
              )}
            >
              {renderFormattedInline(trimmed.slice(3), lineKey, isUser)}
            </h3>
          );
        }

        // Bullet points
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div
              key={lineKey}
              className="my-1 flex items-start gap-2.5 pl-1 sm:pl-2"
            >
              <span
                className={cn(
                  'mt-2 h-1.5 w-1.5 shrink-0 rounded-full',
                  isUser ? 'bg-white/80' : 'bg-[#2d6a4f] dark:bg-[#52b788]'
                )}
              />
              <div
                className={cn(
                  'flex-1 text-[13.5px] leading-[1.7] sm:text-[14.5px]',
                  isUser
                    ? 'text-white/95'
                    : 'text-[#1a2e26] dark:text-[#e5ede9]'
                )}
              >
                {renderFormattedInline(trimmed.slice(2), lineKey, isUser)}
              </div>
            </div>
          );
        }

        // Numbered list
        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div
              key={lineKey}
              className="my-1 flex items-start gap-2.5 pl-1 sm:pl-2"
            >
              <span
                className={cn(
                  'py-0.2 mt-0.5 shrink-0 rounded-md px-1.5 font-mono text-[10.5px] font-bold select-none',
                  isUser
                    ? 'bg-white/20 text-white'
                    : 'bg-[#2d6a4f]/10 text-[#2d6a4f] dark:bg-[#2d6a4f]/30 dark:text-[#95d5b2]'
                )}
              >
                {numMatch[1]}
              </span>
              <div
                className={cn(
                  'flex-1 text-[13.5px] leading-[1.7] sm:text-[14.5px]',
                  isUser
                    ? 'text-white/95'
                    : 'text-[#1a2e26] dark:text-[#e5ede9]'
                )}
              >
                {renderFormattedInline(numMatch[2], lineKey, isUser)}
              </div>
            </div>
          );
        }

        // Normal paragraph line
        return (
          <p
            key={lineKey}
            className={cn(
              'font-sans text-[13.5px] leading-[1.7] tracking-normal sm:text-[14.5px]',
              isUser ? 'text-white/95' : 'text-[#1a2e26] dark:text-[#e5ede9]'
            )}
          >
            {renderFormattedInline(trimmed, lineKey, isUser)}
          </p>
        );
      })}
    </div>
  );
}

function SocraticMessageContent({
  content,
  isUser,
}: {
  content: string;
  isUser?: boolean;
}) {
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  const blocks: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const textSection = content.slice(lastIndex, match.index);
      blocks.push(renderTextSection(textSection, `sec-${lastIndex}`, !!isUser));
    }
    const lang = match[1] || 'code';
    const codeContent = match[2];
    const blockKey = `code-${match.index}`;
    blocks.push(
      <div
        key={blockKey}
        className="border-white/06 my-3 overflow-hidden rounded-xl border bg-[#0e181b] text-left text-[#fcf9f2] shadow-sm"
      >
        <div className="flex items-center justify-between bg-[#091012] px-3.5 py-2 font-mono text-[11px] text-white/50 select-none">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 opacity-60">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f56]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#27c93f]" />
            </div>
            <span className="ml-1.5 text-[10px] font-semibold tracking-wider text-[#95d5b2] uppercase">
              {lang}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(codeContent);
              toast.success('Potongan kode berhasil disalin');
            }}
            className="flex items-center gap-1 rounded px-2 py-0.5 font-sans text-[11px] transition-colors hover:bg-white/10 hover:text-white"
          >
            <Copy className="h-3 w-3 text-[#95d5b2]" />
            <span>Salin Kode</span>
          </button>
        </div>
        <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-[#e2f5ee] sm:text-[13px]">
          <code>{codeContent}</code>
        </pre>
      </div>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    blocks.push(
      renderTextSection(content.slice(lastIndex), `sec-${lastIndex}`, !!isUser)
    );
  }

  return <div className="space-y-3 leading-relaxed">{blocks}</div>;
}

interface ActiveTopicState {
  id: string;
  title: string;
  description: string;
  subtopics: string[];
  coveredSubtopics: string[];
  score: number;
  isCompleted: boolean;
  modules: Array<{
    moduleNumber: string;
    title: string;
    status: string;
    typeLabel?: string;
  }>;
}

interface SocraticDialogViewProps {
  initialTopicId?: string;
  initialRefContext?: string;
  initialOpenQuiz?: boolean;
  initialQuizMode?: ZenQuizMode;
}

export function SocraticDialogView({
  initialTopicId,
  initialRefContext,
  initialOpenQuiz = false,
  initialQuizMode = 'zen',
}: SocraticDialogViewProps = {}) {
  const [activePersona, setActivePersona] = useState<PersonaType>('sokratis');
  const [activeTopic, setActiveTopic] = useState<ActiveTopicState | null>(null);
  const [availableTopics, setAvailableTopics] = useState<TopicSummary[]>([]);
  const [pedagogicalFlow, setPedagogicalFlow] = useState<
    PedagogicalFlowData | undefined
  >(undefined);
  const [hermesStatus, setHermesStatus] = useState<HermesStatusData | null>(
    null
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(
    initialTopicId ?? null
  );
  const [topicError, setTopicError] = useState<string | null>(null);
  const [isSwitchingTopic, setIsSwitchingTopic] = useState(false);
  const [messages, setMessages] = useState<DialogMessage[]>(INITIAL_MESSAGES);
  const [inputMessage, setInputMessage] = useState(initialRefContext ?? '');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isQuizModalOpen, setIsQuizModalOpen] = useState(initialOpenQuiz);
  const [quizMode, setQuizMode] = useState<ZenQuizMode>(initialQuizMode);
  const [chatQuiz, setChatQuiz] = useState<PublicZenQuiz | null>(null);
  const [isVaultDrawerOpen, setIsVaultDrawerOpen] = useState(false);
  const [vault, setVault] = useState<MemoryVaultSummary | undefined>(undefined);

  // Executive Persona Dropdown Menu State
  const [isPersonaMenuOpen, setIsPersonaMenuOpen] = useState(false);
  const personaMenuRef = useRef<HTMLDivElement>(null);

  // Close persona menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        personaMenuRef.current &&
        !personaMenuRef.current.contains(event.target as Node)
      ) {
        setIsPersonaMenuOpen(false);
      }
    };
    if (isPersonaMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isPersonaMenuOpen]);

  // Resizable & Collapsible Sidebar State (Notebook LM Style)
  const [sidebarWidth, setSidebarWidth] = useState<number>(
    DEFAULT_SIDEBAR_WIDTH
  );
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Top Navbar Zen-Collapse State (localStorage persisted, hydration safe)
  const [isNavbarHidden, setIsNavbarHidden] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('wacrm:inbox:navbar-hidden');
      if (saved !== null) {
        setIsNavbarHidden(saved === 'true');
      }
    } catch {
      // Ignore storage errors in sandboxed contexts
    }
  }, []);

  const handleToggleNavbar = useCallback(() => {
    setIsNavbarHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wacrm:inbox:navbar-hidden', String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const scrollRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef<boolean>(true);
  const shouldForceScrollRef = useRef<boolean>(false);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const currentFetchTopicRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const isSwitchingTopicRef = useRef<boolean>(false);
  const lastDialogueVersionRef = useRef<number | null>(null);
  const lastMessageFingerprintRef = useRef<string | null>(null);

  const handleScroll = useCallback(() => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const atBottom = distanceFromBottom < 80;
    isAtBottomRef.current = atBottom;
    setShowScrollBottomBtn(!atBottom);
  }, []);

  // Track component lifecycle to abort any pending async operations on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Sinkronkan ref agar interval background selalu baca nilai terbaru,
  // menghindari stale closure di setInterval 4 detik.
  useEffect(() => {
    isSwitchingTopicRef.current = isSwitchingTopic;
  }, [isSwitchingTopic]);

  // Sync selectedTopicId when initialTopicId prop changes (deep link navigation)
  useEffect(() => {
    if (initialTopicId && initialTopicId !== selectedTopicId) {
      setSelectedTopicId(initialTopicId);
    }
  }, [initialTopicId, selectedTopicId]);

  // Prepopulate inputMessage when refContext is passed from Brain Knowledge Vault
  useEffect(() => {
    if (initialRefContext) {
      setInputMessage(initialRefContext);
      textareaRef.current?.focus();
    }
  }, [initialRefContext]);

  // Auto-grow Textarea adjustment
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollH = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(Math.max(scrollH, 36), 128)}px`;
    }
  }, [inputMessage]);

  // Mobile auto-collapse on initial mount
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsCollapsed(true);
    }
  }, []);

  // Fetch unified memory stream from server (syncing WhatsApp & Web messages)
  const fetchHistory = async (
    targetTopicId?: string,
    signal?: AbortSignal,
    poll = false
  ) => {
    // Selalu gunakan topicId yang eksplisit — jangan pernah biarkan server memilih topik sendiri
    const resolvedTopicId = targetTopicId ?? selectedTopicId;
    if (!resolvedTopicId) {
      // Jika tidak ada topicId sama sekali, ambil daftar topik lalu auto-select topik aktif/pertama
      try {
        const res = await fetch('/api/horizon/chat?listOnly=true', { signal });
        if (!isMountedRef.current) return;
        if (
          typeof window !== 'undefined' &&
          !window.location.pathname.startsWith('/inbox')
        )
          return;

        if (res.ok) {
          const json = await res.json();
          if (!isMountedRef.current) return;
          if (
            json?.data?.availableTopics &&
            Array.isArray(json.data.availableTopics) &&
            json.data.availableTopics.length > 0
          ) {
            setAvailableTopics(json.data.availableTopics);
            // Auto-select topic: cari yang status === 'active', atau ambil yang pertama
            const defaultTopic =
              json.data.availableTopics.find(
                (t: TopicSummary) => t.status === 'active'
              ) || json.data.availableTopics[0];
            if (defaultTopic?.id && isMountedRef.current) {
              setSelectedTopicId(defaultTopic.id);
              void fetchHistory(defaultTopic.id, signal);
              return;
            }
          }
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        // Ignored
      }
      return;
    }

    currentFetchTopicRef.current = resolvedTopicId;

    try {
      const res = await fetch(
        `/api/horizon/chat?topicId=${resolvedTopicId}${poll ? '&poll=1' : ''}`,
        {
          signal,
        }
      );
      if (!isMountedRef.current) return;
      if (
        typeof window !== 'undefined' &&
        !window.location.pathname.startsWith('/inbox')
      )
        return;

      if (!res.ok) {
        if (res.status === 404) {
          setTopicError(
            'Topik kurikulum tidak ditemukan atau telah diarsipkan.'
          );
        } else {
          setTopicError('Gagal memuat kurikulum dialog.');
        }
        return;
      }

      // Race condition check: jika user sudah beralih ke topik lain sebelum request selesai, abaikan
      if (currentFetchTopicRef.current !== resolvedTopicId) {
        return;
      }

      setTopicError(null);
      const json = await res.json();
      if (!isMountedRef.current) return;

      // Mode poll=1 jangan overwrite availableTopics client (server mengembalikan
      // [] karena lewati query daftar topics). Hanya set saat full fetch atau
      // bila server benar-benar mengirim data.
      if (
        !poll &&
        json?.data?.availableTopics &&
        Array.isArray(json.data.availableTopics)
      ) {
        setAvailableTopics(json.data.availableTopics);
      }
      if (json?.data?.pedagogicalFlow) {
        setPedagogicalFlow(json.data.pedagogicalFlow);
      }
      if (json?.data?.activeTopic) {
        setActiveTopic(json.data.activeTopic);
        if (!selectedTopicId && json.data.activeTopic.id) {
          setSelectedTopicId(json.data.activeTopic.id);
        }
      }
      if (json?.data?.messages && Array.isArray(json.data.messages)) {
        const serverMessages = json.data.messages as DialogMessage[];
        const dialogueVersion = Number(json.data?.evaluation?.dialogueVersion || 0);
        const firstId = serverMessages[0]?.id ?? '';
        const lastId = serverMessages[serverMessages.length - 1]?.id ?? '';
        const fingerprint = `${resolvedTopicId}-${dialogueVersion}-${serverMessages.length}-${firstId}-${lastId}`;

        // Skip update UI + localStorage bila fingerprint dan dialogueVersion tidak berubah.
        if (
          fingerprint !== lastMessageFingerprintRef.current ||
          dialogueVersion !== lastDialogueVersionRef.current
        ) {
          lastMessageFingerprintRef.current = fingerprint;
          lastDialogueVersionRef.current = dialogueVersion;
          setMessages(serverMessages);
          try {
            const cacheKey = getMessagesKey(resolvedTopicId);
            if (cacheKey)
              localStorage.setItem(cacheKey, JSON.stringify(serverMessages));
          } catch {
            // Ignored
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.warn('[Unified Memory] Sync note:', err);
      if (isMountedRef.current) {
        setTopicError('Gagal menyinkronkan memori dialog dengan server.');
      }
    }
  };

  const refreshVault = async (targetTopicId?: string) => {
    const resolvedTopicId = targetTopicId ?? selectedTopicId;
    if (!resolvedTopicId) {
      setVault(undefined);
      return;
    }
    try {
      const res = await fetch(
        `/api/horizon/recall/active?topicId=${encodeURIComponent(resolvedTopicId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        if (isMountedRef.current) setVault(undefined);
        return;
      }
      const json = await res.json();
      if (!isMountedRef.current) return;
      if (json?.success && Array.isArray(json.cards)) {
        setVault(
          mapCardsToVaultSummary(json, activeTopic?.coveredSubtopics ?? null)
        );
      }
    } catch {
      // Brankas memori bersifat pelengkap; kegagalan jaringan tidak memblokir dialog.
    }
  };

  const handleSwitchTopic = async (topicId: string) => {
    setIsSwitchingTopic(true);
    setTopicError(null);
    currentFetchTopicRef.current = topicId;
    setSelectedTopicId(topicId);

    // 1. Optimistic instant transition (0ms): perbarui activeTopic dari memori lokal
    const targetTopic = availableTopics.find((t) => t.id === topicId);
    if (targetTopic) {
      setActiveTopic((prev) => ({
        id: targetTopic.id,
        title: targetTopic.title,
        description: targetTopic.description || '',
        subtopics: prev?.id === targetTopic.id ? prev.subtopics : [],
        coveredSubtopics:
          prev?.id === targetTopic.id ? prev.coveredSubtopics : [],
        score: prev?.id === targetTopic.id ? prev.score : 0,
        isCompleted: prev?.id === targetTopic.id ? prev.isCompleted : false,
        modules: prev?.id === targetTopic.id ? prev.modules : [],
      }));
    }

    // 2. Optimistic instant messages (0ms): muat dari localStorage jika ada, atau buat salam pembuka instan
    try {
      const cacheKey = getMessagesKey(topicId);
      const cached = cacheKey ? localStorage.getItem(cacheKey) : null;
      if (cached) {
        const parsed = JSON.parse(cached);
        const cleanParsed = (Array.isArray(parsed) ? parsed : []).filter(
          (m: DialogMessage) =>
            !m.content?.includes(
              'apa komponen terpenting yang sedang Anda bangun saat ini'
            )
        );
        if (cleanParsed.length > 0) {
          setMessages(cleanParsed);
        } else {
          setMessages([
            {
              id: 'msg-init',
              role: 'assistant',
              content: `Salam pembelajar. Topik yang sedang aktif di sprint belajarmu saat ini adalah **${targetTopic?.title || 'Topik Baru'}**.\n\nMenurut pemahamanmu sendiri, sebenarnya apa itu ${targetTopic?.title || 'topik ini'} dan apa peran utamanya?`,
              persona: 'sokratis',
              channel: 'web',
              timestamp: 'Fajar Kognitif',
            },
          ]);
        }
      } else {
        setMessages([
          {
            id: 'msg-init',
            role: 'assistant',
            content: `Salam pembelajar. Topik yang sedang aktif di sprint belajarmu saat ini adalah **${targetTopic?.title || 'Topik Baru'}**.\n\nMenurut pemahamanmu sendiri, sebenarnya apa itu ${targetTopic?.title || 'topik ini'} dan apa peran utamanya?`,
            persona: 'sokratis',
            channel: 'web',
            timestamp: 'Fajar Kognitif',
          },
        ]);
      }
    } catch {
      // Ignored in SSR
    }

    // 3. Eksekusi mutasi switch_topic dan penyegaran server secara paralel di latar belakang
    try {
      const [switchRes] = await Promise.all([
        fetch('/api/horizon/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'switch_topic',
            topicId,
          }),
        }),
        fetchHistory(topicId),
      ]);

      if (!switchRes.ok) {
        const data = await switchRes.json().catch(() => ({}));
        console.warn('[Switch Topic Warning]', data.error);
      }

      const targetTitle = targetTopic?.title || 'Topik Baru';
      toast.success(`Kurikulum dialihkan ke: ${targetTitle}`);
    } catch (err) {
      console.error('[Switch Topic Error]', err);
    } finally {
      setIsSwitchingTopic(false);
    }
  };

  // Restore unified messages dari localStorage per topik, lalu sync dengan server
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    // Hanya muat cache jika kita punya topicId yang terdefinisi
    if (selectedTopicId) {
      currentFetchTopicRef.current = selectedTopicId;
      try {
        const cacheKey = getMessagesKey(selectedTopicId);
        const cached = cacheKey ? localStorage.getItem(cacheKey) : null;
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMessages(parsed);
          } else {
            setMessages(INITIAL_MESSAGES);
          }
        } else {
          // Topik baru / belum ada cache — reset ke state bersih
          setMessages(INITIAL_MESSAGES);
        }
      } catch {
        // Ignored in SSR
      }
    }

    // Mulai fetch dengan topicId yang sudah ditetapkan dan pasang AbortController
    const abortController = new AbortController();
    void fetchHistory(selectedTopicId ?? undefined, abortController.signal);
    void refreshVault(selectedTopicId ?? undefined);

    // Reset fingerprint refs saat topik berubah agar pesan msg-init topik baru
    // tidak dianggap sama dengan topik lama (fingerprint termasuk topicId).
    lastMessageFingerprintRef.current = null;
    lastDialogueVersionRef.current = null;

    // Background sync interval — hanya jalan jika ada topicId aktif, tidak sedang transisi, dan mounted.
    // Mode poll=1 (ringan) untuk background sync tiap 4 detik; variabel lokal pollInFlight mencegah
    // request menumpuk saat koneksi lambat (dibersihkan bersama effect saat topik berubah).
    let pollInFlight = false;
    const timer = setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        !document.hidden &&
        selectedTopicId &&
        !isSwitchingTopicRef.current &&
        isMountedRef.current &&
        !pollInFlight
      ) {
        pollInFlight = true;
        void fetchHistory(selectedTopicId, abortController.signal, true).finally(
          () => {
            pollInFlight = false;
          }
        );
      }
    }, 4000);

    return () => {
      abortController.abort();
      clearInterval(timer);
    };
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTopicId]);

  // Status Hermes dipoll terpisah dari riwayat dialog. Setiap request lama
  // dibatalkan agar pergantian topik tidak menampilkan status milik topik lain.
  useEffect(() => {
    if (!selectedTopicId) {
      return;
    }

    let active = true;
    let controller: AbortController | null = null;
    const fetchHermesStatus = async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch(
          `/api/horizon/hermes-status?topicId=${encodeURIComponent(selectedTopicId)}`,
          { cache: 'no-store', signal: controller.signal }
        );
        const body = await response.json();
        if (active && response.ok && body?.success && body.data) {
          setHermesStatus(body.data as HermesStatusData);
        }
      } catch (error) {
        if (
          active &&
          !(error instanceof DOMException && error.name === 'AbortError')
        ) {
          setHermesStatus((previous) =>
            previous
              ? { ...previous, apiStatus: 'offline', workerStatus: 'unknown' }
              : null
          );
        }
      }
    };

    void fetchHermesStatus();
    const timer = window.setInterval(() => void fetchHermesStatus(), 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      controller?.abort();
    };
  }, [selectedTopicId]);

  // Restore sidebar preferences (width and collapsed state)
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const savedWidth = localStorage.getItem('wacrm:socratic:sidebar-width');
      if (savedWidth) {
        const parsed = parseInt(savedWidth, 10);
        if (
          !isNaN(parsed) &&
          parsed >= MIN_SIDEBAR_WIDTH &&
          parsed <= MAX_SIDEBAR_WIDTH
        ) {
          setSidebarWidth(parsed);
        }
      }
      const savedCollapsed = localStorage.getItem(
        'wacrm:socratic:sidebar-collapsed'
      );
      if (savedCollapsed !== null) {
        setIsCollapsed(savedCollapsed === 'true');
      }
    } catch {
      // Ignored in SSR
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const toggleCollapse = () => {
    const next = !isCollapsed;
    setIsCollapsed(next);
    try {
      localStorage.setItem('wacrm:socratic:sidebar-collapsed', String(next));
    } catch {
      // Ignored
    }
    toast.info(
      next
        ? 'Bilah dialektika diciutkan — mode layar luas aktif'
        : 'Panel dialektika diperluas'
    );
  };

  const expandSidebar = () => {
    setIsCollapsed(false);
    try {
      localStorage.setItem('wacrm:socratic:sidebar-collapsed', 'false');
    } catch {
      // Ignored
    }
  };

  // Dragging event listeners on window for fluid 60fps resizing with Touch Support
  useEffect(() => {
    const handleMove = (clientX: number) => {
      if (!isDragging) return;
      const newWidth = window.innerWidth - clientX;
      if (newWidth < SNAP_COLLAPSE_THRESHOLD) {
        setIsCollapsed(true);
      } else {
        setIsCollapsed(false);
        const maxAllowed = Math.min(MAX_SIDEBAR_WIDTH, window.innerWidth - 64);
        const clamped = Math.max(
          MIN_SIDEBAR_WIDTH,
          Math.min(maxAllowed, newWidth)
        );
        setSidebarWidth(clamped);
      }
    };

    const handleMouseMove = (e: MouseEvent) => handleMove(e.clientX);
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 0) {
        handleMove(e.touches[0].clientX);
      }
    };

    const handleEnd = () => {
      if (isDragging) {
        setIsDragging(false);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        try {
          localStorage.setItem(
            'wacrm:socratic:sidebar-width',
            String(sidebarWidth)
          );
          localStorage.setItem(
            'wacrm:socratic:sidebar-collapsed',
            String(isCollapsed)
          );
        } catch {
          // Ignored
        }
      }
    };

    if (isDragging) {
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleEnd);
      window.addEventListener('touchmove', handleTouchMove, { passive: true });
      window.addEventListener('touchend', handleEnd);
      window.addEventListener('touchcancel', handleEnd);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleEnd);
      window.removeEventListener('touchcancel', handleEnd);
    };
  }, [isDragging, isCollapsed, sidebarWidth]);

  // Auto-scroll to bottom on new message or loading state ONLY if user is at bottom or just sent a message
  useEffect(() => {
    if (scrollRef.current) {
      if (isAtBottomRef.current || shouldForceScrollRef.current) {
        scrollRef.current.scrollTo({
          top: scrollRef.current.scrollHeight,
          behavior: shouldForceScrollRef.current ? 'smooth' : 'auto',
        });
        shouldForceScrollRef.current = false;
      }
    }
  }, [messages, isLoading]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success('Sintesis dialektika berhasil disalin ke clipboard.');
    setTimeout(() => setCopiedId(null), 2500);
  };

  const handleSaveToReflection = (text: string) => {
    try {
      const drafts = JSON.parse(
        localStorage.getItem('wacrm:reflections:drafts') || '[]'
      );
      drafts.push({
        id: `draft-${Date.now()}`,
        content: text,
        savedAt: new Date().toISOString(),
      });
      localStorage.setItem('wacrm:reflections:drafts', JSON.stringify(drafts));
    } catch {
      // Ignored
    }
    toast.success(
      'Sintesis ditandai untuk dimasukkan ke Jurnal Refleksi Fajar.'
    );
  };

  const handleSelectPrompt = (promptText: string) => {
    setInputMessage(promptText);
    if (textareaRef.current) {
      textareaRef.current.focus();
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.value.length;
          textareaRef.current.selectionEnd = textareaRef.current.value.length;
        }
      }, 50);
    }
    toast.info('Pintasan siap disesuaikan, atau tekan Enter untuk kirim.');
  };

  const handleSendMessage = async (customText?: string) => {
    let textToSend = (customText || inputMessage).trim();
    if (!textToSend || isLoading) return;

    const currentTopicId = activeTopic?.id ?? selectedTopicId;
    if (!currentTopicId) {
      toast.error(
        'Pilih topik kurikulum terlebih dahulu sebelum memulai dialog.'
      );
      return;
    }

    if (textToSend.length > 1500) {
      toast.error('Pesan melebihi batas maksimal 1.500 karakter.');
      return;
    }

    // Slash command interceptor: e.g. /sokratis, /santai, /sarkas, /lecture, /kuliah
    let personaToUse = activePersona;
    const slashMatch = textToSend.match(
      /^(\/(sokratis|santai|sarkas|lecture|kuliah))\b\s*/i
    );

    if (slashMatch) {
      const rawCmd = slashMatch[2].toLowerCase();
      const mappedPersona: PersonaType =
        rawCmd === 'kuliah' ? 'lecture' : (rawCmd as PersonaType);
      personaToUse = mappedPersona;
      setActivePersona(mappedPersona);
      textToSend = textToSend.slice(slashMatch[0].length).trim();
      toast.success(
        `Mode persona dialihkan: ${PERSONA_CONFIG[mappedPersona].label}`
      );

      // If only the slash command was sent without extra text, update input and stop
      if (!textToSend) {
        setInputMessage('');
        if (textareaRef.current) {
          textareaRef.current.style.height = '36px';
          textareaRef.current.focus();
        }
        return;
      }
    }

    const userMsg: DialogMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: textToSend,
      channel: 'web',
      timestamp: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    shouldForceScrollRef.current = true;
    isAtBottomRef.current = true;
    setShowScrollBottomBtn(false);

    setMessages((prev) => {
      const next = [...prev, userMsg];
      try {
        const cacheKey = getMessagesKey(activeTopic?.id ?? selectedTopicId);
        if (cacheKey) localStorage.setItem(cacheKey, JSON.stringify(next));
      } catch {
        // Ignored
      }
      return next;
    });

    setInputMessage('');
    if (textareaRef.current) {
      textareaRef.current.style.height = '36px';
      textareaRef.current.focus();
    }
    setIsLoading(true);

    try {
      const res = await fetch('/api/horizon/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: textToSend,
          persona: personaToUse,
          topicId: currentTopicId,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal menerima balasan dialog.');
      }

      const assistantMsg: DialogMessage = {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: json.data.reply,
        persona: json.data.persona || personaToUse,
        provider: json.data.provider,
        channel: 'web',
        softMode: json.data?.softMode === true,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setMessages((prev) => {
        const next = [...prev, assistantMsg];
        try {
          const cacheKey = getMessagesKey(activeTopic?.id ?? selectedTopicId);
          if (cacheKey) localStorage.setItem(cacheKey, JSON.stringify(next));
        } catch {
          // Ignored
        }
        return next;
      });

      if (!json.data?.softMode && activeTopic && json.data) {
        setActiveTopic((prev) =>
          prev
            ? {
                ...prev,
                coveredSubtopics:
                  json.data.coveredSubtopics || prev.coveredSubtopics,
                score:
                  typeof json.data.score === 'number'
                    ? json.data.score
                    : prev.score,
                isCompleted: Boolean(json.data.isCompleted),
              }
            : null
        );

        setPedagogicalFlow((prev) => {
          if (!prev) return prev;
          const isPassed =
            Boolean(json.data.isCompleted) || prev.ngerti.isPassed;
          return {
            ...prev,
            ngerti: {
              ...prev.ngerti,
              isPassed,
              score:
                typeof json.data.score === 'number'
                  ? json.data.score
                  : prev.ngerti.score,
              coveredCount:
                json.data.coveredSubtopics?.length || prev.ngerti.coveredCount,
            },
            nglakoni: {
              ...prev.nglakoni,
              isUnlocked: isPassed,
              status:
                prev.nglakoni.status === 'locked' && isPassed
                  ? 'ready'
                  : prev.nglakoni.status,
            },
          };
        });
      }

      if (json.data?.quiz) {
        setChatQuiz(json.data.quiz as PublicZenQuiz);
        setIsQuizModalOpen(true);
        toast.success('Kuis Zen Focus siap dikerjakan.');
      } else if (!json.data?.softMode) {
        if (json.data?.isCompleted) {
          toast.success(
            'Luar biasa! Evaluasi Sokratis tuntas dan Modul 02 kini terbuka!'
          );
        } else if (json.data?.evaluation?.status === 'queued') {
          toast.info(
            'Jawaban menjadi kandidat. Hermes sedang menjalankan validasi mendalam.'
          );
        }
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Koneksi terputus';
      toast.error(errorMsg);

      const noticeMsg: DialogMessage = {
        id: `notice-${Date.now()}`,
        role: 'assistant',
        content: `Terjadi kendala saat mengirim pesan (${errorMsg}). Silakan coba klik kirim kembali.`,
        persona: personaToUse,
        provider: 'system',
        channel: 'web',
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, noticeMsg]);
    } finally {
      setIsLoading(false);
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="flex h-full flex-1 overflow-hidden bg-[#fcf9f2] transition-colors duration-200 dark:bg-[#0c1416]">
      {/* Center Conversational Stage */}
      <div className="flex h-full flex-1 flex-col overflow-hidden">
        {/* Executive Unified Header Strip */}
        <div
          className={cn(
            'dark:border-white/08 z-30 flex shrink-0 items-center justify-between gap-2.5 border-b border-[#ebe8e1] bg-[#fcf9f2] px-3 transition-all duration-300 ease-in-out select-none sm:px-6 dark:bg-[#0c1416]',
            isNavbarHidden
              ? 'pointer-events-none max-h-0 overflow-hidden border-b-0 py-0 opacity-0'
              : 'max-h-28 py-2.5 opacity-100'
          )}
        >
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Mobile Hamburger Drawer Trigger */}
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('open-sidebar'));
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#16282d]/10 bg-[#f6f3ec] text-[#16282d] transition-colors hover:bg-[#16282d] hover:text-white lg:hidden dark:border-white/10 dark:bg-[#16262a] dark:text-[#e5ede9]"
              title="Buka Menu Navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Persona Selector Dropdown Pill */}
            <div ref={personaMenuRef} className="relative">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => setIsPersonaMenuOpen(!isPersonaMenuOpen)}
                className="group flex items-center gap-2 rounded-xl border border-[#16282d]/10 bg-[#f6f3ec] px-3 py-1.5 text-xs font-semibold text-[#16282d] shadow-2xs transition-all hover:bg-[#ebe8e1] disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-[#16262a] dark:text-[#e5ede9] dark:hover:bg-[#1c2e33]"
                title="Ganti gaya dialektika pamong"
              >
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-[#16282d] text-[#95d5b2] shadow-2xs dark:bg-[#1b363d]">
                  <Sparkles className="h-3 w-3" />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="hidden font-mono text-[10px] tracking-wider text-[#16282d]/45 uppercase md:inline dark:text-[#8ea5a0]">
                    Persona:
                  </span>
                  <span className="font-bold text-[#16282d] dark:text-[#e5ede9]">
                    {PERSONA_CONFIG[activePersona].label}
                  </span>
                </div>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-[#16282d]/50 transition-transform duration-200 dark:text-[#8ea5a0]',
                    isPersonaMenuOpen
                      ? 'rotate-180 text-[#16282d] dark:text-white'
                      : ''
                  )}
                />
              </button>

              {/* Floating Persona Menu Modal/Card */}
              {isPersonaMenuOpen && (
                <div className="animate-in fade-in slide-in-from-top-2 absolute top-full left-0 z-50 mt-2 w-76 rounded-2xl border border-[#16282d]/10 bg-white p-2 text-[#16282d] shadow-xl duration-150 sm:w-84 dark:border-white/10 dark:bg-[#142327] dark:text-[#e5ede9]">
                  <div className="border-[#16282d]/06 dark:border-white/08 mb-1 border-b px-3 py-2">
                    <p className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                      Gaya Dialektika Pamong
                    </p>
                    <p className="text-[10px] leading-normal text-[#16282d]/50 dark:text-[#8ea5a0]">
                      Pilih pendekatan pedagogis yang paling tepat untuk ritme
                      belajarmu hari ini.
                    </p>
                  </div>

                  <div className="space-y-1">
                    {(Object.keys(PERSONA_CONFIG) as PersonaType[]).map(
                      (key) => {
                        const cfg = PERSONA_CONFIG[key];
                        const isSelected = activePersona === key;
                        const IconComponent = cfg.icon;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setActivePersona(key);
                              setIsPersonaMenuOpen(false);
                              toast.success(`Mode persona aktif: ${cfg.label}`);
                            }}
                            className={cn(
                              'flex w-full items-start gap-3 rounded-xl p-2.5 text-left transition-colors',
                              isSelected
                                ? 'border border-[#2d6a4f]/20 bg-[#f4efe4] text-[#16282d] dark:bg-[#1d353b] dark:text-[#e5ede9]'
                                : 'dark:hover:bg-white/06 border border-transparent text-[#16282d]/80 hover:bg-[#f6f3ec] dark:text-[#94a8a4]'
                            )}
                          >
                            <div
                              className={cn(
                                'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                isSelected
                                  ? 'bg-[#16282d] text-[#95d5b2]'
                                  : 'border border-[#16282d]/10 bg-white text-[#16282d]/60 dark:border-white/10 dark:bg-[#1a2d32] dark:text-[#8ea5a0]'
                              )}
                            >
                              <IconComponent className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="truncate text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                                  {cfg.label}
                                </span>
                              </div>
                              <p className="font-sans text-[10px] font-medium text-[#2d6a4f] dark:text-[#52b788]">
                                {cfg.tagline}
                              </p>
                              <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#16282d]/55 dark:text-[#8ea5a0]">
                                {cfg.roleDesc}
                              </p>
                            </div>
                            {isSelected && (
                              <Check className="mt-1 h-4 w-4 shrink-0 text-[#2d6a4f] dark:text-[#52b788]" />
                            )}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="hidden items-center gap-1.5 rounded-lg border border-[#2d6a4f]/15 bg-[#f4efe4] px-2.5 py-1 font-mono text-[11px] text-[#2d6a4f] xl:flex dark:border-[#52b788]/20 dark:bg-[#16262a] dark:text-[#95d5b2]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#2d6a4f] dark:bg-[#52b788]" />
              <span className="font-semibold">Satu Ingatan Aktif</span>
              <span className="text-[#16282d]/25 dark:text-white/20">
                &bull;
              </span>
              <span className="text-[10px] text-[#16282d]/50 dark:text-[#8ea5a0]">
                Web & WA Sync
              </span>
            </div>

            {/* Notebook-Style Collapse/Expand Button */}
            <button
              type="button"
              onClick={toggleCollapse}
              title={
                isCollapsed
                  ? 'Buka Panel Konteks Belajar'
                  : 'Ciutkan ke Bilah Ikon (Layar Luas)'
              }
              className={cn(
                'flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                isCollapsed
                  ? 'border-[#2d6a4f] bg-[#2d6a4f] text-white hover:bg-[#1b4332]'
                  : 'border-[#16282d]/08 text-[#16282d]/60 hover:bg-[#16282d]/05 hover:text-[#16282d] dark:border-white/10 dark:text-[#94a8a4] dark:hover:bg-white/06 dark:hover:text-[#e5ede9]'
              )}
            >
              {isCollapsed ? (
                <PanelRightOpen className="h-3.5 w-3.5" />
              ) : (
                <PanelRightClose className="h-3.5 w-3.5" />
              )}
              <span className="hidden text-[11px] sm:inline">
                {isCollapsed ? 'Buka Konteks' : 'Layar Luas'}
              </span>
            </button>

            {/* Zen Mode: Hide Navbar Button */}
            <button
              type="button"
              onClick={handleToggleNavbar}
              title="Sembunyikan Navbar Atas (Mode Zen)"
              className="hover:bg-[#16282d]/05 dark:hover:bg-white/06 border-[#16282d]/08 flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-[#16282d]/60 transition-colors hover:text-[#16282d] dark:border-white/10 dark:text-[#94a8a4] dark:hover:text-[#e5ede9]"
            >
              <ChevronUp className="h-3.5 w-3.5" />
              <span className="hidden text-[11px] lg:inline">Sembunyikan</span>
            </button>
          </div>
        </div>

        {/* Message Stream Canvas Container with Interactive Scrollbar */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          {/* Floating Pill Trigger to Restore Hidden Navbar */}
          {isNavbarHidden && (
            <div className="absolute top-3 left-1/2 z-50 -translate-x-1/2">
              <button
                type="button"
                onClick={handleToggleNavbar}
                title="Tampilkan kembali Navbar Atas"
                className="group flex cursor-pointer items-center gap-2 rounded-full border border-black/10 bg-[#16282d] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xl transition-all hover:scale-105 hover:bg-[#2d6a4f] dark:border-white/10 dark:bg-[#1b363d] dark:text-[#95d5b2] dark:hover:bg-[#244b55]"
              >
                <ChevronDown className="h-4 w-4 text-[#95d5b2] transition-transform group-hover:translate-y-0.5" />
                <span>Tampilkan Navigasi</span>
              </button>
            </div>
          )}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="dialectic-scrollbar flex-1 space-y-4 overflow-y-auto px-4 py-5 pr-2 sm:px-8 sm:pr-4"
          >
            {topicError && (
              <div className="animate-in fade-in flex items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs text-amber-900 duration-200 select-none">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>{topicError}</span>
                </div>
                {availableTopics.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const fallback =
                        availableTopics.find((t) => t.status === 'active') ||
                        availableTopics[0];
                      if (fallback?.id) {
                        void handleSwitchTopic(fallback.id);
                      }
                    }}
                    className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-amber-700"
                  >
                    Pilih Topik Tersedia
                  </button>
                )}
              </div>
            )}

            {messages.length === 0 && (
              <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center space-y-3 px-4 py-12 text-center select-none">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-transparent bg-[#16282d] text-[#95d5b2] shadow-md dark:border-white/10 dark:bg-[#152327]">
                  <Compass className="h-6 w-6" />
                </div>
                <h3 className="text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                  {activeTopic?.title || 'Sesi Dialektika Sokratis'}
                </h3>
                <p className="text-xs leading-relaxed text-[#16282d]/65 dark:text-[#8ea5a0]">
                  {activeTopic?.description ||
                    'Ketik pertanyaan atau pemahaman awalmu di bawah untuk memulai dialog nalar bersama Hermes.'}
                </p>
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const displayContent = isUser
                ? msg.content
                : sanitizeAiText(msg.content);
              const personaTheme =
                PERSONA_THEME[msg.persona as PersonaType] ||
                PERSONA_THEME.sokratis;
              return (
                <div
                  key={msg.id}
                  className={cn(
                    'flex w-full transition-all duration-300',
                    isUser ? 'justify-end' : 'justify-start'
                  )}
                >
                  {/* Message Container - Modern Card-Bubble */}
                  <div
                    className={cn(
                      'group relative text-xs leading-relaxed transition-all sm:text-sm',
                      isUser
                        ? 'ml-auto w-fit max-w-[85%] rounded-[20px] rounded-tr-xs bg-gradient-to-br from-[#1d4735] to-[#153828] px-4.5 py-3 text-white shadow-[0_2px_10px_-2px_rgba(27,67,50,0.25)] sm:max-w-[75%] sm:px-5 sm:py-3.5 dark:border dark:border-[#2d6a4f]/40 dark:from-[#235841] dark:to-[#1a4432]'
                        : cn(
                            'mr-auto w-fit max-w-[92%] rounded-[20px] rounded-tl-xs px-5 py-4 text-[#1a2e26] sm:max-w-[85%] sm:px-6 sm:py-4.5 lg:max-w-[80%] dark:text-[#e5ede9]',
                            personaTheme.bg,
                            personaTheme.shadow
                          )
                    )}
                  >
                    {/* User WhatsApp Indicator */}
                    {isUser && msg.channel === 'whatsapp' && (
                      <div className="mb-1 flex items-center gap-1 text-[10px] font-medium text-[#a3e6be]">
                        <Smartphone className="h-2.5 w-2.5" /> via WhatsApp
                      </div>
                    )}
                    {/* Assistant Channel/Soft-Mode Badges */}
                    {!isUser &&
                      (msg.channel === 'whatsapp' || msg.softMode) && (
                        <div className="mb-2 flex items-center justify-between pb-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {msg.channel === 'whatsapp' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#25d366]/15 px-2 py-0.5 text-[10px] font-semibold text-[#128c7e] dark:text-[#25d366]">
                                <Smartphone className="h-2.5 w-2.5 text-[#25d366]" />{' '}
                                WhatsApp
                              </span>
                            )}
                            {msg.softMode && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#4f46e5]/12 px-2 py-0.5 text-[10px] font-semibold text-[#4338ca] dark:bg-[#4f46e5]/20 dark:text-[#a5b4fc]">
                                <Moon className="h-2.5 w-2.5" /> Jam Tenang
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                    {/* Message Body with Clean Markdown Formatting */}
                    <SocraticMessageContent
                      content={displayContent}
                      isUser={isUser}
                    />

                    {/* Footer Action Bar */}
                    <div
                      className={cn(
                        'mt-2 flex items-center justify-between pt-2.5 text-[10px]',
                        isUser
                          ? 'text-white/60'
                          : 'text-[#16282d]/45 dark:text-[#8ea5a0]'
                      )}
                    >
                      {!isUser ? (
                        <div className="flex items-center gap-1.5 opacity-80 transition-opacity group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, displayContent)}
                            className="hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-[#16282d]/70 transition-colors hover:text-[#2d6a4f] dark:text-[#8ea5a0] dark:hover:text-[#52b788]"
                          >
                            {copiedId === msg.id ? (
                              <Check className="h-3 w-3 text-[#2d6a4f] dark:text-[#52b788]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>
                              {copiedId === msg.id
                                ? 'Tersalin'
                                : 'Salin Sintesis'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSaveToReflection(displayContent)}
                            className="hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 flex hidden items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-[#16282d]/70 transition-colors hover:text-[#2d6a4f] sm:flex dark:text-[#8ea5a0] dark:hover:text-[#52b788]"
                          >
                            <BookMarked className="h-3 w-3" />
                            <span>Simpan ke Refleksi</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          {msg.channel === 'whatsapp' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#95d5b2]">
                              <Smartphone className="h-2.5 w-2.5" /> via
                              WhatsApp
                            </span>
                          )}
                          {msg.softMode && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-white/60">
                              <Moon className="h-2.5 w-2.5" /> Jam Tenang
                            </span>
                          )}
                        </div>
                      )}

                      <span className="ml-auto font-mono text-[10px]">
                        {msg.timestamp}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Thinking State - Card-Bubble Floating Surface */}
            {isLoading && (
              <div className="mr-auto flex w-full justify-start transition-all duration-300">
                <div className="dark:border-white/08 rounded-[20px] rounded-tl-xs border border-transparent bg-white px-5 py-3 shadow-[0_2px_14px_-2px_rgba(27,67,50,0.08),0_1px_3px_rgba(0,0,0,0.04)] dark:bg-[#142327] dark:shadow-none">
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-[#2d6a4f] sm:text-[13px] dark:text-[#95d5b2]">
                    <span className="h-2 w-2 animate-ping rounded-full bg-[#2d6a4f] dark:bg-[#52b788]" />
                    <span>Menyusun tanggapan...</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Floating Jump to Bottom Button */}
          {showScrollBottomBtn && (
            <button
              type="button"
              onClick={() => {
                if (scrollRef.current) {
                  scrollRef.current.scrollTo({
                    top: scrollRef.current.scrollHeight,
                    behavior: 'smooth',
                  });
                  isAtBottomRef.current = true;
                  setShowScrollBottomBtn(false);
                }
              }}
              className="animate-in fade-in slide-in-from-bottom-2 absolute right-6 bottom-4 z-20 flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-[#16282d] px-3 py-1.5 text-xs font-medium text-white shadow-lg transition-all duration-200 select-none hover:bg-[#2d6a4f] hover:shadow-xl dark:bg-[#1f383f]"
              title="Lompat ke pesan terbaru"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Pesan Terbaru</span>
            </button>
          )}
        </div>

        {/* Streamlined Zen Command Bar */}
        <div className="dark:border-white/08 shrink-0 border-t border-[#ebe8e1] bg-[#fcf9f2] px-4 py-2.5 transition-colors duration-200 sm:px-6 sm:py-3 dark:bg-[#0c1416]">
          <div
            className={cn(
              'mx-auto transition-all duration-300',
              isCollapsed ? 'max-w-5xl' : 'max-w-3xl'
            )}
          >
            {/* Main Command Input Box - Compact Minimalist Capsule */}
            <div className="rounded-2xl border border-[#16282d]/12 bg-[#fcfbf9] p-2.5 shadow-2xs transition-all duration-200 focus-within:border-[#2d6a4f]/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#2d6a4f]/15 dark:border-white/10 dark:bg-[#16262a] dark:focus-within:bg-[#182a2f]">
              <textarea
                ref={textareaRef}
                rows={1}
                value={inputMessage}
                disabled={isLoading || isSwitchingTopic || !activeTopic?.id}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  !activeTopic?.id
                    ? 'Memuat kurikulum belajar...'
                    : isSwitchingTopic
                      ? 'Beralih topik...'
                      : isLoading
                        ? 'Sedang merenungkan balasan...'
                        : 'Diskusi dengan Nomadic Compass'
                }
                className="max-h-32 w-full resize-none overflow-y-auto border-0 bg-transparent px-1 py-0.5 text-xs leading-relaxed text-[#16282d] placeholder:text-[#16282d]/40 focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:text-[#e5ede9] dark:placeholder:text-[#8ea5a0]/50"
              />

              {/* Integrated Micro Toolbar */}
              <div className="border-[#16282d]/06 dark:border-white/08 mt-1 flex items-center justify-between gap-2 border-t pt-2">
                {/* Elegant Ghost Dialectic Shortcuts */}
                <div className="flex scrollbar-none items-center gap-1 overflow-x-auto py-0.5">
                  <button
                    type="button"
                    disabled={isLoading || isSwitchingTopic || !activeTopic?.id}
                    onClick={() =>
                      handleSelectPrompt(
                        'Tolong berikan analogi sederhana dari kehidupan sehari-hari untuk konsep: '
                      )
                    }
                    className="hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#16282d]/65 transition-colors hover:text-[#2d6a4f] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#94a8a4] dark:hover:text-[#52b788]"
                    title="Minta analogi sederhana"
                  >
                    <Sparkles className="h-3 w-3 text-[#2d6a4f] dark:text-[#52b788]" />
                    <span>Analogi</span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoading || isSwitchingTopic || !activeTopic?.id}
                    onClick={() =>
                      handleSelectPrompt(
                        'Apa jebakan umum atau anti-pattern yang sering terjadi saat mengimplementasikan: '
                      )
                    }
                    className="hover:bg-[#c05621]/08 dark:hover:bg-white/06 inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#16282d]/65 transition-colors hover:text-[#c05621] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#94a8a4] dark:hover:text-[#fb923c]"
                    title="Cari tahu jebakan umum"
                  >
                    <AlertTriangle className="h-3 w-3 text-[#c05621] dark:text-[#fb923c]" />
                    <span>Jebakan</span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoading || isSwitchingTopic || !activeTopic?.id}
                    onClick={() =>
                      handleSelectPrompt(
                        'Tolong berikan contoh kode atau konfigurasi minimal untuk: '
                      )
                    }
                    className="hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#16282d]/65 transition-colors hover:text-[#2d6a4f] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#94a8a4] dark:hover:text-[#52b788]"
                    title="Minta kode minimal siap uji"
                  >
                    <Code2 className="h-3 w-3 text-[#2d6a4f] dark:text-[#52b788]" />
                    <span>Kode Minimal</span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoading || isSwitchingTopic || !activeTopic?.id}
                    onClick={() =>
                      handleSelectPrompt(
                        'Tolong uji pemahaman saya tentang materi ini dengan pertanyaan sokratis bertahap.'
                      )
                    }
                    className="hover:bg-[#16282d]/06 dark:hover:bg-white/06 inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#16282d]/65 transition-colors hover:text-[#16282d] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#94a8a4] dark:hover:text-[#e5ede9]"
                    title="Uji pemahaman bertahap"
                  >
                    <HelpCircle className="h-3 w-3 text-[#16282d]/50 dark:text-[#8ea5a0]" />
                    <span>Uji Sokratis</span>
                  </button>
                </div>

                {/* Right controls: Character Counter & Compact ArrowUp Send Button */}
                <div className="flex shrink-0 items-center gap-2">
                  {inputMessage.length > 0 && (
                    <div className="hidden items-center gap-1 font-mono text-[10px] text-[#16282d]/45 sm:flex dark:text-[#8ea5a0]">
                      <span
                        className={cn(
                          inputMessage.length > 1300
                            ? 'font-bold text-[#c05621]'
                            : ''
                        )}
                      >
                        {`${inputMessage.length}/1.5k`}
                      </span>
                    </div>
                  )}

                  <Button
                    type="button"
                    disabled={
                      isLoading ||
                      isSwitchingTopic ||
                      !activeTopic?.id ||
                      !inputMessage.trim()
                    }
                    onClick={() => handleSendMessage()}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#16282d] p-0 text-white shadow-xs transition-all hover:bg-[#2d6a4f] disabled:opacity-30 disabled:hover:bg-[#16282d] dark:bg-[#2d6a4f] dark:hover:bg-[#388e68]"
                    title="Kirim (Enter)"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Resizable Splitter Divider (Notebook LM Inspired) */}
      {!isCollapsed && (
        <div
          onMouseDown={() => setIsDragging(true)}
          onTouchStart={() => setIsDragging(true)}
          onDoubleClick={toggleCollapse}
          title="Tarik untuk mengubah ukuran panel, klik ganda untuk menciutkan"
          className={cn(
            'group relative z-20 -mr-0.5 flex w-2 cursor-col-resize touch-none items-center justify-center transition-all select-none hover:w-2.5',
            isDragging
              ? 'w-2.5 bg-[#2d6a4f]'
              : 'border-r border-[#ebe8e1] bg-transparent hover:bg-[#2d6a4f]/20 dark:border-white/10'
          )}
        >
          {/* Visual Grip Handle */}
          <div
            className={cn(
              'h-8 w-1 rounded-full transition-colors',
              isDragging
                ? 'bg-white'
                : 'bg-[#16282d]/20 group-hover:bg-[#2d6a4f] dark:bg-white/20'
            )}
          />
        </div>
      )}

      {/* Right Stage: Either Icon-Only Rail or Resizable Sidebar */}
      {isCollapsed ? (
        /* Collapsed Icon-Only Vertical Rail (56px) */
        <aside className="flex w-14 shrink-0 flex-col items-center gap-4 border-l border-[#ebe8e1] bg-white py-4 text-[#16282d] shadow-2xs transition-all duration-300 select-none dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]">
          {/* Expand Trigger Button */}
          <button
            type="button"
            onClick={expandSidebar}
            title="Perluas Panel Konteks Belajar (Notebook Mode)"
            className="group flex h-9 w-9 items-center justify-center rounded-xl bg-[#f6f3ec] text-[#16282d] shadow-2xs transition-all hover:bg-[#16282d] hover:text-[#fcf9f2] dark:bg-[#18282c] dark:text-[#e5ede9] dark:hover:bg-[#2d6a4f]"
          >
            <ChevronLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          </button>

          <div className="bg-[#16282d]/08 my-0.5 h-px w-6 dark:bg-white/10" />

          {/* Quick Icon Actions / Tooltips */}
          <div className="flex w-full flex-col items-center gap-3">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                handleSelectPrompt(
                  'Berikan satu skenario masalah nyata di mana konsep ini harus diterapkan.'
                );
              }}
              title="Pintasan Cepat: Tantang Kasus Nyata"
              className="border-[#16282d]/08 flex h-9 w-9 items-center justify-center rounded-xl border bg-white text-[#2d6a4f] shadow-2xs transition-colors hover:bg-[#f6f3ec] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-[#142327] dark:text-[#95d5b2] dark:hover:bg-[#1a2d32]"
            >
              <Layers className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                handleSelectPrompt(
                  'Tolong uji pemahaman saya tentang konsep ini dengan pertanyaan reflektif bertahap.'
                );
              }}
              title="Pintasan Cepat: Uji Pemahaman Sokratis"
              className="border-[#16282d]/08 flex h-9 w-9 items-center justify-center rounded-xl border bg-white text-[#2d6a4f] shadow-2xs transition-colors hover:bg-[#f6f3ec] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-[#142327] dark:text-[#95d5b2] dark:hover:bg-[#1a2d32]"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                handleSelectPrompt(
                  'Berikan analogi sederhana dari kehidupan sehari-hari untuk menjelaskan konsep ini.'
                );
              }}
              title="Pintasan Cepat: Jelaskan Analogi Sehari-hari"
              className="border-[#16282d]/08 flex h-9 w-9 items-center justify-center rounded-xl border bg-white text-[#16282d]/70 shadow-2xs transition-colors hover:bg-[#f6f3ec] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-[#142327] dark:text-[#e5ede9]/70 dark:hover:bg-[#1a2d32]"
            >
              <Sparkles className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                handleSelectPrompt(
                  'Tolong jelaskan konsep ini secara komprehensif dari dasar sampai tuntas tanpa tanya balik.'
                );
              }}
              title="Pintasan Cepat: Kuliah Langsung (Tuntas)"
              className="border-[#16282d]/08 flex h-9 w-9 items-center justify-center rounded-xl border bg-white text-[#16282d]/70 shadow-2xs transition-colors hover:bg-[#f6f3ec] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-[#142327] dark:text-[#e5ede9]/70 dark:hover:bg-[#1a2d32]"
            >
              <BookOpen className="h-4 w-4" />
            </button>
          </div>

          {/* Bottom Meta Cost Capsule Icon */}
          <div className="mt-auto flex flex-col items-center gap-2">
            <div
              title="Ruang Belajar Privat & Terenkripsi"
              className="flex h-8 w-8 cursor-help items-center justify-center rounded-lg border border-[#2d6a4f]/20 bg-[#f4efe4] text-[#2d6a4f] dark:border-[#52b788]/30 dark:bg-[#142327] dark:text-[#95d5b2]"
            >
              <ShieldCheck className="h-4 w-4" />
            </div>
          </div>
        </aside>
      ) : (
        /* Expanded Resizable Bento Learning Sidebar */
        <div
          style={{ width: `${sidebarWidth}px` }}
          className={cn(
            'flex h-full shrink-0 flex-col overflow-hidden border-l border-[#ebe8e1] dark:border-white/10',
            isDragging ? 'transition-none' : 'transition-[width] duration-200'
          )}
        >
          <LearningContextSidebar
            activeTopic={activeTopic?.title}
            topicId={activeTopic?.id || selectedTopicId || undefined}
            topicDescription={activeTopic?.description}
            availableTopics={availableTopics}
            pedagogicalFlow={pedagogicalFlow}
            isSwitchingTopic={isSwitchingTopic}
            onSwitchTopic={handleSwitchTopic}
            subtopics={activeTopic?.subtopics}
            coveredSubtopics={activeTopic?.coveredSubtopics}
            modules={activeTopic?.modules}
            isCompleted={activeTopic?.isCompleted}
            score={activeTopic?.score}
            hermesStatus={hermesStatus}
            onCollapse={toggleCollapse}
            vault={vault}
            onOpenVault={() => setIsVaultDrawerOpen(true)}
            onOpenQuiz={() => {
              setChatQuiz(null);
              setQuizMode('zen');
              setIsQuizModalOpen(true);
            }}
            onOpenActiveRecall={() => {
              setChatQuiz(null);
              setQuizMode('active-recall');
              setIsQuizModalOpen(true);
            }}
            onSelectPrompt={(promptText) => {
              setInputMessage(promptText);
              textareaRef.current?.focus();
            }}
          />
        </div>
      )}

      {/* Kuis Modul 03: mode zen (3 MCQ + esai) atau active-recall (N MCQ + esai) */}
      {isQuizModalOpen && (
        <ZenFocusQuizModal
          isOpen={isQuizModalOpen}
          mode={quizMode}
          initialQuiz={chatQuiz}
          onClose={() => {
            setIsQuizModalOpen(false);
            setChatQuiz(null);
            setQuizMode('zen');
          }}
          topicId={activeTopic?.id || selectedTopicId || undefined}
          topicTitle={activeTopic?.title}
          onCompleted={async (_score, _answer, passed) => {
            if (passed) {
              toast.success(
                'Retensi nalar tervalidasi! Modul 03 (Ngroso) paripurna.'
              );
            } else {
              toast.info(
                'Hasil kuis tersimpan. Modul 03 baru disahkan bila Modul 02 (Nglakoni) terverifikasi dan skor memenuhi ambang.'
              );
            }
            const targetTopicId = activeTopic?.id || selectedTopicId || undefined;
            await fetchHistory(targetTopicId);
            await refreshVault(targetTopicId);
          }}
        />
      )}

      {isVaultDrawerOpen && (
        <BrainKnowledgeVaultDrawer
          isOpen={isVaultDrawerOpen}
          onClose={() => setIsVaultDrawerOpen(false)}
          vault={vault}
          onStartRecallQuiz={() => {
            setIsVaultDrawerOpen(false);
            setChatQuiz(null);
            setQuizMode('active-recall');
            setIsQuizModalOpen(true);
          }}
        />
      )}
    </div>
  );
}
