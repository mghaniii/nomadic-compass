'use client';

import { useState } from 'react';
import { toast } from '@/components/ui/app-toast';
import { Plus, X, Tag } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { glassCard } from './surfaces';
import { SettingsPanelHead } from './settings-panel-head';

const STORAGE_KEY = 'nomadic-compass:learning-tags';

const DEFAULT_TAGS = [
  'Self-Directed Learning',
  'Heutagogy',
  'Active Recall',
  'Spaced Repetition',
  'Tri-Nga',
];

/**
 * Read stored tags once. Returns defaults when storage is
 * unavailable or empty.
 */
function loadTags(): string[] {
  if (typeof window === 'undefined') return DEFAULT_TAGS;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as string[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Private browsing / sandboxed storage — fall through to defaults.
  }
  return DEFAULT_TAGS;
}

/**
 * Learning tags & preferences — topic tags that describe the learner's
 * focus areas. MVP uses localStorage (device-scoped); a later phase can
 * promote these to the learners table if cross-device sync is needed.
 */
export function FieldsAndTagsPanel() {
  const { learner } = useAuth();

  const [tags, setTags] = useState<string[]>(loadTags);
  const [newTag, setNewTag] = useState('');

  const persist = (next: string[]) => {
    setTags(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage may be unavailable; ignore.
    }
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTag.trim();
    if (!trimmed) return;
    if (tags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      toast.error('Tag sudah ada');
      return;
    }

    persist([...tags, trimmed]);
    setNewTag('');
    toast.success('Tag ditambahkan');
  };

  const handleRemoveTag = (tag: string) => {
    persist(tags.filter((t) => t !== tag));
    toast.success('Tag dihapus');
  };

  return (
    <section className="max-w-3xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="Learning tags"
        description="Tag fokus pembelajaran Anda. Digunakan Hermes untuk menyesuaikan konteks dialog."
      />

      <div className="space-y-4">
        {/* Learning Tags */}
        <Card className={glassCard}>
          <CardContent className="space-y-4 pt-6">
            <div className="flex items-center gap-2">
              <Tag className="size-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                Topik Fokus
              </h3>
            </div>

            <div className="flex flex-wrap gap-2">
              {tags.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Belum ada tag. Tambahkan topik fokus Anda di bawah.
                </p>
              ) : (
                tags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="secondary"
                    className="gap-1.5 py-1.5 pl-3 pr-1.5"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="rounded-full p-0.5 hover:bg-muted-foreground/20 transition-colors"
                      aria-label={`Hapus ${tag}`}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))
              )}
            </div>

            <form onSubmit={handleAddTag} className="flex gap-2">
              <Input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="Tambah topik fokus..."
                maxLength={40}
                className="flex-1"
              />
              <Button type="submit" variant="outline" className="shrink-0">
                <Plus className="size-4" />
                <span className="hidden sm:inline">Tambah</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Learner Preferences (Read-Only) */}
        <Card className={glassCard}>
          <CardContent className="space-y-4 pt-6">
            <h3 className="text-sm font-semibold text-foreground">
              Preferensi Pembelajaran
            </h3>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Persona</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {learner?.persona_mode ?? 'sokratis'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Timezone</dt>
                <dd className="mt-0.5 text-foreground">
                  {learner?.timezone ?? 'Asia/Jakarta'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Locale</dt>
                <dd className="mt-0.5 text-foreground">
                  {learner?.locale ?? 'id-ID'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">DND Window</dt>
                <dd className="mt-0.5 text-foreground">22:00 - 07:00</dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              Preferensi ini dapat diubah di{' '}
              <a href="/settings?tab=profile" className="text-primary hover:underline">
                halaman profil
              </a>
              .
            </p>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}