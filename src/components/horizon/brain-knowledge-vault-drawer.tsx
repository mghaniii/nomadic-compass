'use client';

import { memo, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import {
  Brain,
  Compass,
  X,
  Search,
  Upload,
  CloudFog,
  Lightbulb,
  FolderOpen,
  FileText,
  Plus,
  Loader2,
  Sparkles,
  MessageSquare,
  ExternalLink,
  Trash2,
  AlertTriangle,
  Copy,
  Check,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { toast } from '@/components/ui/app-toast';
import type { MemoryVaultSummary } from '@/lib/horizon/types';
import { cleanVaultConceptTitle } from './memory-vault-card';

interface SearchResultItem {
  id?: string;
  title: string;
  content: string;
  url?: string;
  score: number;
  source: string;
}

interface ConnectedSourceItem {
  id: string;
  title: string;
  source_type: string;
  chunkCount: number;
  created_at: string;
}

interface BrainKnowledgeVaultDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  vault?: MemoryVaultSummary;
  onStartRecallQuiz?: (item: {
    id: string;
    title: string;
    topicId?: string | null;
  }) => void;
}

function cleanSpacedContent(text: string): string {
  if (!text) return '';
  const res = text.replace(/(?<=\b[a-zA-Z0-9])\s+(?=[a-zA-Z0-9]\b)/g, '');
  return res.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Renders formatted inline text with bold support (**bold**) and clean unescaping
 */
function renderInlineFormatting(text: string): React.ReactNode {
  if (!text) return null;

  const clean = text
    .replace(/(?<=\b[a-zA-Z0-9])\s+(?=[a-zA-Z0-9]\b)/g, '')
    .replace(/\\([()[\]{}_*`~#+\-.!])/g, '$1');

  const parts = clean.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong
          key={i}
          className="font-bold text-[#16282d] dark:text-[#e5ede9]"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

/**
 * Rich Markdown Snippet Renderer for search results:
 * - Real styled HTML tables (| Col 1 | Col 2 |) with responsive scroll
 * - Styled section headers (### Title)
 * - Structured bullet points (- item)
 * - Bold highlights (**text**)
 * - Zero raw symbols like ***, ---, or escaped backslashes
 */
function MarkdownSnippetRenderer({
  content,
  isExpanded,
}: {
  content: string;
  isExpanded: boolean;
}) {
  if (!content) return null;

  const rawLines = content
    .replace(/\r\n/g, '\n')
    .replace(/^(\s*[-*_=]){3,}\s*$/gm, '')
    .split('\n');

  const elements: React.ReactNode[] = [];
  let tableBuffer: string[] = [];

  const flushTable = (keyPrefix: string) => {
    if (tableBuffer.length === 0) return;
    const tableRows = tableBuffer.map((line) =>
      line
        .split('|')
        .map((cell) => cell.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1)
    );

    const validRows = tableRows.filter(
      (cells) => !cells.every((c) => /^[-:\s]+$/.test(c))
    );

    if (validRows.length > 0) {
      const headerRow = validRows[0];
      const bodyRows = validRows.slice(1);

      elements.push(
        <div
          key={`${keyPrefix}-table`}
          className="my-2 overflow-x-auto rounded-lg border border-[#e2ddd3] bg-white shadow-2xs dark:border-white/10 dark:bg-white/5"
        >
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#e2ddd3] bg-[#f2efe6] font-bold text-[#16282d] dark:border-white/10 dark:bg-white/5 dark:text-[#e5ede9]">
                {headerRow.map((cell, cIdx) => (
                  <th key={cIdx} className="px-2.5 py-1.5 whitespace-nowrap">
                    {renderInlineFormatting(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ede8dc] dark:divide-white/10">
              {bodyRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="text-[#2d3748] transition-colors hover:bg-[#faf7f0] dark:text-[#8ea5a0] dark:hover:bg-white/5"
                >
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 leading-snug">
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    tableBuffer = [];
  };

  for (let idx = 0; idx < rawLines.length; idx++) {
    const line = rawLines[idx].trim();
    if (!line) continue;

    if (
      line.startsWith('|') ||
      (line.includes('|') && line.split('|').length >= 3)
    ) {
      tableBuffer.push(line);
      continue;
    } else {
      flushTable(`block-${idx}`);
    }

    if (line.startsWith('#')) {
      const headingText = line.replace(/^#{1,6}\s*/, '');
      elements.push(
        <h5
          key={`heading-${idx}`}
          className="mt-2 mb-1 border-b border-[#e8e4da]/70 pb-0.5 text-[12.5px] font-bold text-[#1b4332] dark:border-white/10 dark:text-[#52b788]"
        >
          {renderInlineFormatting(headingText)}
        </h5>
      );
      continue;
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      const itemText = line.replace(/^[-*]\s+/, '');
      elements.push(
        <div
          key={`list-${idx}`}
          className="my-0.5 flex items-start gap-2 text-[12px] leading-relaxed text-[#2d3748] dark:text-[#8ea5a0]"
        >
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2d6a4f] dark:bg-[#52b788]" />
          <span className="flex-1">{renderInlineFormatting(itemText)}</span>
        </div>
      );
      continue;
    }

    if (line.startsWith('>')) {
      const quoteText = line.replace(/^>\s*/, '');
      elements.push(
        <div
          key={`quote-${idx}`}
          className="my-1 border-l-2 border-[#2d6a4f] pl-2.5 text-[11.5px] text-[#4a5568] italic dark:border-[#52b788] dark:text-[#a0c4b1]"
        >
          {renderInlineFormatting(quoteText)}
        </div>
      );
      continue;
    }

    elements.push(
      <p
        key={`p-${idx}`}
        className="my-0.5 text-[12px] leading-relaxed text-[#2d3748] select-text dark:text-[#8ea5a0]"
      >
        {renderInlineFormatting(line)}
      </p>
    );
  }

  flushTable('final');

  return (
    <div
      className={`space-y-1 transition-all ${
        !isExpanded ? 'relative max-h-24 overflow-hidden' : ''
      }`}
    >
      {elements}
      {!isExpanded && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#faf8f5] to-transparent dark:from-[#142327]" />
      )}
    </div>
  );
}

export const BrainKnowledgeVaultDrawer = memo(
  function BrainKnowledgeVaultDrawer({
    isOpen,
    onClose,
    vault,
    onStartRecallQuiz,
  }: BrainKnowledgeVaultDrawerProps) {
    const router = useRouter();
    const [mounted, setMounted] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<
      SearchResultItem[] | null
    >(null);
    const [searchAnswer, setSearchAnswer] = useState<string | null>(null);
    const [searchTier, setSearchTier] = useState<number | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isLoadingSources, setIsLoadingSources] = useState(false);
    const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
      id: string;
      title: string;
    } | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [connectedSources, setConnectedSources] = useState<
      ConnectedSourceItem[]
    >([]);
    const [expandedSnippetIds, setExpandedSnippetIds] = useState<
      Record<string, boolean>
    >({});
    const [copiedSnippetId, setCopiedSnippetId] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const sourcesFetchedRef = useRef(false);
    const searchAbortRef = useRef<AbortController | null>(null);

    const toggleSnippetExpand = useCallback((id: string) => {
      setExpandedSnippetIds((prev) => ({
        ...prev,
        [id]: !prev[id],
      }));
    }, []);

    const handleCopySnippet = useCallback((text: string, id: string) => {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(text);
        setCopiedSnippetId(id);
        toast.success('Cuplikan teks berhasil disalin.');
        setTimeout(() => {
          setCopiedSnippetId((current) => (current === id ? null : current));
        }, 2500);
      }
    }, []);

    const handleExecuteDelete = useCallback(async () => {
      if (!confirmDeleteTarget) return;

      setIsDeleting(true);
      try {
        const res = await fetch(
          `/api/horizon/ingest?id=${encodeURIComponent(confirmDeleteTarget.id)}`,
          {
            method: 'DELETE',
          }
        );
        const data = await res.json();
        if (data.success) {
          toast.success(
            data.message ||
              `Dokumen "${confirmDeleteTarget.title}" berhasil dihapus.`
          );
          setConnectedSources((prev) =>
            prev.filter((s) => s.id !== confirmDeleteTarget.id)
          );
          setConfirmDeleteTarget(null);
        } else {
          toast.error(data.error || 'Gagal menghapus dokumen.');
        }
      } catch {
        toast.error('Terjadi kendala jaringan saat menghapus dokumen.');
      } finally {
        setIsDeleting(false);
      }
    }, [confirmDeleteTarget]);

    const handleOpenSocratic = useCallback(
      (item: { id: string; conceptTitle: string; topicId?: string | null }) => {
        onClose();
        if (item.topicId) {
          router.push(`/inbox?topicId=${encodeURIComponent(item.topicId)}`);
        } else {
          router.push('/inbox');
        }
      },
      [onClose, router]
    );

    const handleDiscussWithHermes = useCallback(
      (snippet: string, title?: string) => {
        onClose();
        const contextParam = encodeURIComponent(
          `Bahas materi "${title || 'Catatan'}":\n"${snippet.slice(0, 300)}"`
        );
        router.push(`/inbox?refContext=${contextParam}`);
      },
      [onClose, router]
    );

    useEffect(() => {
      setMounted(true);
      return () => {
        if (searchAbortRef.current) {
          searchAbortRef.current.abort();
        }
      };
    }, []);

    // Fetch real connected sources on drawer open (cached in-memory)
    useEffect(() => {
      if (!isOpen || sourcesFetchedRef.current) return;
      let active = true;
      setIsLoadingSources(true);
      fetch('/api/horizon/ingest')
        .then((res) => res.json())
        .then((data) => {
          if (active && data.success && Array.isArray(data.sources)) {
            sourcesFetchedRef.current = true;
            setConnectedSources(data.sources);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setIsLoadingSources(false);
        });
      return () => {
        active = false;
      };
    }, [isOpen]);

    // Handle ESC key to dismiss
    useEffect(() => {
      if (!isOpen) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (confirmDeleteTarget) {
            setConfirmDeleteTarget(null);
          } else {
            onClose();
          }
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose, confirmDeleteTarget]);

    // Lock body scroll when drawer is open
    useEffect(() => {
      if (isOpen) {
        document.body.style.overflow = 'hidden';
      } else {
        document.body.style.overflow = '';
      }
      return () => {
        document.body.style.overflow = '';
      };
    }, [isOpen]);

    const handleSearch = useCallback(
      async (overrideQuery?: string) => {
        const targetQuery = (overrideQuery ?? searchQuery).trim();
        if (!targetQuery) return;

        // Abort previous in-flight search to prevent race conditions and save bandwidth
        if (searchAbortRef.current) {
          searchAbortRef.current.abort();
        }
        searchAbortRef.current = new AbortController();

        setIsSearching(true);
        try {
          const res = await fetch('/api/horizon/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: targetQuery }),
            signal: searchAbortRef.current.signal,
          });

          const data = await res.json();
          if (data.success) {
            setSearchResults(data.results || []);
            setSearchAnswer(data.answer || null);
            setSearchTier(data.tier || 1);
          } else {
            toast.error(data.error || 'Pencarian semantik gagal.');
          }
        } catch (err: unknown) {
          // Silently ignore aborted requests
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          toast.error('Gagal terhubung ke layanan pencarian semantik.');
        } finally {
          setIsSearching(false);
        }
      },
      [searchQuery]
    );

    const handleFileUpload = useCallback(
      async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('title', file.name);

        try {
          const res = await fetch('/api/horizon/ingest', {
            method: 'POST',
            body: formData,
          });

          const data = await res.json();
          if (data.success) {
            toast.success(
              data.message ||
                `Dokumen "${file.name}" berhasil diindeks ke Knowledge Vault.`
            );
            // Refresh sources list and update cache
            fetch('/api/horizon/ingest')
              .then((r) => r.json())
              .then((d) => {
                if (d.success && Array.isArray(d.sources)) {
                  sourcesFetchedRef.current = true;
                  setConnectedSources(d.sources);
                }
              });
          } else {
            toast.error(data.error || 'Gagal mengindeks dokumen.');
          }
        } catch {
          toast.error('Terjadi kendala jaringan saat mengunggah dokumen.');
        } finally {
          setIsUploading(false);
          if (fileInputRef.current) {
            fileInputRef.current.value = '';
          }
        }
      },
      []
    );

    const fadingItems = useMemo(
      () => vault?.fadingItems ?? [],
      [vault?.fadingItems]
    );
    const fadingCount = vault?.fadingCount ?? fadingItems.length;
    const [expandedTopicIds, setExpandedTopicIds] = useState<
      Record<string, boolean>
    >({});

    const toggleTopicGroup = useCallback((key: string) => {
      setExpandedTopicIds((prev) => ({ ...prev, [key]: !prev[key] }));
    }, []);

    const groupedFadingItems = useMemo(() => {
      const groups = new Map<
        string,
        {
          key: string;
          topicId: string | null;
          topicTitle: string;
          items: typeof fadingItems;
        }
      >();
      for (const item of fadingItems) {
        const key = item.topicId || '__general__';
        let group = groups.get(key);
        if (!group) {
          group = {
            key,
            topicId: item.topicId ?? null,
            topicTitle: item.topicTitle?.trim() || 'Materi Umum',
            items: [],
          };
          groups.set(key, group);
        }
        group.items.push(item);
      }
      return Array.from(groups.values())
        .map((group) => {
          const items = [...group.items].sort(
            (a, b) => a.retentionPercent - b.retentionPercent
          );
          const lowestRetention = items[0]?.retentionPercent ?? 0;
          const averageRetention = Math.round(
            items.reduce((sum, i) => sum + i.retentionPercent, 0) /
              Math.max(1, items.length)
          );
          return { ...group, items, lowestRetention, averageRetention };
        })
        .sort((a, b) => a.lowestRetention - b.lowestRetention);
    }, [fadingItems]);

    const getRetentionTone = (percent: number) => {
      if (percent < 50) {
        return {
          bar: 'bg-[#c85a32] dark:bg-[#f97316]',
          dot: 'bg-[#c85a32] dark:bg-[#f97316]',
          badge:
            'bg-[#fee2e2]/85 dark:bg-rose-950/50 text-[#991b1b] dark:text-rose-200 border-[#fecaca] dark:border-rose-900',
        };
      }
      if (percent < 60) {
        return {
          bar: 'bg-[#d97706] dark:bg-[#f97316]',
          dot: 'bg-[#d97706] dark:bg-[#f97316]',
          badge:
            'bg-[#fef3c7]/90 dark:bg-amber-950/50 text-[#92400e] dark:text-amber-200 border-[#fde68a] dark:border-amber-900',
        };
      }
      return {
        bar: 'bg-[#d9a441] dark:bg-[#eab308]',
        dot: 'bg-[#d9a441] dark:bg-[#eab308]',
        badge:
          'bg-[#f9efd8] dark:bg-[#3d2c12] text-[#8f5500] dark:text-[#fbbf24] border-[#ead9b4] dark:border-[#3d2c12]',
      };
    };

    const handleSelectTopic = useCallback(
      (item: { id: string; conceptTitle: string; topicId?: string | null }) => {
        if (onStartRecallQuiz) {
          onStartRecallQuiz({
            id: item.id,
            title: cleanVaultConceptTitle(item.conceptTitle),
            topicId: item.topicId ?? null,
          });
          return;
        }
        // Settings drawer tidak menerima callback modal dari dashboard/inbox.
        // Arahkan ke /inbox dan minta modal kuis Active Recall terbuka otomatis (kapan saja, tanpa syarat).
        onClose();
        const params = new URLSearchParams({
          openQuiz: '1',
          mode: 'active-recall',
        });
        if (item.topicId) params.set('topicId', item.topicId);
        router.push(`/inbox?${params.toString()}`);
      },
      [onStartRecallQuiz, onClose, router]
    );

    if (!isOpen || !mounted) return null;

    return createPortal(
      <div className="fixed inset-0 z-[100] overflow-hidden">
        {/* Sleek Custom Delete Confirmation Modal */}
        {confirmDeleteTarget && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            onClick={() => {
              if (!isDeleting) setConfirmDeleteTarget(null);
            }}
          >
            <div
              className="w-full max-w-sm space-y-4 rounded-2xl border border-[#e5e0d6] bg-[#faf8f4] p-5 shadow-2xl dark:border-white/10 dark:bg-[#142327]"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-dialog-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200/80 bg-red-50 text-red-600">
                  <AlertTriangle className="h-5 w-5 text-red-600" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h4
                    id="delete-dialog-title"
                    className="text-sm font-bold text-[#16282d] dark:text-[#e5ede9]"
                  >
                    Hapus Dokumen Repositori?
                  </h4>
                  <p className="text-xs leading-relaxed text-[#5c6e72]">
                    Dokumen{' '}
                    <strong className="font-semibold break-all text-[#16282d] dark:text-[#e5ede9]">
                      &ldquo;{confirmDeleteTarget.title}&rdquo;
                    </strong>{' '}
                    beserta seluruh potongan teks dan vektor embedding 1536-dim
                    di pgvector akan dihapus secara permanen.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#ede8dd] pt-2 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    if (!isDeleting) setConfirmDeleteTarget(null);
                  }}
                  disabled={isDeleting}
                  className="cursor-pointer rounded-xl border border-[#d2cbc0] bg-white px-3.5 py-2 text-xs font-semibold text-[#475a5e] transition-colors hover:bg-[#f1ece3] hover:text-[#16282d] disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-[#8ea5a0] dark:hover:bg-white/10 dark:hover:text-[#e5ede9]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleExecuteDelete}
                  disabled={isDeleting}
                  className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#b91c1c] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#991b1b] active:bg-[#7f1d1d] disabled:opacity-60 dark:bg-[#991b1b] dark:hover:bg-[#7f1d1d] dark:active:bg-[#641212]"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Menghapus...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Permanen</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hidden File Input for PDF / Images / Notes Ingestion */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,.md,.json,.png,.jpg,.jpeg,.webp"
          onChange={handleFileUpload}
          className="hidden"
        />

        {/* 1. Backdrop Overlay covering entire viewport & sidebar */}
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 bg-[#16282d]/60 backdrop-blur-md transition-opacity duration-300"
        />

        {/* 2. Slide-over Drawer Panel */}
        <aside
          aria-label="Brain Knowledge Vault & Active Recall Radar"
          className="fixed inset-y-0 right-0 z-[110] flex h-full w-full transform flex-col border-l border-[#e2ddd3] bg-[#faf7f0] text-[#16282d] shadow-2xl transition-transform duration-300 ease-in-out sm:w-[440px] dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]"
        >
          {/* Drawer Header */}
          <header className="flex shrink-0 items-center justify-between border-b border-[#e8e4da] bg-[#fcf9f2] p-4 sm:p-5 dark:border-white/10 dark:bg-[#101c1e]">
            <div className="flex items-center space-x-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#dae5db] bg-[#e8efe9] text-[#2d6a4f] dark:border-[#52b788]/30 dark:bg-[#1d3f35] dark:text-[#95d5b2]">
                <Brain className="h-5 w-5 text-[#2d6a4f] dark:text-[#95d5b2]" />
              </div>
              <div>
                <h2 className="text-[15px] leading-tight font-bold text-[#16282d] dark:text-[#e5ede9]">
                  Brankas Pengetahuan
                </h2>
                <p className="mt-0.5 text-[12px] font-normal text-[#5c6e72] dark:text-[#8ea5a0]">
                  Catatan &amp; materi pembelajaranmu
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Panel"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd9cd] bg-[#faf7ee] px-2.5 py-1.5 text-xs font-medium text-[#4a5d61] transition-colors hover:bg-[#ebe7dc] hover:text-[#16282d] focus:ring-2 focus:ring-[#2d6a4f]/30 focus:outline-hidden dark:border-white/10 dark:bg-white/5 dark:text-[#8ea5a0] dark:hover:bg-white/10 dark:hover:text-[#e5ede9]"
            >
              <X className="h-3.5 w-3.5" />
              <span className="text-[10px] font-semibold tracking-wider text-[#6b7c80] uppercase dark:text-[#5c7c85]">
                ESC
              </span>
            </button>
          </header>

          {/* Drawer Scrollable Content */}
          <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
            {/* Widget 1: Pencarian Semantik & Ingesti Instan */}
            <section className="rounded-2xl border border-[#dfd9cd] bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#142327] dark:shadow-none">
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="semantic-query-input"
                  className="flex items-center gap-1.5 text-xs font-bold text-[#16282d] dark:text-[#e5ede9]"
                >
                  <Search className="h-3.5 w-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                  <span>Cari &amp; Unggah Catatan</span>
                </label>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSearch();
                }}
                className="relative mt-2 flex items-center"
              >
                <input
                  id="semantic-query-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari catatan &amp; materi pembelajaran..."
                  disabled={isSearching}
                  className="w-full rounded-xl border border-[#dfd9cd] bg-[#faf7ee] py-2.5 pr-32 pl-3.5 text-xs text-[#16282d] placeholder-[#6b7c80] outline-hidden transition focus:border-[#2d6a4f] focus:ring-2 focus:ring-[#2d6a4f]/20 dark:border-white/10 dark:bg-[#142327] dark:text-[#e5ede9] dark:placeholder-[#5c7c85] dark:focus:border-[#52b788] dark:focus:ring-[#52b788]/20"
                />
                <div className="absolute top-1.5 right-1.5 bottom-1.5 flex items-center gap-1">
                  <button
                    type="submit"
                    disabled={isSearching || !searchQuery.trim()}
                    title="Cari Semantik"
                    className="flex items-center justify-center rounded-lg bg-[#16282d] p-1.5 text-white shadow-xs transition hover:bg-[#253d44] disabled:opacity-50 dark:bg-[#1d353b] dark:text-[#95d5b2] dark:hover:bg-[#274850]"
                  >
                    {isSearching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="flex items-center gap-1 rounded-lg bg-[#2d6a4f] px-2 py-1.5 text-[11px] font-medium text-white shadow-xs transition-colors hover:bg-[#23533e] disabled:opacity-50"
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Memproses AI...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-3 w-3 text-white" />
                        <span>Unggah File</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#f3efe6] pt-2 dark:border-white/10">
                <span className="mr-0.5 text-[10px] font-medium text-[#6b7c80] dark:text-[#8ea5a0]">
                  Topik:
                </span>
                {['#FastAPI', '#Docker', '#Webhook', '#Next.js'].map((tag) => {
                  const cleanTag = tag.replace('#', '');
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setSearchQuery(cleanTag);
                        handleSearch(cleanTag);
                      }}
                      className="cursor-pointer rounded-md border border-[#e2ddd3] bg-[#faf7ee] px-2 py-0.5 font-mono text-[10px] text-[#2d6a4f] transition hover:bg-[#ebe7dc] dark:border-white/10 dark:bg-white/5 dark:text-[#95d5b2] dark:hover:bg-white/10"
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              {/* Panel Hasil Pencarian Semantik */}
              {isSearching && (
                <div className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-[#e8e4da] bg-[#faf7ee] p-3 text-xs text-[#5c6e72] dark:border-white/10 dark:bg-white/5 dark:text-[#8ea5a0]">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#2d6a4f] dark:text-[#95d5b2]" />
                  <span>
                    Mencari koordinat semantik di Supabase pgvector 1536D...
                  </span>
                </div>
              )}

              {searchResults !== null && !isSearching && (
                <div className="mt-3.5 space-y-2.5 border-t border-[#e8e4da] pt-3 dark:border-white/10">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                      <span className="text-[11px] font-bold text-[#16282d] dark:text-[#e5ede9]">
                        Hasil Pencarian Semantik ({searchResults.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchResults(null)}
                      className="text-[10px] font-medium text-[#8a7f73] underline hover:text-[#16282d] dark:hover:text-[#e5ede9]"
                    >
                      Bersihkan
                    </button>
                  </div>

                  {searchAnswer && (
                    <div className="rounded-xl border border-[#cfe0d2] bg-[#e8efe9]/60 p-3 text-xs leading-relaxed text-[#1f4e38] dark:border-[#52b788]/30 dark:bg-[#1d3f35] dark:text-[#95d5b2]">
                      <strong className="mb-1 block font-semibold">
                        Ringkasan Nalar AI:
                      </strong>
                      {searchAnswer}
                    </div>
                  )}

                  {searchResults.length === 0 ? (
                    <div className="space-y-1 rounded-xl border border-dashed border-[#dfd9cd] bg-[#faf7ee] p-4 text-center text-xs text-[#6b7c80] dark:border-white/10 dark:bg-white/5 dark:text-[#8ea5a0]">
                      <p className="font-semibold text-[#16282d] dark:text-[#e5ede9]">
                        Tidak ditemukan potongan dokumen yang cocok di Knowledge
                        Vault.
                      </p>
                      <p className="text-[11.5px]">
                        Coba gunakan kata kunci lain atau unggah file dokumen
                        terkait melalui tombol Unggah PDF di atas.
                      </p>
                    </div>
                  ) : (
                    <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
                      {searchResults.map((item, idx) => {
                        const snippetId = item.id || `chunk-${idx}`;
                        const matchPct = Math.round(item.score * 100);
                        const isExpanded = Boolean(
                          expandedSnippetIds[snippetId]
                        );
                        const cleanText = cleanSpacedContent(item.content);
                        const isLong = cleanText.length > 200;

                        return (
                          <div
                            key={snippetId}
                            className="space-y-3 rounded-xl border border-[#e2dcce] bg-white p-4 shadow-xs transition-all hover:border-[#cfc6b5] dark:border-white/10 dark:bg-[#142327] dark:hover:border-white/20"
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-[#f0ece1] pb-2.5 dark:border-white/10">
                              <div className="flex min-w-0 items-center gap-2">
                                <FileText className="h-4 w-4 shrink-0 text-[#1b4332] dark:text-[#52b788]" />
                                <h4 className="truncate text-xs font-bold text-[#16282d] sm:text-[13px] dark:text-[#e5ede9]">
                                  {item.title}
                                </h4>
                              </div>
                              <span className="shrink-0 rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#065f46] dark:border-[#52b788]/30 dark:bg-[#1d3f35] dark:text-[#95d5b2]">
                                {searchTier === 1
                                  ? `pgvector • ${matchPct}% Relevan`
                                  : `Dokumen • ${matchPct}%`}
                              </span>
                            </div>

                            <div className="rounded-lg border border-[#ede8dd] bg-[#faf8f5] p-3 dark:border-white/10 dark:bg-white/5">
                              <MarkdownSnippetRenderer
                                content={item.content}
                                isExpanded={isExpanded}
                              />

                              {isLong && (
                                <button
                                  type="button"
                                  onClick={() => toggleSnippetExpand(snippetId)}
                                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#c85a32] transition hover:text-[#a0401d] dark:text-[#f97316] dark:hover:text-[#fb923c]"
                                >
                                  {isExpanded ? (
                                    <>
                                      <span>Ciutkan</span>
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    </>
                                  ) : (
                                    <>
                                      <span>
                                        Lihat Selengkapnya ({cleanText.length}{' '}
                                        karakter)
                                      </span>
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    </>
                                  )}
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopySnippet(cleanText, snippetId)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#f4f1eb] px-2.5 py-1.5 text-xs font-medium text-[#5c6e72] transition hover:bg-[#eae5db] hover:text-[#16282d] dark:bg-white/5 dark:text-[#8ea5a0] dark:hover:bg-white/10 dark:hover:text-[#e5ede9]"
                              >
                                {copiedSnippetId === snippetId ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                      Tersalin!
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5 text-[#6b7c80] dark:text-[#5c7c85]" />
                                    <span>Salin Cuplikan</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  handleDiscussWithHermes(cleanText, item.title)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#143326] hover:shadow dark:bg-[#1d353b] dark:hover:bg-[#274850]"
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                                <span>Diskusikan dengan Hermes</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Widget 2: Perlu Active Recall — dikelompokkan per topik */}
            <section className="space-y-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#fde68a] bg-[#fef3c7]/70 px-2.5 py-1 text-xs font-semibold text-[#92400e] dark:border-[#3d2c12] dark:bg-[#3d2c12] dark:text-[#fbbf24]">
                  <CloudFog className="h-3.5 w-3.5 text-[#92400e] dark:text-[#fbbf24]" />
                  <span>Perlu Active Recall ({fadingCount} Subtopik)</span>
                </div>
                <p className="pl-0.5 text-[11.5px] leading-relaxed text-[#6b7c80] dark:text-[#8ea5a0]">
                  Subtopik dengan retensi{' '}
                  <span className="font-semibold dark:text-[#f97316]">
                    R &lt; 70%
                  </span>
                  , dikelompokkan per topik.{' '}
                  <span className="font-semibold dark:text-[#f97316]">
                    R &lt; 60%
                  </span>{' '}
                  = Memory Fog.
                </p>
                <p className="mt-0.5 pl-0.5 text-[10px] leading-relaxed text-[#6b7c80] dark:text-[#8ea5a0]">
                  Baris redup = subtopik belum selesai diuji (belum jadi bahan
                  soal Active Recall).
                </p>
              </div>

              {groupedFadingItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d2cbc0] bg-white/70 p-5 text-center dark:border-white/10 dark:bg-white/5">
                  <p className="text-xs font-semibold text-[#16282d] dark:text-[#e5ede9]">
                    Belum ada subtopik yang memudar.
                  </p>
                  <p className="mt-1 text-[11px] text-[#6b7c80] dark:text-[#8ea5a0]">
                    Semua materi tercatat masih terjaga atau belum memiliki data
                    retensi.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {groupedFadingItems.map((group, index) => {
                    const isExpanded = Boolean(expandedTopicIds[group.key]);
                    const tone = getRetentionTone(group.lowestRetention);
                    const representative = group.items[0];
                    return (
                      <article
                        key={group.key}
                        className="overflow-hidden rounded-2xl border border-[#e5e0d6] bg-white shadow-xs transition-colors hover:border-[#d5cfc2] dark:border-white/10 dark:bg-[#101c1e] dark:hover:border-white/20"
                      >
                        {/* Header topik: nomor, nama topik, cakupan subtopik, status, collapse */}
                        <button
                          type="button"
                          onClick={() => toggleTopicGroup(group.key)}
                          aria-expanded={isExpanded}
                          className="flex w-full cursor-pointer items-center gap-2.5 bg-[#faf8f3] px-3.5 py-3 text-left transition-colors hover:bg-[#f4f0e7] dark:bg-[#152327] dark:hover:bg-[#192d33]"
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#e5e0d6] bg-white text-[10px] font-bold text-[#6b7c80] tabular-nums dark:border-white/10 dark:bg-white/5 dark:text-[#8ea5a0]">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 space-y-0.5">
                            <span className="block text-[13px] leading-snug font-bold break-words text-[#16282d] dark:text-[#e5ede9]">
                              {group.topicTitle}
                            </span>
                            <span className="block text-[10.5px] text-[#6b7c80] dark:text-[#8ea5a0]">
                              {group.items.length} subtopik perlu diulas
                              &middot; terendah{' '}
                              <span className="font-semibold tabular-nums dark:text-[#e5ede9]">
                                {group.lowestRetention}%
                              </span>
                            </span>
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${tone.badge}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${tone.dot}`}
                            />
                            {group.averageRetention}%
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-[#8a7f73] transition-transform duration-200 dark:text-[#5c7c85] ${
                              isExpanded ? '' : '-rotate-90'
                            }`}
                          />
                        </button>

                        {isExpanded && (
                          <div className="px-2 pt-1.5 pb-2">
                            {/* Baris subtopik: tanpa garis pemisah tegas, tonal hover */}
                            <div className="space-y-0.5">
                              {group.items.map((item) => {
                                const itemTone = getRetentionTone(
                                  item.retentionPercent
                                );
                                const isCovered = item.isCovered === true;
                                return (
                                  <div
                                    key={item.id}
                                    className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-[#f6f3ec] dark:hover:bg-[#192d33] ${
                                      !isCovered ? 'opacity-55' : ''
                                    }`}
                                    title={
                                      !isCovered
                                        ? 'Belum selesai diuji — belum jadi bahan soal Active Recall'
                                        : undefined
                                    }
                                  >
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                                      {isCovered ? (
                                        <CheckCircle2 className="h-3 w-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
                                      ) : (
                                        <Circle
                                          className="h-3 w-3 text-[#8a7f73] dark:text-[#5c7c85]"
                                          strokeWidth={1.5}
                                          fill="none"
                                        />
                                      )}
                                    </span>
                                    <span
                                      title={cleanVaultConceptTitle(
                                        item.conceptTitle
                                      )}
                                      className={`min-w-0 flex-1 truncate text-[12px] font-medium ${!isCovered ? 'text-[#6b7c80] dark:text-[#5c7c85]' : 'text-[#424849] dark:text-[#e5ede9]'}`}
                                    >
                                      {cleanVaultConceptTitle(
                                        item.conceptTitle
                                      )}
                                    </span>
                                    <span className="h-1.5 w-10 shrink-0 overflow-hidden rounded-full bg-[#eae5d9] dark:bg-white/10">
                                      <span
                                        className={`block h-full rounded-full ${itemTone.bar}`}
                                        style={{
                                          width: `${Math.min(100, item.retentionPercent)}%`,
                                        }}
                                      />
                                    </span>
                                    <span
                                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${itemTone.badge}`}
                                    >
                                      {item.retentionPercent}%
                                    </span>
                                  </div>
                                );
                              })}
                            </div>

                            {/* Aksi per topik */}
                            <div className="mt-1 flex items-center gap-2 border-t border-[#f0ece3] px-1 pt-2 pb-0.5 dark:border-white/10">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectTopic(representative)
                                }
                                className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#16282d] px-2.5 py-2 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#253d44] active:bg-[#16282d] dark:bg-[#1d353b] dark:text-[#e5ede9] dark:hover:bg-[#274850] dark:active:bg-[#22383e]"
                                title="Buka Kuis Active Recall untuk topik ini (1 MCQ per subtopik yang sudah dicoret + 5 esai; bila belum ada subtopik beres: 3 MCQ + 1 esai umum topik)"
                              >
                                <Brain className="h-3.5 w-3.5 shrink-0 text-[#cbead9] dark:text-[#95d5b2]" />
                                <span>Mulai Active Recall</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenSocratic(representative)
                                }
                                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#16282d]/15 bg-[#faf8f3] px-3 py-2 text-[11.5px] font-semibold text-[#16282d] transition-colors hover:bg-[#f0ece3] dark:border-white/15 dark:bg-white/5 dark:text-[#e5ede9] dark:hover:bg-white/10"
                                title="Tanya & Jawab Langsung Bersama Hermes AI Agent Nous Research"
                              >
                                <Compass className="h-3.5 w-3.5 shrink-0 text-[#2d6a4f] dark:text-[#95d5b2]" />
                                <span>Dialog Sokratis</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Micro Spaced Repetition Prompt */}
              <div className="flex items-start gap-2.5 rounded-xl border border-[#e2ddd3] bg-[#efece3]/70 p-3 dark:border-white/10 dark:bg-white/5">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#793019] dark:text-[#95d5b2]" />
                <p className="text-[11px] leading-snug text-[#475a5e] dark:text-[#8ea5a0]">
                  <strong className="font-semibold text-[#16282d] dark:text-[#e5ede9]">
                    Tips Neurosains:
                  </strong>{' '}
                  Spaced repetition via Hermes WA mengembalikan kurva retensi ke
                  100% dalam ~2 menit tanya-jawab singkat.
                </p>
              </div>
            </section>

            {/* Widget 3: Repositori Terhubung (RAG Vault) */}
            <section className="space-y-3 pt-1">
              <div className="flex items-center justify-between border-b border-[#e8e4da] pb-2 dark:border-white/10">
                <div className="flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5 text-[#475a5e] dark:text-[#8ea5a0]" />
                  <h3 className="text-xs font-bold tracking-wider text-[#475a5e] uppercase dark:text-[#8ea5a0]">
                    Dokumen Terhubung
                  </h3>
                </div>
                <span className="rounded-full border border-[#d1e0d3] bg-[#e8efe9] px-2 py-0.5 text-[10px] font-bold text-[#2d6a4f] dark:border-[#52b788]/30 dark:bg-[#1d3f35] dark:text-[#95d5b2]">
                  {connectedSources.length} Dokumen Aktif
                </span>
              </div>

              {isLoadingSources ? (
                <div className="rounded-xl border border-dashed border-[#d2cbc0] bg-white/60 p-4 text-center dark:border-white/10 dark:bg-white/5">
                  <p className="animate-pulse text-xs text-[#6b7c80] dark:text-[#8ea5a0]">
                    Menghubungkan ke basis data pgvector...
                  </p>
                </div>
              ) : connectedSources.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#d2cbc0] bg-white/70 p-5 text-center dark:border-white/10 dark:bg-white/5">
                  <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#f1eee7] text-[#6b7c80] dark:bg-white/5 dark:text-[#8ea5a0]">
                    <FolderOpen className="h-5 w-5 text-[#6b7c80] dark:text-[#8ea5a0]" />
                  </div>
                  <h4 className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                    Belum Ada Dokumen Terhubung
                  </h4>
                  <p className="mt-1 max-w-xs text-[11px] leading-snug text-[#6b7c80] dark:text-[#8ea5a0]">
                    Unggah file PDF atau catatan materi untuk menyimpan wawasan
                    belajarmu di sini.
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="mt-3.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#16282d] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#253d44] active:bg-[#16282d] dark:bg-[#1d353b] dark:text-[#e5ede9] dark:hover:bg-[#274850] dark:active:bg-[#22383e]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#cbead9] dark:text-[#95d5b2]" />
                    <span>
                      {isUploading ? 'Mengunggah...' : 'Unggah Dokumen Pertama'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {connectedSources.map((source) => (
                    <div
                      key={source.id}
                      className="flex items-center justify-between rounded-xl border border-[#e5e0d6] bg-white p-3 shadow-xs transition hover:border-[#d5cfc2] dark:border-white/10 dark:bg-[#101c1e] dark:hover:border-white/20"
                    >
                      <div className="flex min-w-0 items-center space-x-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#dbeafe] bg-[#eff6ff] text-[#2563eb] dark:border-[#52b788]/30 dark:bg-[#1d3f35] dark:text-[#95d5b2]">
                          <FileText className="h-4 w-4 text-[#2563eb] dark:text-[#95d5b2]" />
                        </div>
                        <div className="truncate">
                          <p className="truncate text-xs font-semibold text-[#16282d] dark:text-[#e5ede9]">
                            {source.title}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-[#6b7c80] dark:text-[#8ea5a0]">
                            {source.chunkCount || 1} potongan teks
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:border-[#52b788]/30 dark:bg-[#1d3f35] dark:text-[#95d5b2]">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          pgvector
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteTarget({
                              id: source.id,
                              title: source.title,
                            })
                          }
                          disabled={
                            isDeleting && confirmDeleteTarget?.id === source.id
                          }
                          className="cursor-pointer rounded-lg p-1.5 text-[#8a7f73] transition-colors hover:bg-[#fee2e2]/60 hover:text-[#dc2626] disabled:opacity-50 dark:hover:bg-rose-950/20"
                          title={`Hapus ${source.title} dan seluruh catatannya`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Drawer Footer */}
          <footer className="flex shrink-0 items-center justify-between border-t border-[#e8e4da] bg-[#f5f2e9] p-3.5 text-xs text-[#5c6e72] sm:p-4 dark:border-white/10 dark:bg-[#101c1e] dark:text-[#8ea5a0]">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#2d6a4f] transition hover:text-[#23533e] hover:underline dark:text-[#95d5b2] dark:hover:text-[#52b788]"
            >
              <Plus className="h-3 w-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
              <span>Tambah Dokumen</span>
            </button>
          </footer>
        </aside>
      </div>,
      document.body
    );
  }
);
