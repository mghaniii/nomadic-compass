'use client';

import { useState } from 'react';
import { toast } from '@/components/ui/app-toast';
import {
  Plus,
  Trash2,
  Loader2,
  Sparkles,
  Copy,
  ArrowUpRight,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { glassCard } from './surfaces';
import { SettingsPanelHead } from './settings-panel-head';

const STORAGE_KEY = 'nomadic-compass:learning-templates';

interface LearningTemplate {
  id: string;
  name: string;
  content: string;
  category: 'recall' | 'reflection' | 'nglakoni' | 'custom';
}

const DEFAULT_TEMPLATES: LearningTemplate[] = [
  {
    id: 'default-socratic',
    name: 'Uji Pemahaman Sokratis',
    content:
      'Tolong uji pemahaman saya tentang materi ini dengan pertanyaan sokratis bertahap.',
    category: 'recall',
  },
  {
    id: 'default-analogy',
    name: 'Jelaskan dengan Analogi',
    content: 'Jelaskan konsep ini menggunakan analogi sederhana dari kehidupan sehari-hari.',
    category: 'recall',
  },
  {
    id: 'default-reflection',
    name: 'Refleksi Harian',
    content:
      'Bantu saya merefleksikan apa yang saya pelajari hari ini: apa yang sudah paham, apa yang masih bingung, dan langkah kecil besok.',
    category: 'reflection',
  },
  {
    id: 'default-nglakoni',
    name: 'Ide Aksi Nyata',
    content:
      'Berikan saya satu ide aksi nyata (Nglakoni) untuk membuktikan pemahaman saya tentang topik ini.',
    category: 'nglakoni',
  },
];

const CATEGORY_LABELS: Record<LearningTemplate['category'], string> = {
  recall: 'Active Recall',
  reflection: 'Refleksi',
  nglakoni: 'Aksi Nyata',
  custom: 'Kustom',
};

const CATEGORY_STYLES: Record<LearningTemplate['category'], string> = {
  recall: 'bg-secondary/15 text-secondary border-secondary/30',
  reflection: 'bg-primary/10 text-primary border-primary/20',
  nglakoni: 'bg-tertiary/15 text-tertiary border-tertiary/30',
  custom: 'bg-muted text-muted-foreground border-border',
};

/**
 * Learning templates — saved prompt templates for quick access in the
 * Socratic dialog. MVP uses localStorage (device-scoped); a later phase
 * can promote these to a Supabase table if cross-device sync is needed.
 */
/**
 * Read stored templates once. Returns defaults when storage is
 * unavailable or empty — mirrors the wacrm theme-pref pattern.
 */
function loadTemplates(): LearningTemplate[] {
  if (typeof window === 'undefined') return DEFAULT_TEMPLATES;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as LearningTemplate[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Private browsing / sandboxed storage — fall through to defaults.
  }
  return DEFAULT_TEMPLATES;
}

export function TemplateManager() {
  const [templates, setTemplates] = useState<LearningTemplate[]>(loadTemplates);
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newContent, setNewContent] = useState('');
  const [saving, setSaving] = useState(false);

  const persist = (next: LearningTemplate[]) => {
    setTemplates(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage may be unavailable (private browsing); ignore.
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newName.trim();
    const trimmedContent = newContent.trim();
    if (!trimmedName || !trimmedContent) {
      toast.error('Nama dan isi template wajib diisi');
      return;
    }

    setSaving(true);
    const next: LearningTemplate = {
      id: `custom-${Date.now()}`,
      name: trimmedName,
      content: trimmedContent,
      category: 'custom',
    };
    persist([next, ...templates]);
    setNewName('');
    setNewContent('');
    setShowForm(false);
    setSaving(false);
    toast.success('Template ditambahkan');
  };

  const handleDelete = (id: string) => {
    persist(templates.filter((t) => t.id !== id));
    toast.success('Template dihapus');
  };

  const handleCopy = (content: string) => {
    navigator.clipboard.writeText(content);
    toast.success('Prompt disalin ke clipboard');
  };

  return (
    <section className="max-w-3xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="Learning templates"
        description="Prompt template untuk akses cepat di dialog sokratis. Salin dan gunakan di Halaman Chat Web."
        action={
          <Button
            onClick={() => setShowForm((v) => !v)}
            variant="outline"
            className="shrink-0"
          >
            <Plus className="size-4" />
            <span className="hidden sm:inline">Tambah Template</span>
          </Button>
        }
      />

      {showForm && (
        <Card className="glassCard mb-4">
          <CardContent className="space-y-4 pt-6">
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="template-name">Nama Template</Label>
                <Input
                  id="template-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Contoh: Review mingguan"
                  maxLength={60}
                  disabled={saving}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="template-content">Isi Prompt</Label>
                <Textarea
                  id="template-content"
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Tulis prompt untuk Hermes..."
                  rows={3}
                  maxLength={500}
                  disabled={saving}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    'Simpan'
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {templates.length === 0 ? (
          <Card className={glassCard}>
            <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
              <Sparkles className="size-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Belum ada template. Tambahkan prompt yang sering Anda gunakan.
              </p>
            </CardContent>
          </Card>
        ) : (
          templates.map((t) => (
            <Card key={t.id} className={glassCard}>
              <CardContent className="space-y-3 pt-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-foreground">
                        {t.name}
                      </h4>
                      <Badge
                        variant="outline"
                        className={`shrink-0 ${CATEGORY_STYLES[t.category]}`}
                      >
                        {CATEGORY_LABELS[t.category]}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground line-clamp-2">
                      {t.content}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopy(t.content)}
                  >
                    <Copy className="size-3.5" />
                    Salin
                  </Button>
                  {t.category === 'custom' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDelete(t.id)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      Hapus
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <Card className="glassCard mt-4">
        <CardContent className="pt-6">
          <a href="/inbox">
            <Button variant="outline" className="w-full justify-between">
              <span>Gunakan di Halaman Chat Web</span>
              <ArrowUpRight className="size-4" />
            </Button>
          </a>
        </CardContent>
      </Card>
    </section>
  );
}
