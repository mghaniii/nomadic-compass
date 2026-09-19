'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Sparkles,
  RotateCcw,
  Copy,
  Check,
  Zap,
  ShieldCheck,
  BookMarked,
  Layers,
  PanelRightClose,
  PanelRightOpen,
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
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModeToggle } from '@/components/layout/mode-toggle';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  LearningContextSidebar,
  type HermesStatusData,
  type TopicSummary,
  type PedagogicalFlowData,
} from './learning-context-sidebar';
import { ZenFocusQuizModal } from '@/components/horizon/zen-focus-quiz-modal';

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
  timestamp: string;
}

const PERSONA_CONFIG: Record<
  PersonaType,
  { label: string; badge: string; tagline: string; roleDesc: string; icon: React.ElementType }
> = {
  sokratis: {
    label: 'Pamong Sokratis',
    badge: '/sokratis',
    tagline: 'Reflektif & Dialektis',
    roleDesc: 'Membimbing melalui pertanyaan terarah tanpa memberi contekan instan.',
    icon: HelpCircle,
  },
  santai: {
    label: 'Teman Santai',
    badge: '/santai',
    tagline: 'Kasual & Luwes',
    roleDesc: 'Analogi kopi dan obrolan hangat layaknya teman satu meja belajar.',
    icon: Sparkles,
  },
  sarkas: {
    label: 'Coach Pedas',
    badge: '/sarkas',
    tagline: 'Tough-Love Disiplin',
    roleDesc: 'Sentilan tajam cerdas untuk mendobrak kebiasaan menunda dan malas.',
    icon: Zap,
  },
  lecture: {
    label: 'Kuliah Langsung',
    badge: 'Direct Mode',
    tagline: 'Tuntas & Lugas',
    roleDesc: 'Penjelasan komprehensif dari hulu ke hilir tanpa pertanyaan balik.',
    icon: BookOpen,
  },
};

const PERSONA_THEME: Record<
  PersonaType,
  { bg: string; shadow: string; badgeBg: string; badgeText: string }
> = {
  sokratis: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow: 'shadow-[0_2px_14px_-2px_rgba(27,67,50,0.07),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#2d6a4f]/08 dark:bg-[#2d6a4f]/25',
    badgeText: 'text-[#2d6a4f] dark:text-[#95d5b2]',
  },
  santai: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow: 'shadow-[0_2px_14px_-2px_rgba(217,119,6,0.08),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#d97706]/10 dark:bg-[#d97706]/25',
    badgeText: 'text-[#b45309] dark:text-[#fcd34d]',
  },
  sarkas: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow: 'shadow-[0_2px_14px_-2px_rgba(225,29,72,0.08),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#e11d48]/10 dark:bg-[#e11d48]/25',
    badgeText: 'text-[#be123c] dark:text-[#fda4af]',
  },
  lecture: {
    bg: 'bg-white dark:bg-[#142327] border border-transparent dark:border-white/08',
    shadow: 'shadow-[0_2px_14px_-2px_rgba(79,70,229,0.08),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-none',
    badgeBg: 'bg-[#4f46e5]/10 dark:bg-[#4f46e5]/25',
    badgeText: 'text-[#4338ca] dark:text-[#a5b4fc]',
  },
};

const INITIAL_MESSAGES: DialogMessage[] = [];

// Cache key diisolasi per topik agar riwayat antar topik tidak saling tercampur
const getMessagesKey = (topicId?: string | null) =>
  topicId ? `wacrm:socratic:messages:${topicId}` : null;

function renderFormattedInline(text: string, keyPrefix: string, isUser: boolean): React.ReactNode[] {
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
            isUser ? 'text-white font-bold' : 'text-[#122024] dark:text-[#f8fcf9] font-bold'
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
            'font-mono text-[11px] sm:text-xs px-1.5 py-0.5 rounded-md font-medium inline-block my-0.5 align-baseline',
            isUser
              ? 'bg-white/20 text-[#a3e6be]'
              : 'bg-[#f4efe4] dark:bg-white/10 text-[#1b4332] dark:text-[#95d5b2]'
          )}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={key} className={cn('italic', isUser ? 'text-white/90' : 'text-[#16282d]/85 dark:text-[#e5ede9]/90')}>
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
                'text-[13.5px] sm:text-[14px] font-bold mt-3.5 mb-1.5 tracking-tight',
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
                'text-[15px] sm:text-base font-bold mt-4 mb-2 tracking-tight flex items-center gap-1.5',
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
            <div key={lineKey} className="flex items-start gap-2.5 pl-1 sm:pl-2 my-1">
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full mt-2 shrink-0',
                  isUser ? 'bg-white/80' : 'bg-[#2d6a4f] dark:bg-[#52b788]'
                )}
              />
              <div
                className={cn(
                  'flex-1 text-[13.5px] sm:text-[14.5px] leading-[1.7]',
                  isUser ? 'text-white/95' : 'text-[#1a2e26] dark:text-[#e5ede9]'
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
            <div key={lineKey} className="flex items-start gap-2.5 pl-1 sm:pl-2 my-1">
              <span
                className={cn(
                  'font-mono text-[10.5px] font-bold px-1.5 py-0.2 rounded-md mt-0.5 shrink-0 select-none',
                  isUser ? 'bg-white/20 text-white' : 'bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/30 text-[#2d6a4f] dark:text-[#95d5b2]'
                )}
              >
                {numMatch[1]}
              </span>
              <div
                className={cn(
                  'flex-1 text-[13.5px] sm:text-[14.5px] leading-[1.7]',
                  isUser ? 'text-white/95' : 'text-[#1a2e26] dark:text-[#e5ede9]'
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
              'font-sans text-[13.5px] sm:text-[14.5px] leading-[1.7] tracking-normal',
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

function SocraticMessageContent({ content, isUser }: { content: string; isUser?: boolean }) {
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
        className="my-3 rounded-xl overflow-hidden bg-[#0e181b] text-[#fcf9f2] shadow-sm text-left border border-white/06"
      >
        <div className="flex items-center justify-between px-3.5 py-2 bg-[#091012] text-[11px] font-mono text-white/50 select-none">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 opacity-60">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f56]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#27c93f]" />
            </div>
            <span className="uppercase font-semibold tracking-wider text-[#95d5b2] text-[10px] ml-1.5">
              {lang}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(codeContent);
              toast.success('Potongan kode berhasil disalin');
            }}
            className="hover:text-white transition-colors flex items-center gap-1 font-sans text-[11px] px-2 py-0.5 rounded hover:bg-white/10"
          >
            <Copy className="w-3 h-3 text-[#95d5b2]" />
            <span>Salin Kode</span>
          </button>
        </div>
        <pre className="p-3.5 text-xs sm:text-[13px] font-mono overflow-x-auto leading-relaxed text-[#e2f5ee]">
          <code>{codeContent}</code>
        </pre>
      </div>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    blocks.push(renderTextSection(content.slice(lastIndex), `sec-${lastIndex}`, !!isUser));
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
  modules: Array<{ moduleNumber: string; title: string; status: string; typeLabel?: string }>;
}

interface SocraticDialogViewProps {
  initialTopicId?: string;
}

export function SocraticDialogView({
  initialTopicId,
}: SocraticDialogViewProps = {}) {
  const searchParams = useSearchParams();
  // Prioritas: prop > URL query param
  const urlTopicId = searchParams?.get('topicId') ?? null;
  const urlRefContext = searchParams?.get('refContext') ?? null;
  const [activePersona, setActivePersona] = useState<PersonaType>('sokratis');
  const [activeTopic, setActiveTopic] = useState<ActiveTopicState | null>(null);
  const [availableTopics, setAvailableTopics] = useState<TopicSummary[]>([]);
  const [pedagogicalFlow, setPedagogicalFlow] = useState<PedagogicalFlowData | undefined>(undefined);
  const [hermesStatus, setHermesStatus] = useState<HermesStatusData | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(
    initialTopicId ?? urlTopicId ?? null
  );
  const [topicError, setTopicError] = useState<string | null>(null);
  const [isSwitchingTopic, setIsSwitchingTopic] = useState(false);
  const [messages, setMessages] = useState<DialogMessage[]>(INITIAL_MESSAGES);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isQuizModalOpen, setIsQuizModalOpen] = useState(false);

  // Executive Persona Dropdown Menu State
  const [isPersonaMenuOpen, setIsPersonaMenuOpen] = useState(false);
  const personaMenuRef = useRef<HTMLDivElement>(null);

  // Close persona menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (personaMenuRef.current && !personaMenuRef.current.contains(event.target as Node)) {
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
  const [sidebarWidth, setSidebarWidth] = useState<number>(DEFAULT_SIDEBAR_WIDTH);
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

  // Sync selectedTopicId when URL query param or initialTopicId changes
  useEffect(() => {
    const targetId = initialTopicId ?? urlTopicId;
    if (targetId && targetId !== selectedTopicId) {
      setSelectedTopicId(targetId);
    }
  }, [initialTopicId, urlTopicId, selectedTopicId]);

  // Prepopulate inputMessage when refContext is passed from Brain Knowledge Vault
  useEffect(() => {
    if (urlRefContext) {
      setInputMessage(urlRefContext);
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
    }
  }, [urlRefContext]);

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
  const fetchHistory = async (targetTopicId?: string, signal?: AbortSignal) => {
    // Selalu gunakan topicId yang eksplisit — jangan pernah biarkan server memilih topik sendiri
    const resolvedTopicId = targetTopicId ?? selectedTopicId;
    if (!resolvedTopicId) {
      // Jika tidak ada topicId sama sekali, ambil daftar topik lalu auto-select topik aktif/pertama
      try {
        const res = await fetch('/api/horizon/chat?listOnly=true', { signal });
        if (!isMountedRef.current) return;
        if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/inbox')) return;

        if (res.ok) {
          const json = await res.json();
          if (!isMountedRef.current) return;
          if (json?.data?.availableTopics && Array.isArray(json.data.availableTopics) && json.data.availableTopics.length > 0) {
            setAvailableTopics(json.data.availableTopics);
            // Auto-select topic: cari yang status === 'active', atau ambil yang pertama
            const defaultTopic =
              json.data.availableTopics.find((t: TopicSummary) => t.status === 'active') ||
              json.data.availableTopics[0];
            if (defaultTopic?.id && isMountedRef.current) {
              setSelectedTopicId(defaultTopic.id);
              void fetchHistory(defaultTopic.id, signal);
              return;
            }
          }
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        // Ignored
      }
      return;
    }

    currentFetchTopicRef.current = resolvedTopicId;

    try {
      const res = await fetch(`/api/horizon/chat?topicId=${resolvedTopicId}`, { signal });
      if (!isMountedRef.current) return;
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/inbox')) return;

      if (!res.ok) {
        if (res.status === 404) {
          setTopicError('Topik kurikulum tidak ditemukan atau telah diarsipkan.');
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

      if (json?.data?.availableTopics && Array.isArray(json.data.availableTopics)) {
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
        setMessages((prev) => {
          if (
            prev.length === serverMessages.length &&
            prev[prev.length - 1]?.id === serverMessages[serverMessages.length - 1]?.id
          ) {
            return prev;
          }
          return serverMessages;
        });
        try {
          const cacheKey = getMessagesKey(resolvedTopicId);
          if (cacheKey) localStorage.setItem(cacheKey, JSON.stringify(serverMessages));
        } catch {
          // Ignored
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.warn('[Unified Memory] Sync note:', err);
      if (isMountedRef.current) {
        setTopicError('Gagal menyinkronkan memori dialog dengan server.');
      }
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
        coveredSubtopics: prev?.id === targetTopic.id ? prev.coveredSubtopics : [],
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
            !m.content?.includes('apa komponen terpenting yang sedang Anda bangun saat ini')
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

    // Background sync interval — hanya jalan jika ada topicId aktif, tidak sedang transisi, dan mounted
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden && selectedTopicId && !isSwitchingTopic && isMountedRef.current) {
        void fetchHistory(selectedTopicId, abortController.signal);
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
        if (active && !(error instanceof DOMException && error.name === 'AbortError')) {
          setHermesStatus((previous) => previous
            ? { ...previous, apiStatus: 'offline', workerStatus: 'unknown' }
            : null);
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
        if (!isNaN(parsed) && parsed >= MIN_SIDEBAR_WIDTH && parsed <= MAX_SIDEBAR_WIDTH) {
          setSidebarWidth(parsed);
        }
      }
      const savedCollapsed = localStorage.getItem('wacrm:socratic:sidebar-collapsed');
      if (savedCollapsed !== null) {
        setIsCollapsed(savedCollapsed === 'true');
      }
    } catch {
      // Ignored in SSR
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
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
      return next;
    });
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
        const clamped = Math.max(MIN_SIDEBAR_WIDTH, Math.min(maxAllowed, newWidth));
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
          localStorage.setItem('wacrm:socratic:sidebar-width', String(sidebarWidth));
          localStorage.setItem('wacrm:socratic:sidebar-collapsed', String(isCollapsed));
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
      const drafts = JSON.parse(localStorage.getItem('wacrm:reflections:drafts') || '[]');
      drafts.push({
        id: `draft-${Date.now()}`,
        content: text,
        savedAt: new Date().toISOString(),
      });
      localStorage.setItem('wacrm:reflections:drafts', JSON.stringify(drafts));
    } catch {
      // Ignored
    }
    toast.success('Sintesis ditandai untuk dimasukkan ke Jurnal Refleksi Fajar.');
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
      toast.error('Pilih topik kurikulum terlebih dahulu sebelum memulai dialog.');
      return;
    }

    if (textToSend.length > 1500) {
      toast.error('Pesan melebihi batas maksimal 1.500 karakter.');
      return;
    }

    // Slash command interceptor: e.g. /sokratis, /santai, /sarkas, /lecture, /kuliah
    let personaToUse = activePersona;
    const slashMatch = textToSend.match(/^(\/(sokratis|santai|sarkas|lecture|kuliah))\b\s*/i);

    if (slashMatch) {
      const rawCmd = slashMatch[2].toLowerCase();
      const mappedPersona: PersonaType = rawCmd === 'kuliah' ? 'lecture' : (rawCmd as PersonaType);
      personaToUse = mappedPersona;
      setActivePersona(mappedPersona);
      textToSend = textToSend.slice(slashMatch[0].length).trim();
      toast.success(`Mode persona dialihkan: ${PERSONA_CONFIG[mappedPersona].label}`);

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
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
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
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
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
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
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

      if (activeTopic && json.data) {
        setActiveTopic((prev) =>
          prev
            ? {
                ...prev,
                coveredSubtopics: json.data.coveredSubtopics || prev.coveredSubtopics,
                score: typeof json.data.score === 'number' ? json.data.score : prev.score,
                isCompleted: Boolean(json.data.isCompleted),
              }
            : null
        );

        setPedagogicalFlow((prev) => {
          if (!prev) return prev;
          const isPassed = Boolean(json.data.isCompleted) || prev.ngerti.isPassed;
          return {
            ...prev,
            ngerti: {
              ...prev.ngerti,
              isPassed,
              score: typeof json.data.score === 'number' ? json.data.score : prev.ngerti.score,
              coveredCount: json.data.coveredSubtopics?.length || prev.ngerti.coveredCount,
            },
            nglakoni: {
              ...prev.nglakoni,
              isUnlocked: isPassed,
              status: prev.nglakoni.status === 'locked' && isPassed ? 'ready' : prev.nglakoni.status,
            },
          };
        });
      }

      if (json.data?.isCompleted) {
        toast.success('Luar biasa! Evaluasi Sokratis tuntas dan Modul 02 kini terbuka!');
      } else if (json.data?.evaluation?.status === 'queued') {
        toast.info('Jawaban menjadi kandidat. Hermes sedang menjalankan validasi mendalam.');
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
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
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

  const handleResetDialog = () => {
    setMessages(INITIAL_MESSAGES);
    try {
      // Hapus hanya cache topik yang aktif saat ini
      const cacheKey = getMessagesKey(activeTopic?.id ?? selectedTopicId);
      if (cacheKey) localStorage.removeItem(cacheKey);
    } catch {
      // Ignored
    }
    toast.info('Sesi dialektika telah disegarkan ke topik baru.');
  };

  return (
    <div className="flex-1 flex h-full overflow-hidden bg-[#fcf9f2] dark:bg-[#0c1416] transition-colors duration-200">
      {/* Center Conversational Stage */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Executive Unified Header Strip */}
        <div
          className={cn(
            "px-3 sm:px-6 border-b border-[#ebe8e1] dark:border-white/08 bg-[#fcf9f2] dark:bg-[#0c1416] flex items-center justify-between gap-2.5 select-none shrink-0 z-30 transition-all duration-300 ease-in-out",
            isNavbarHidden
              ? "max-h-0 py-0 border-b-0 opacity-0 pointer-events-none overflow-hidden"
              : "max-h-28 py-2.5 opacity-100"
          )}
        >
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* Mobile Hamburger Drawer Trigger */}
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('open-sidebar'));
              }}
              className="lg:hidden w-8 h-8 rounded-xl bg-[#f6f3ec] dark:bg-[#16262a] hover:bg-[#16282d] text-[#16282d] dark:text-[#e5ede9] hover:text-white flex items-center justify-center transition-colors border border-[#16282d]/10 dark:border-white/10 shrink-0"
              title="Buka Menu Navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Persona Selector Dropdown Pill */}
            <div ref={personaMenuRef} className="relative">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => setIsPersonaMenuOpen(!isPersonaMenuOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#f6f3ec] dark:bg-[#16262a] hover:bg-[#ebe8e1] dark:hover:bg-[#1c2e33] border border-[#16282d]/10 dark:border-white/10 text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] transition-all shadow-2xs group disabled:opacity-60 disabled:cursor-not-allowed"
                title="Ganti gaya dialektika pamong"
              >
                <div className="w-5 h-5 rounded-lg bg-[#16282d] dark:bg-[#1b363d] text-[#95d5b2] flex items-center justify-center shrink-0 shadow-2xs">
                  <Sparkles className="w-3 h-3" />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#16282d]/45 dark:text-[#8ea5a0] uppercase tracking-wider font-mono hidden md:inline">
                    Persona:
                  </span>
                  <span className="font-bold text-[#16282d] dark:text-[#e5ede9]">
                    {PERSONA_CONFIG[activePersona].label}
                  </span>
                </div>
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/30 text-[#2d6a4f] dark:text-[#95d5b2]">
                  {PERSONA_CONFIG[activePersona].badge}
                </span>
                <ChevronDown
                  className={cn(
                    'w-3.5 h-3.5 text-[#16282d]/50 dark:text-[#8ea5a0] transition-transform duration-200',
                    isPersonaMenuOpen ? 'rotate-180 text-[#16282d] dark:text-white' : ''
                  )}
                />
              </button>

              {/* Floating Persona Menu Modal/Card */}
              {isPersonaMenuOpen && (
                <div className="absolute left-0 top-full mt-2 w-76 sm:w-84 bg-white dark:bg-[#142327] border border-[#16282d]/10 dark:border-white/10 rounded-2xl shadow-xl p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150 text-[#16282d] dark:text-[#e5ede9]">
                  <div className="px-3 py-2 border-b border-[#16282d]/06 dark:border-white/08 mb-1">
                    <p className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Gaya Dialektika Pamong</p>
                    <p className="text-[10px] text-[#16282d]/50 dark:text-[#8ea5a0] leading-normal">
                      Pilih pendekatan pedagogis yang paling tepat untuk ritme belajarmu hari ini.
                    </p>
                  </div>

                  <div className="space-y-1">
                    {(Object.keys(PERSONA_CONFIG) as PersonaType[]).map((key) => {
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
                            'w-full text-left p-2.5 rounded-xl flex items-start gap-3 transition-colors',
                            isSelected
                              ? 'bg-[#f4efe4] dark:bg-[#1d353b] text-[#16282d] dark:text-[#e5ede9] border border-[#2d6a4f]/20'
                              : 'hover:bg-[#f6f3ec] dark:hover:bg-white/06 text-[#16282d]/80 dark:text-[#94a8a4] border border-transparent'
                          )}
                        >
                          <div
                            className={cn(
                              'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                              isSelected
                                ? 'bg-[#16282d] text-[#95d5b2]'
                                : 'bg-white dark:bg-[#1a2d32] border border-[#16282d]/10 dark:border-white/10 text-[#16282d]/60 dark:text-[#8ea5a0]'
                            )}
                          >
                            <IconComponent className="w-3.5 h-3.5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] truncate">
                                {cfg.label}
                              </span>
                              <span
                                className={cn(
                                  'text-[9px] font-mono px-1.5 py-0.2 rounded font-bold uppercase shrink-0',
                                  isSelected
                                    ? 'bg-[#2d6a4f] text-white'
                                    : 'bg-[#16282d]/06 dark:bg-white/10 text-[#16282d]/50 dark:text-[#8ea5a0]'
                                )}
                              >
                                {cfg.badge}
                              </span>
                            </div>
                            <p className="text-[10px] text-[#2d6a4f] dark:text-[#52b788] font-medium font-sans">
                              {cfg.tagline}
                            </p>
                            <p className="text-[10px] text-[#16282d]/55 dark:text-[#8ea5a0] line-clamp-2 mt-0.5 leading-snug">
                              {cfg.roleDesc}
                            </p>
                          </div>
                          {isSelected && (
                            <Check className="w-4 h-4 text-[#2d6a4f] dark:text-[#52b788] shrink-0 mt-1" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f4efe4] dark:bg-[#16262a] border border-[#2d6a4f]/15 dark:border-[#52b788]/20 text-[11px] font-mono text-[#2d6a4f] dark:text-[#95d5b2]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2d6a4f] dark:bg-[#52b788] animate-pulse" />
              <span className="font-semibold">Satu Ingatan Aktif</span>
              <span className="text-[#16282d]/25 dark:text-white/20">&bull;</span>
              <span className="text-[10px] text-[#16282d]/50 dark:text-[#8ea5a0]">Web & WA Sync</span>
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={handleResetDialog}
              title="Mulai Topik Baru (Segarkan Sesi)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#16282d]/60 dark:text-[#94a8a4] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:bg-[#16282d]/05 dark:hover:bg-white/06 border border-[#16282d]/08 dark:border-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-[11px]">Topik Baru</span>
            </button>

            {/* Notebook-Style Collapse/Expand Button */}
            <button
              type="button"
              onClick={toggleCollapse}
              title={isCollapsed ? 'Buka Panel Konteks Belajar' : 'Ciutkan ke Bilah Ikon (Layar Luas)'}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border',
                isCollapsed
                  ? 'bg-[#2d6a4f] text-white border-[#2d6a4f] shadow-xs hover:bg-[#24543f]'
                  : 'bg-white dark:bg-[#142327] text-[#16282d]/70 dark:text-[#94a8a4] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:bg-[#16282d]/05 dark:hover:bg-white/06 border-[#16282d]/10 dark:border-white/10 shadow-2xs'
              )}
            >
              {isCollapsed ? (
                <>
                  <PanelRightOpen className="w-3.5 h-3.5 text-[#95d5b2]" />
                  <span className="hidden sm:inline">Buka Konteks</span>
                </>
              ) : (
                <>
                  <PanelRightClose className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Layar Luas</span>
                </>
              )}
            </button>

            {/* Zen Mode: Hide Navbar Button */}
            <button
              type="button"
              onClick={handleToggleNavbar}
              title="Sembunyikan Navbar Atas (Mode Zen)"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#16282d]/60 dark:text-[#94a8a4] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:bg-[#16282d]/05 dark:hover:bg-white/06 border border-[#16282d]/08 dark:border-white/10 transition-colors cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span className="hidden lg:inline text-[11px]">Sembunyikan</span>
            </button>

            <ModeToggle className="h-8 w-8 rounded-lg bg-[#f6f3ec] dark:bg-[#16262a] border border-[#16282d]/08 dark:border-white/10" />
          </div>
        </div>

        {/* Message Stream Canvas Container with Interactive Scrollbar */}
        <div className="relative flex-1 flex flex-col min-h-0">
          {/* Floating Pill Trigger to Restore Hidden Navbar */}
          {isNavbarHidden && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50">
              <button
                type="button"
                onClick={handleToggleNavbar}
                title="Tampilkan kembali Navbar Atas"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#16282d] text-white dark:bg-[#1b363d] dark:text-[#95d5b2] shadow-xl border border-black/10 dark:border-white/10 text-xs font-semibold hover:scale-105 hover:bg-[#2d6a4f] dark:hover:bg-[#244b55] transition-all cursor-pointer group"
              >
                <ChevronDown className="w-4 h-4 text-[#95d5b2] group-hover:translate-y-0.5 transition-transform" />
                <span>Tampilkan Navigasi</span>
              </button>
            </div>
          )}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 space-y-4 dialectic-scrollbar pr-2 sm:pr-4"
          >
          {topicError && (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-900 text-xs select-none animate-in fade-in duration-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{topicError}</span>
              </div>
              {availableTopics.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const fallback = availableTopics.find((t) => t.status === 'active') || availableTopics[0];
                    if (fallback?.id) {
                      void handleSwitchTopic(fallback.id);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold transition-colors shrink-0 text-[11px]"
                >
                  Pilih Topik Tersedia
                </button>
              )}
            </div>
          )}

          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center px-4 py-12 max-w-md mx-auto space-y-3 select-none">
              <div className="w-12 h-12 rounded-2xl bg-[#16282d] dark:bg-[#152327] border border-transparent dark:border-white/10 text-[#95d5b2] flex items-center justify-center shadow-md">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                {activeTopic?.title || 'Sesi Dialektika Sokratis'}
              </h3>
              <p className="text-xs text-[#16282d]/65 dark:text-[#8ea5a0] leading-relaxed">
                {activeTopic?.description || 'Ketik pertanyaan atau pemahaman awalmu di bawah untuk memulai dialog nalar bersama Hermes.'}
              </p>
            </div>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const personaCfg = PERSONA_CONFIG[msg.persona as PersonaType] || PERSONA_CONFIG.sokratis;
            const personaTheme = PERSONA_THEME[msg.persona as PersonaType] || PERSONA_THEME.sokratis;
            return (
              <div
                key={msg.id}
                className={cn(
                  'flex transition-all duration-300 w-full',
                  isUser ? 'justify-end' : 'justify-start'
                )}
              >
                {/* Message Container - Modern Card-Bubble */}
                <div
                  className={cn(
                    'text-xs sm:text-sm leading-relaxed relative group transition-all',
                    isUser
                      ? 'w-fit max-w-[85%] sm:max-w-[75%] px-4.5 py-3 sm:px-5 sm:py-3.5 rounded-[20px] rounded-tr-xs bg-gradient-to-br from-[#1d4735] to-[#153828] dark:from-[#235841] dark:to-[#1a4432] text-white shadow-[0_2px_10px_-2px_rgba(27,67,50,0.25)] dark:border dark:border-[#2d6a4f]/40 ml-auto'
                      : cn(
                          'w-fit max-w-[92%] sm:max-w-[85%] lg:max-w-[80%] px-5 py-4 sm:px-6 sm:py-4.5 rounded-[20px] rounded-tl-xs text-[#1a2e26] dark:text-[#e5ede9] mr-auto',
                          personaTheme.bg,
                          personaTheme.shadow
                        )
                  )}
                >
                  {/* User WhatsApp Indicator */}
                  {isUser && msg.channel === 'whatsapp' && (
                    <div className="flex items-center gap-1 text-[10px] text-[#a3e6be] mb-1 font-medium">
                      <Smartphone className="w-2.5 h-2.5" /> via WhatsApp
                    </div>
                  )}
                  {/* Assistant Header Bar - Minimalist Badge */}
                  {!isUser && (
                    <div className="flex items-center justify-between pb-2 mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={cn(
                            'font-semibold text-[11px] px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5 transition-colors',
                            personaTheme.badgeBg,
                            personaTheme.badgeText
                          )}
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          {personaCfg.label}
                        </span>
                        {msg.channel === 'whatsapp' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#25d366]/15 text-[#128c7e] dark:text-[#25d366] font-semibold text-[10px]">
                            <Smartphone className="w-2.5 h-2.5 text-[#25d366]" /> WhatsApp
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Message Body with Clean Markdown Formatting */}
                  <SocraticMessageContent content={msg.content} isUser={isUser} />

                  {/* Footer Action Bar */}
                  <div
                    className={cn(
                      'flex items-center justify-between pt-2.5 mt-2 text-[10px]',
                      isUser ? 'text-white/60' : 'text-[#16282d]/45 dark:text-[#8ea5a0]'
                    )}
                  >
                    {!isUser ? (
                      <div className="flex items-center gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="hover:text-[#2d6a4f] dark:hover:text-[#52b788] hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 px-2 py-1 rounded-md flex items-center gap-1.5 transition-colors font-medium text-[11px] text-[#16282d]/70 dark:text-[#8ea5a0]"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3 h-3 text-[#2d6a4f] dark:text-[#52b788]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === msg.id ? 'Tersalin' : 'Salin Sintesis'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSaveToReflection(msg.content)}
                          className="hover:text-[#2d6a4f] dark:hover:text-[#52b788] hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 px-2 py-1 rounded-md flex items-center gap-1.5 transition-colors font-medium text-[11px] text-[#16282d]/70 dark:text-[#8ea5a0] hidden sm:flex"
                        >
                          <BookMarked className="w-3 h-3" />
                          <span>Simpan ke Refleksi</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {msg.channel === 'whatsapp' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-[#95d5b2] font-medium">
                            <Smartphone className="w-2.5 h-2.5" /> via WhatsApp
                          </span>
                        ) : (
                          <span />
                        )}
                      </div>
                    )}

                    <span className="font-mono text-[10px] ml-auto">{msg.timestamp}</span>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Thinking State - Card-Bubble Floating Surface */}
          {isLoading && (
            <div className="flex justify-start transition-all duration-300 w-full mr-auto">
              <div className="bg-white dark:bg-[#142327] rounded-[20px] rounded-tl-xs px-5 py-3 shadow-[0_2px_14px_-2px_rgba(27,67,50,0.08),0_1px_3px_rgba(0,0,0,0.04)] dark:shadow-none border border-transparent dark:border-white/08">
                <div className="flex items-center gap-2.5 text-xs sm:text-[13px] font-semibold text-[#2d6a4f] dark:text-[#95d5b2]">
                  <span className="w-2 h-2 rounded-full bg-[#2d6a4f] dark:bg-[#52b788] animate-ping" />
                  <span>Menyusun tanggapan dialektika...</span>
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
              className="absolute bottom-4 right-6 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#16282d] dark:bg-[#1f383f] text-white hover:bg-[#2d6a4f] text-xs font-medium shadow-lg hover:shadow-xl transition-all duration-200 animate-in fade-in slide-in-from-bottom-2 border border-white/10 select-none cursor-pointer"
              title="Lompat ke pesan terbaru"
            >
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Pesan Terbaru</span>
            </button>
          )}
        </div>

        {/* Streamlined Zen Command Bar */}
        <div className="px-4 py-2.5 sm:px-6 sm:py-3 bg-[#fcf9f2] dark:bg-[#0c1416] border-t border-[#ebe8e1] dark:border-white/08 shrink-0 transition-colors duration-200">
          <div
            className={cn(
              'mx-auto transition-all duration-300',
              isCollapsed ? 'max-w-5xl' : 'max-w-3xl'
            )}
          >
            {/* Main Command Input Box - Compact Minimalist Capsule */}
            <div className="bg-[#fcfbf9] dark:bg-[#16262a] border border-[#16282d]/12 dark:border-white/10 rounded-2xl p-2.5 transition-all duration-200 focus-within:border-[#2d6a4f]/60 focus-within:bg-white dark:focus-within:bg-[#182a2f] focus-within:ring-2 focus-within:ring-[#2d6a4f]/15 shadow-2xs">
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
                    ? 'Hermes sedang merenungkan balasan...'
                    : 'Tanyakan konsep rumit, minta analogi, atau ketik /santai, /sarkas, /kuliah (Enter kirim)...'
                }
                className="w-full bg-transparent border-0 resize-none text-xs sm:text-sm text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#16282d]/40 dark:placeholder:text-[#8ea5a0]/50 focus:outline-hidden leading-relaxed max-h-32 overflow-y-auto px-1 py-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
              />

              {/* Integrated Micro Toolbar */}
              <div className="flex items-center justify-between gap-2 pt-2 mt-1 border-t border-[#16282d]/06 dark:border-white/08">
                {/* Elegant Ghost Dialectic Shortcuts */}
                <div className="flex items-center gap-1 overflow-x-auto scrollbar-none py-0.5">
                  <button
                    type="button"
                    disabled={isLoading || isSwitchingTopic || !activeTopic?.id}
                    onClick={() =>
                      handleSelectPrompt(
                        'Tolong berikan analogi sederhana dari kehidupan sehari-hari untuk konsep: '
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#16282d]/65 dark:text-[#94a8a4] hover:text-[#2d6a4f] dark:hover:text-[#52b788] hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Minta analogi sederhana"
                  >
                    <Sparkles className="w-3 h-3 text-[#2d6a4f] dark:text-[#52b788]" />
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#16282d]/65 dark:text-[#94a8a4] hover:text-[#c05621] dark:hover:text-[#fb923c] hover:bg-[#c05621]/08 dark:hover:bg-white/06 transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Cari tahu jebakan umum"
                  >
                    <AlertTriangle className="w-3 h-3 text-[#c05621] dark:text-[#fb923c]" />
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#16282d]/65 dark:text-[#94a8a4] hover:text-[#2d6a4f] dark:hover:text-[#52b788] hover:bg-[#2d6a4f]/08 dark:hover:bg-white/06 transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Minta kode minimal siap uji"
                  >
                    <Code2 className="w-3 h-3 text-[#2d6a4f] dark:text-[#52b788]" />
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#16282d]/65 dark:text-[#94a8a4] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:bg-[#16282d]/06 dark:hover:bg-white/06 transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Uji pemahaman bertahap"
                  >
                    <HelpCircle className="w-3 h-3 text-[#16282d]/50 dark:text-[#8ea5a0]" />
                    <span>Uji Sokratis</span>
                  </button>
                </div>

                {/* Right controls: Character Counter & Compact ArrowUp Send Button */}
                <div className="flex items-center gap-2 shrink-0">
                  {inputMessage.length > 0 && (
                    <div className="hidden sm:flex items-center gap-1 text-[10px] font-mono text-[#16282d]/45 dark:text-[#8ea5a0]">
                      <span className={cn(inputMessage.length > 1300 ? 'text-[#c05621] font-bold' : '')}>
                        {`${inputMessage.length}/1.5k`}
                      </span>
                    </div>
                  )}

                  <Button
                    type="button"
                    disabled={isLoading || isSwitchingTopic || !activeTopic?.id || !inputMessage.trim()}
                    onClick={() => handleSendMessage()}
                    className="w-8 h-8 rounded-lg bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2d6a4f] dark:hover:bg-[#388e68] text-white p-0 flex items-center justify-center transition-all shadow-xs disabled:opacity-30 disabled:hover:bg-[#16282d]"
                    title="Kirim (Enter)"
                  >
                    <ArrowUp className="w-4 h-4" />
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
            'relative w-2 hover:w-2.5 -mr-0.5 z-20 flex items-center justify-center cursor-col-resize touch-none transition-all select-none group',
            isDragging
              ? 'bg-[#2d6a4f] w-2.5'
              : 'bg-transparent hover:bg-[#2d6a4f]/20 border-r border-[#ebe8e1] dark:border-white/10'
          )}
        >
          {/* Visual Grip Handle */}
          <div
            className={cn(
              'w-1 h-8 rounded-full transition-colors',
              isDragging ? 'bg-white' : 'bg-[#16282d]/20 dark:bg-white/20 group-hover:bg-[#2d6a4f]'
            )}
          />
        </div>
      )}

      {/* Right Stage: Either Icon-Only Rail or Resizable Sidebar */}
      {isCollapsed ? (
        /* Collapsed Icon-Only Vertical Rail (56px) */
        <aside className="w-14 border-l border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] flex flex-col items-center py-4 gap-4 select-none shrink-0 transition-all duration-300 shadow-2xs">
          {/* Expand Trigger Button */}
          <button
            type="button"
            onClick={expandSidebar}
            title="Perluas Panel Konteks Belajar (Notebook Mode)"
            className="w-9 h-9 rounded-xl bg-[#f6f3ec] dark:bg-[#18282c] hover:bg-[#16282d] dark:hover:bg-[#2d6a4f] text-[#16282d] dark:text-[#e5ede9] hover:text-[#fcf9f2] flex items-center justify-center transition-all shadow-2xs group"
          >
            <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
          </button>

          <div className="w-6 h-px bg-[#16282d]/08 dark:bg-white/10 my-0.5" />

          {/* Quick Icon Actions / Tooltips */}
          <div className="flex flex-col items-center gap-3 w-full">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                handleSelectPrompt(
                  'Berikan satu skenario masalah nyata di mana konsep ini harus diterapkan.'
                );
              }}
              title="Pintasan Cepat: Tantang Kasus Nyata"
              className="w-9 h-9 rounded-xl bg-white dark:bg-[#142327] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] text-[#2d6a4f] dark:text-[#95d5b2] flex items-center justify-center border border-[#16282d]/08 dark:border-white/10 transition-colors shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Layers className="w-4 h-4" />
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
              className="w-9 h-9 rounded-xl bg-white dark:bg-[#142327] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] text-[#2d6a4f] dark:text-[#95d5b2] flex items-center justify-center border border-[#16282d]/08 dark:border-white/10 transition-colors shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <HelpCircle className="w-4 h-4" />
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
              className="w-9 h-9 rounded-xl bg-white dark:bg-[#142327] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] text-[#16282d]/70 dark:text-[#e5ede9]/70 flex items-center justify-center border border-[#16282d]/08 dark:border-white/10 transition-colors shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Sparkles className="w-4 h-4" />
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
              className="w-9 h-9 rounded-xl bg-white dark:bg-[#142327] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] text-[#16282d]/70 dark:text-[#e5ede9]/70 flex items-center justify-center border border-[#16282d]/08 dark:border-white/10 transition-colors shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <BookOpen className="w-4 h-4" />
            </button>
          </div>

          {/* Bottom Meta Cost Capsule Icon */}
          <div className="mt-auto flex flex-col items-center gap-2">
            <div
              title="Ruang Belajar Privat & Terenkripsi"
              className="w-8 h-8 rounded-lg bg-[#f4efe4] dark:bg-[#142327] border border-[#2d6a4f]/20 dark:border-[#52b788]/30 flex items-center justify-center text-[#2d6a4f] dark:text-[#95d5b2] cursor-help"
            >
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
        </aside>
      ) : (
        /* Expanded Resizable Bento Learning Sidebar */
        <div
          style={{ width: `${sidebarWidth}px` }}
          className={cn(
            'h-full shrink-0 flex flex-col border-l border-[#ebe8e1] dark:border-white/10 overflow-hidden',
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
            onOpenQuiz={() => setIsQuizModalOpen(true)}
            onSelectPrompt={(promptText) => {
              setInputMessage(promptText);
              textareaRef.current?.focus();
            }}
          />
        </div>
      )}

      {/* Zen Focus Active Recall Quiz Modal (PRD §7.3 & Modul 03) */}
      <ZenFocusQuizModal
        isOpen={isQuizModalOpen}
        onClose={() => setIsQuizModalOpen(false)}
        topicId={activeTopic?.id || selectedTopicId || undefined}
        topicTitle={activeTopic?.title}
        onCompleted={async (score) => {
          if (score >= 0.7) {
            toast.success('Retensi nalar tervalidasi! Modul 03 (Ngroso) paripurna.');
          } else {
            toast.info('Refleksi nalar tersimpan. Pelajari kembali materi untuk memperkuat ingatan.');
          }
          await fetchHistory(activeTopic?.id || selectedTopicId || undefined);
        }}
      />
    </div>
  );
}
