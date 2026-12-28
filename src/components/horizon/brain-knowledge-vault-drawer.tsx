"use client";

import { memo, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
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
} from "lucide-react";
import { toast } from '@/components/ui/app-toast';
import type { MemoryVaultSummary } from "@/lib/horizon/types";
import { cleanVaultConceptTitle } from "./memory-vault-card";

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
  if (!text) return "";
  const res = text.replace(/(?<=\b[a-zA-Z0-9])\s+(?=[a-zA-Z0-9]\b)/g, "");
  return res.replace(/\s{2,}/g, " ").trim();
}

/**
 * Renders formatted inline text with bold support (**bold**) and clean unescaping
 */
function renderInlineFormatting(text: string): React.ReactNode {
  if (!text) return null;

  const clean = text
    .replace(/(?<=\b[a-zA-Z0-9])\s+(?=[a-zA-Z0-9]\b)/g, "")
    .replace(/\\([()[\]{}_*`~#+\-.!])/g, "$1");

  const parts = clean.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-bold text-[#16282d]">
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
    .replace(/\r\n/g, "\n")
    .replace(/^(\s*[-*_=]){3,}\s*$/gm, "")
    .split("\n");

  const elements: React.ReactNode[] = [];
  let tableBuffer: string[] = [];

  const flushTable = (keyPrefix: string) => {
    if (tableBuffer.length === 0) return;
    const tableRows = tableBuffer.map((line) =>
      line
        .split("|")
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
          className="my-2 overflow-x-auto rounded-lg border border-[#e2ddd3] bg-white shadow-2xs"
        >
          <table className="w-full text-left text-[11.5px] border-collapse">
            <thead>
              <tr className="bg-[#f2efe6] border-b border-[#e2ddd3] text-[#16282d] font-bold">
                {headerRow.map((cell, cIdx) => (
                  <th key={cIdx} className="px-2.5 py-1.5 whitespace-nowrap">
                    {renderInlineFormatting(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ede8dc]">
              {bodyRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-[#faf7f0] transition-colors text-[#2d3748]"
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

    if (line.startsWith("|") || (line.includes("|") && line.split("|").length >= 3)) {
      tableBuffer.push(line);
      continue;
    } else {
      flushTable(`block-${idx}`);
    }

    if (line.startsWith("#")) {
      const headingText = line.replace(/^#{1,6}\s*/, "");
      elements.push(
        <h5
          key={`heading-${idx}`}
          className="font-bold text-[#1b4332] text-[12.5px] mt-2 mb-1 border-b border-[#e8e4da]/70 pb-0.5"
        >
          {renderInlineFormatting(headingText)}
        </h5>
      );
      continue;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      const itemText = line.replace(/^[-*]\s+/, "");
      elements.push(
        <div
          key={`list-${idx}`}
          className="flex items-start gap-2 my-0.5 text-[12px] text-[#2d3748] leading-relaxed"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#2d6a4f] shrink-0 mt-1.5" />
          <span className="flex-1">{renderInlineFormatting(itemText)}</span>
        </div>
      );
      continue;
    }

    if (line.startsWith(">")) {
      const quoteText = line.replace(/^>\s*/, "");
      elements.push(
        <div
          key={`quote-${idx}`}
          className="border-l-2 border-[#2d6a4f] pl-2.5 my-1 text-[11.5px] italic text-[#4a5568]"
        >
          {renderInlineFormatting(quoteText)}
        </div>
      );
      continue;
    }

    elements.push(
      <p
        key={`p-${idx}`}
        className="text-[12px] text-[#2d3748] leading-relaxed my-0.5 select-text"
      >
        {renderInlineFormatting(line)}
      </p>
    );
  }

  flushTable("final");

  return (
    <div
      className={`space-y-1 transition-all ${
        !isExpanded ? "max-h-24 overflow-hidden relative" : ""
      }`}
    >
      {elements}
      {!isExpanded && (
        <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#faf8f5] to-transparent pointer-events-none" />
      )}
    </div>
  );
}


export const BrainKnowledgeVaultDrawer = memo(function BrainKnowledgeVaultDrawer({
  isOpen,
  onClose,
  vault,
  onStartRecallQuiz,
}: BrainKnowledgeVaultDrawerProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultItem[] | null>(null);
  const [searchAnswer, setSearchAnswer] = useState<string | null>(null);
  const [searchTier, setSearchTier] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingSources, setIsLoadingSources] = useState(false);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [connectedSources, setConnectedSources] = useState<ConnectedSourceItem[]>([]);
  const [expandedSnippetIds, setExpandedSnippetIds] = useState<Record<string, boolean>>({});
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
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedSnippetId(id);
      toast.success("Cuplikan teks berhasil disalin.");
      setTimeout(() => {
        setCopiedSnippetId((current) => (current === id ? null : current));
      }, 2500);
    }
  }, []);

  const handleExecuteDelete = useCallback(async () => {
    if (!confirmDeleteTarget) return;

    setIsDeleting(true);
    try {
      const res = await fetch(`/api/horizon/ingest?id=${encodeURIComponent(confirmDeleteTarget.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || `Dokumen "${confirmDeleteTarget.title}" berhasil dihapus.`);
        setConnectedSources((prev) => prev.filter((s) => s.id !== confirmDeleteTarget.id));
        setConfirmDeleteTarget(null);
      } else {
        toast.error(data.error || "Gagal menghapus dokumen.");
      }
    } catch {
      toast.error("Terjadi kendala jaringan saat menghapus dokumen.");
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
        router.push("/inbox");
      }
    },
    [onClose, router]
  );

  const handleDiscussWithHermes = useCallback(
    (snippet: string, title?: string) => {
      onClose();
      const contextParam = encodeURIComponent(
        `Bahas materi "${title || "Catatan"}":\n"${snippet.slice(0, 300)}"`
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
    fetch("/api/horizon/ingest")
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
      if (e.key === "Escape") {
        if (confirmDeleteTarget) {
          setConfirmDeleteTarget(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, confirmDeleteTarget]);

  // Lock body scroll when drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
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
        const res = await fetch("/api/horizon/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: targetQuery }),
          signal: searchAbortRef.current.signal,
        });

        const data = await res.json();
        if (data.success) {
          setSearchResults(data.results || []);
          setSearchAnswer(data.answer || null);
          setSearchTier(data.tier || 1);
        } else {
          toast.error(data.error || "Pencarian semantik gagal.");
        }
      } catch (err: unknown) {
        // Silently ignore aborted requests
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        toast.error("Gagal terhubung ke layanan pencarian semantik.");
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
      formData.append("file", file);
      formData.append("title", file.name);

      try {
        const res = await fetch("/api/horizon/ingest", {
          method: "POST",
          body: formData,
        });

        const data = await res.json();
        if (data.success) {
          toast.success(data.message || `Dokumen "${file.name}" berhasil diindeks ke Knowledge Vault.`);
          // Refresh sources list and update cache
          fetch("/api/horizon/ingest")
            .then((r) => r.json())
            .then((d) => {
              if (d.success && Array.isArray(d.sources)) {
                sourcesFetchedRef.current = true;
                setConnectedSources(d.sources);
              }
            });
        } else {
          toast.error(data.error || "Gagal mengindeks dokumen.");
        }
      } catch {
        toast.error("Terjadi kendala jaringan saat mengunggah dokumen.");
      } finally {
        setIsUploading(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    []
  );

  const fadingItems = useMemo(() => vault?.fadingItems ?? [], [vault?.fadingItems]);
  const fadingCount = vault?.fadingCount ?? fadingItems.length;
  const [expandedTopicIds, setExpandedTopicIds] = useState<Record<string, boolean>>({});

  const toggleTopicGroup = useCallback((key: string) => {
    setExpandedTopicIds((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const groupedFadingItems = useMemo(() => {
    const groups = new Map<string, {
      key: string;
      topicId: string | null;
      topicTitle: string;
      items: typeof fadingItems;
    }>();
    for (const item of fadingItems) {
      const key = item.topicId || "__general__";
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          topicId: item.topicId ?? null,
          topicTitle: item.topicTitle?.trim() || "Materi Umum",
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
          items.reduce((sum, i) => sum + i.retentionPercent, 0) / Math.max(1, items.length)
        );
        return { ...group, items, lowestRetention, averageRetention };
      })
      .sort((a, b) => a.lowestRetention - b.lowestRetention);
  }, [fadingItems]);

  const getRetentionTone = (percent: number) => {
    if (percent < 50) {
      return {
        bar: "bg-[#c85a32]",
        dot: "bg-[#c85a32]",
        badge: "bg-[#fee2e2]/85 text-[#991b1b] border-[#fecaca]",
      };
    }
    if (percent < 60) {
      return {
        bar: "bg-[#d97706]",
        dot: "bg-[#d97706]",
        badge: "bg-[#fef3c7]/90 text-[#92400e] border-[#fde68a]",
      };
    }
    return {
      bar: "bg-[#d9a441]",
      dot: "bg-[#d9a441]",
      badge: "bg-[#f9efd8] text-[#8f5500] border-[#ead9b4]",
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
      const params = new URLSearchParams({ openQuiz: "1", mode: "active-recall" });
      if (item.topicId) params.set("topicId", item.topicId);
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
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => {
            if (!isDeleting) setConfirmDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#faf8f4] border border-[#e5e0d6] shadow-2xl p-5 space-y-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 border border-red-200/80 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <h4 id="delete-dialog-title" className="text-sm font-bold text-[#16282d]">
                  Hapus Dokumen Repositori?
                </h4>
                <p className="text-xs text-[#5c6e72] leading-relaxed">
                  Dokumen <strong className="text-[#16282d] font-semibold break-all">&ldquo;{confirmDeleteTarget.title}&rdquo;</strong> beserta seluruh potongan teks dan vektor embedding 1536-dim di pgvector akan dihapus secara permanen.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ede8dd]">
              <button
                type="button"
                onClick={() => {
                  if (!isDeleting) setConfirmDeleteTarget(null);
                }}
                disabled={isDeleting}
                className="px-3.5 py-2 text-xs font-semibold text-[#475a5e] hover:text-[#16282d] bg-white hover:bg-[#f1ece3] border border-[#d2cbc0] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteDelete}
                disabled={isDeleting}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] active:bg-[#7f1d1d] rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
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
        className="fixed inset-y-0 right-0 h-full w-full sm:w-[440px] bg-[#faf7f0] shadow-2xl border-l border-[#e2ddd3] flex flex-col z-[110] transform transition-transform duration-300 ease-in-out text-[#16282d]"
      >
        {/* Drawer Header */}
        <header className="p-4 sm:p-5 border-b border-[#e8e4da] flex items-center justify-between bg-[#fcf9f2] shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#e8efe9] text-[#2d6a4f] flex items-center justify-center shrink-0 border border-[#dae5db]">
              <Brain className="w-5 h-5 text-[#2d6a4f]" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-[#16282d] leading-tight">
                Brankas Pengetahuan
              </h2>
              <p className="text-[12px] text-[#5c6e72] font-normal mt-0.5">
                Catatan &amp; materi pembelajaranmu
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Panel"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#dfd9cd] bg-[#faf7ee] text-[#4a5d61] text-xs font-medium hover:bg-[#ebe7dc] hover:text-[#16282d] transition-colors focus:outline-hidden focus:ring-2 focus:ring-[#2d6a4f]/30"
          >
            <X className="w-3.5 h-3.5" />
            <span className="text-[10px] uppercase font-semibold text-[#6b7c80] tracking-wider">
              ESC
            </span>
          </button>
        </header>

        {/* Drawer Scrollable Content */}
        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto flex-1">
          {/* Widget 1: Pencarian Semantik & Ingesti Instan */}
          <section className="bg-white border border-[#dfd9cd] rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="semantic-query-input"
                className="text-xs font-bold text-[#16282d] flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5 text-[#2d6a4f]" />
                <span>Cari &amp; Unggah Catatan</span>
              </label>

            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSearch();
              }}
              className="relative flex items-center mt-2"
            >
              <input
                id="semantic-query-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari catatan &amp; materi pembelajaran..."
                disabled={isSearching}
                className="w-full bg-[#faf7ee] border border-[#dfd9cd] rounded-xl pl-3.5 pr-32 py-2.5 text-xs text-[#16282d] placeholder-[#6b7c80] focus:ring-2 focus:ring-[#2d6a4f]/20 focus:border-[#2d6a4f] outline-hidden transition"
              />
              <div className="absolute right-1.5 top-1.5 bottom-1.5 flex items-center gap-1">
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  title="Cari Semantik"
                  className="bg-[#16282d] hover:bg-[#253d44] disabled:opacity-50 text-white p-1.5 rounded-lg flex items-center justify-center transition shadow-xs"
                >
                  {isSearching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="bg-[#2d6a4f] hover:bg-[#23533e] disabled:opacity-50 text-white text-[11px] font-medium px-2 py-1.5 rounded-lg flex items-center gap-1 transition-colors shadow-xs"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Memproses AI...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3 h-3 text-white" />
                      <span>Unggah File</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            <div className="flex items-center gap-1.5 flex-wrap mt-2.5 pt-2 border-t border-[#f3efe6]">
              <span className="text-[10px] text-[#6b7c80] font-medium mr-0.5">Topik:</span>
              {["#FastAPI", "#Docker", "#Webhook", "#Next.js"].map((tag) => {
                const cleanTag = tag.replace("#", "");
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setSearchQuery(cleanTag);
                      handleSearch(cleanTag);
                    }}
                    className="text-[10px] font-mono bg-[#faf7ee] hover:bg-[#ebe7dc] text-[#2d6a4f] px-2 py-0.5 rounded-md border border-[#e2ddd3] transition cursor-pointer"
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            {/* Panel Hasil Pencarian Semantik */}
            {isSearching && (
              <div className="mt-3.5 p-3 rounded-xl bg-[#faf7ee] border border-[#e8e4da] flex items-center gap-2.5 text-xs text-[#5c6e72]">
                <Loader2 className="w-4 h-4 animate-spin text-[#2d6a4f] shrink-0" />
                <span>Mencari koordinat semantik di Supabase pgvector 1536D...</span>
              </div>
            )}

            {searchResults !== null && !isSearching && (
              <div className="mt-3.5 space-y-2.5 pt-3 border-t border-[#e8e4da]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#2d6a4f]" />
                    <span className="text-[11px] font-bold text-[#16282d]">
                      Hasil Pencarian Semantik ({searchResults.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSearchResults(null)}
                    className="text-[10px] text-[#8a7f73] hover:text-[#16282d] underline font-medium"
                  >
                    Bersihkan
                  </button>
                </div>

                {searchAnswer && (
                  <div className="p-3 bg-[#e8efe9]/60 border border-[#cfe0d2] rounded-xl text-xs text-[#1f4e38] leading-relaxed">
                    <strong className="font-semibold block mb-1">Ringkasan Nalar AI:</strong>
                    {searchAnswer}
                  </div>
                )}

                {searchResults.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#faf7ee] border border-dashed border-[#dfd9cd] text-center text-xs text-[#6b7c80] space-y-1">
                    <p className="font-semibold text-[#16282d]">Tidak ditemukan potongan dokumen yang cocok di Knowledge Vault.</p>
                    <p className="text-[11.5px]">Coba gunakan kata kunci lain atau unggah file dokumen terkait melalui tombol Unggah PDF di atas.</p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                    {searchResults.map((item, idx) => {
                      const snippetId = item.id || `chunk-${idx}`;
                      const matchPct = Math.round(item.score * 100);
                      const isExpanded = Boolean(expandedSnippetIds[snippetId]);
                      const cleanText = cleanSpacedContent(item.content);
                      const isLong = cleanText.length > 200;

                      return (
                        <div
                          key={snippetId}
                          className="p-4 rounded-xl border border-[#e2dcce] bg-white shadow-xs hover:border-[#cfc6b5] transition-all space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-[#f0ece1] pb-2.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-[#1b4332] shrink-0" />
                              <h4 className="text-xs sm:text-[13px] font-bold text-[#16282d] truncate">
                                {item.title}
                              </h4>
                            </div>
                            <span className="text-[10px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#065f46] border border-[#a7f3d0] shrink-0">
                              {searchTier === 1 ? `pgvector • ${matchPct}% Relevan` : `Dokumen • ${matchPct}%`}
                            </span>
                          </div>

                          <div className="bg-[#faf8f5] p-3 rounded-lg border border-[#ede8dd]">
                            <MarkdownSnippetRenderer
                              content={item.content}
                              isExpanded={isExpanded}
                            />

                            {isLong && (
                              <button
                                type="button"
                                onClick={() => toggleSnippetExpand(snippetId)}
                                className="mt-2 text-xs font-semibold text-[#c85a32] hover:text-[#a0401d] inline-flex items-center gap-1 transition"
                              >
                                {isExpanded ? (
                                  <>
                                    <span>Ciutkan</span>
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  </>
                                ) : (
                                  <>
                                    <span>Lihat Selengkapnya ({cleanText.length} karakter)</span>
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  </>
                                )}
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleCopySnippet(cleanText, snippetId)}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5c6e72] hover:text-[#16282d] bg-[#f4f1eb] hover:bg-[#eae5db] px-2.5 py-1.5 rounded-lg transition"
                            >
                              {copiedSnippetId === snippetId ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-emerald-700 font-semibold">Tersalin!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-[#6b7c80]" />
                                  <span>Salin Cuplikan</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDiscussWithHermes(cleanText, item.title)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1b4332] hover:bg-[#143326] px-3 py-1.5 rounded-lg shadow-xs hover:shadow transition"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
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
              <div className="inline-flex items-center gap-1.5 bg-[#fef3c7]/70 text-[#92400e] border border-[#fde68a] px-2.5 py-1 rounded-full text-xs font-semibold">
                <CloudFog className="w-3.5 h-3.5 text-[#92400e]" />
                <span>Perlu Active Recall ({fadingCount} Subtopik)</span>
              </div>
              <p className="text-[11.5px] text-[#6b7c80] leading-relaxed pl-0.5">
                Subtopik dengan retensi{" "}
                <span className="font-semibold text-[#c85a32]">R &lt; 70%</span>, dikelompokkan
                per topik. <span className="font-semibold text-[#c85a32]">R &lt; 60%</span> =
                Memory Fog.
              </p>
              <p className="text-[10px] text-[#6b7c80] leading-relaxed pl-0.5 mt-0.5">
                Baris redup = subtopik belum selesai diuji (belum jadi bahan soal Active Recall).
              </p>
            </div>

            {groupedFadingItems.length === 0 ? (
              <div className="p-5 rounded-2xl border border-dashed border-[#d2cbc0] bg-white/70 text-center">
                <p className="text-xs font-semibold text-[#16282d]">
                  Belum ada subtopik yang memudar.
                </p>
                <p className="text-[11px] text-[#6b7c80] mt-1">
                  Semua materi tercatat masih terjaga atau belum memiliki data retensi.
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
                      className="rounded-2xl border border-[#e5e0d6] bg-white shadow-xs overflow-hidden transition-colors hover:border-[#d5cfc2]"
                    >
                      {/* Header topik: nomor, nama topik, cakupan subtopik, status, collapse */}
                      <button
                        type="button"
                        onClick={() => toggleTopicGroup(group.key)}
                        aria-expanded={isExpanded}
                        className="w-full flex items-center gap-2.5 px-3.5 py-3 bg-[#faf8f3] hover:bg-[#f4f0e7] transition-colors text-left cursor-pointer"
                      >
                        <span className="shrink-0 w-6 h-6 rounded-lg bg-white border border-[#e5e0d6] text-[10px] font-bold tabular-nums text-[#6b7c80] flex items-center justify-center">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="block text-[13px] font-bold text-[#16282d] leading-snug break-words">
                            {group.topicTitle}
                          </span>
                          <span className="block text-[10.5px] text-[#6b7c80]">
                            {group.items.length} subtopik perlu diulas &middot; terendah{" "}
                            <span className="font-semibold tabular-nums">
                              {group.lowestRetention}%
                            </span>
                          </span>
                        </span>
                        <span
                          className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold tabular-nums border ${tone.badge}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                          {group.averageRetention}%
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 text-[#8a7f73] transition-transform duration-200 ${
                            isExpanded ? "" : "-rotate-90"
                          }`}
                        />
                      </button>

                      {isExpanded && (
                        <div className="px-2 pt-1.5 pb-2">
                          {/* Baris subtopik: tanpa garis pemisah tegas, tonal hover */}
                          <div className="space-y-0.5">
                            {group.items.map((item) => {
                              const itemTone = getRetentionTone(item.retentionPercent);
                              const isCovered = item.isCovered === true;
                              return (
                                <div
                                  key={item.id}
                                  className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-[#f6f3ec] transition-colors ${
                                    !isCovered ? 'opacity-55' : ''
                                  }`}
                                  title={
                                    !isCovered
                                      ? 'Belum selesai diuji — belum jadi bahan soal Active Recall'
                                      : undefined
                                  }
                                >
                                  <span className="w-5 h-5 shrink-0 flex items-center justify-center">
                                    {isCovered ? (
                                      <CheckCircle2 className="w-3 h-3 text-[#2d6a4f]" />
                                    ) : (
                                      <Circle
                                        className="w-3 h-3 text-[#8a7f73]"
                                        strokeWidth={1.5}
                                        fill="none"
                                      />
                                    )}
                                  </span>
                                  <span
                                    title={cleanVaultConceptTitle(item.conceptTitle)}
                                    className={`min-w-0 flex-1 text-[12px] font-medium truncate ${!isCovered ? 'text-[#6b7c80]' : 'text-[#424849]'}`}
                                  >
                                    {cleanVaultConceptTitle(item.conceptTitle)}
                                  </span>
                                  <span className="w-10 h-1.5 rounded-full bg-[#eae5d9] overflow-hidden shrink-0">
                                    <span
                                      className={`block h-full rounded-full ${itemTone.bar}`}
                                      style={{
                                        width: `${Math.min(100, item.retentionPercent)}%`,
                                      }}
                                    />
                                  </span>
                                  <span
                                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold tabular-nums border ${itemTone.badge}`}
                                  >
                                    {item.retentionPercent}%
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {/* Aksi per topik */}
                          <div className="flex items-center gap-2 px-1 pt-2 pb-0.5 mt-1 border-t border-[#f0ece3]">
                            <button
                              type="button"
                              onClick={() => handleSelectTopic(representative)}
                              className="flex-1 bg-[#16282d] hover:bg-[#253d44] active:bg-[#16282d] text-white text-[11.5px] py-2 px-2.5 rounded-xl font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                              title="Buka Kuis Active Recall untuk topik ini (1 MCQ per subtopik yang sudah dicoret + 5 esai; bila belum ada subtopik beres: 3 MCQ + 1 esai umum topik)"
                            >
                              <Brain className="w-3.5 h-3.5 text-[#cbead9] shrink-0" />
                              <span>Mulai Active Recall</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSocratic(representative)}
                              className="border border-[#16282d]/15 bg-[#faf8f3] hover:bg-[#f0ece3] text-[#16282d] text-[11.5px] py-2 px-3 rounded-xl font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                              title="Tanya & Jawab Langsung Bersama Hermes AI Agent Nous Research"
                            >
                              <Compass className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0" />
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
            <div className="p-3 rounded-xl bg-[#efece3]/70 border border-[#e2ddd3] flex items-start gap-2.5">
              <Lightbulb className="w-4 h-4 text-[#793019] shrink-0 mt-0.5" />
              <p className="text-[11px] text-[#475a5e] leading-snug">
                <strong className="font-semibold text-[#16282d]">Tips Neurosains:</strong> Spaced
                repetition via Hermes WA mengembalikan kurva retensi ke 100% dalam ~2 menit
                tanya-jawab singkat.
              </p>
            </div>
          </section>

          {/* Widget 3: Repositori Terhubung (RAG Vault) */}
          <section className="space-y-3 pt-1">
            <div className="flex items-center justify-between border-b border-[#e8e4da] pb-2">
              <div className="flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-[#475a5e]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#475a5e]">
                  Dokumen Terhubung
                </h3>
              </div>
              <span className="text-[10px] font-bold bg-[#e8efe9] text-[#2d6a4f] px-2 py-0.5 rounded-full border border-[#d1e0d3]">
                {connectedSources.length} Dokumen Aktif
              </span>
            </div>

            {isLoadingSources ? (
              <div className="p-4 rounded-xl border border-dashed border-[#d2cbc0] bg-white/60 text-center">
                <p className="text-xs text-[#6b7c80] animate-pulse">Menghubungkan ke basis data pgvector...</p>
              </div>
            ) : connectedSources.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-[#d2cbc0] bg-white/70 text-center flex flex-col items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-[#f1eee7] text-[#6b7c80] flex items-center justify-center mb-2.5">
                  <FolderOpen className="w-5 h-5 text-[#6b7c80]" />
                </div>
                <h4 className="text-xs font-bold text-[#16282d]">Belum Ada Dokumen Terhubung</h4>
                <p className="text-[11px] text-[#6b7c80] max-w-xs mt-1 leading-snug">
                  Unggah file PDF atau catatan materi untuk menyimpan wawasan belajarmu di sini.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="mt-3.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16282d] hover:bg-[#253d44] active:bg-[#16282d] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#cbead9]" />
                  <span>{isUploading ? "Mengunggah..." : "Unggah Dokumen Pertama"}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {connectedSources.map((source) => (
                  <div
                    key={source.id}
                    className="bg-white border border-[#e5e0d6] p-3 rounded-xl flex items-center justify-between hover:border-[#d5cfc2] transition shadow-xs"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#eff6ff] text-[#2563eb] border border-[#dbeafe] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4 text-[#2563eb]" />
                      </div>
                      <div className="truncate">
                        <p className="text-xs font-semibold text-[#16282d] truncate">
                          {source.title}
                        </p>
                        <p className="text-[10px] text-[#6b7c80] font-mono mt-0.5">
                          {source.chunkCount || 1} potongan teks
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        pgvector
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTarget({ id: source.id, title: source.title })}
                        disabled={isDeleting && confirmDeleteTarget?.id === source.id}
                        className="text-[#8a7f73] hover:text-[#dc2626] hover:bg-[#fee2e2]/60 p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        title={`Hapus ${source.title} dan seluruh catatannya`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Drawer Footer */}
        <footer className="p-3.5 sm:p-4 border-t border-[#e8e4da] bg-[#f5f2e9] flex items-center justify-between text-xs text-[#5c6e72] shrink-0">


          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="text-[11px] text-[#2d6a4f] font-semibold hover:text-[#23533e] hover:underline flex items-center gap-1 transition cursor-pointer"
          >
            <Plus className="w-3 h-3 text-[#2d6a4f]" />
            <span>Tambah Dokumen</span>
          </button>
        </footer>
      </aside>
    </div>,
    document.body
  );
});
