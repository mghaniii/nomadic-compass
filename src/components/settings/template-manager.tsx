'use client';
import { useState } from 'react';
import {
  BookOpen,
  Copy,
  FileText,
  Lightbulb,
  MessageSquareText,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { toast } from '@/components/ui/app-toast';
import {
  loadTemplates,
  TEMPLATE_KEY,
  saveList,
  type LearningTemplate,
} from './learning-preferences';
import {
  ChatLink,
  stack,
  panel,
  primary,
  secondary,
  muted,
  divider,
  heading,
  field,
  tones,
} from './settings-ui';

function category(item: LearningTemplate) {
  if (item.id === 'default-analogy')
    return { icon: Lightbulb, color: tones.amber, label: 'Analogi' };
  return {
    recall: { icon: MessageSquareText, color: tones.blue, label: 'Pemahaman' },
    reflection: { icon: BookOpen, color: tones.purple, label: 'Refleksi' },
    nglakoni: { icon: Target, color: tones.green, label: 'Aksi Nyata' },
    custom: { icon: FileText, color: tones.pink, label: 'Kustom' },
  }[item.category];
}
export function TemplateManager() {
  const [templates, setTemplates] = useState(loadTemplates);
  const [adding, setAdding] = useState(false);
  function persist(items: LearningTemplate[]) {
    if (!saveList(TEMPLATE_KEY, items)) {
      toast.error('Templat gagal disimpan. Periksa izin penyimpanan browser.');
      return false;
    }
    setTemplates(items);
    return true;
  }
  async function copy(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      toast.success('Prompt disalin');
    } catch {
      toast.error(
        'Tidak dapat mengakses papan klip. Pilih dan salin teks prompt secara manual.'
      );
    }
  }
  return (
    <section className={stack}>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
        <div>
          <h2 className={heading}>Templat belajar</h2>
          <p className={muted + ' mt-1.5'}>
            Pilih dan salin prompt untuk memulai Dialog Sokratis.
          </p>
        </div>
        <button
          type="button"
          className={adding ? secondary : primary}
          aria-expanded={adding}
          onClick={() => setAdding(!adding)}
        >
          {adding ? (
            'Batal'
          ) : (
            <>
              <Plus size={18} />
              Tambah templat
            </>
          )}
        </button>
      </div>
      {adding && (
        <form
          className={panel + ' grid gap-4 text-sm font-medium'}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const name = String(data.get('name')).trim(),
              content = String(data.get('content')).trim();
            if (!name || !content)
              return toast.error('Isi nama dan prompt templat.');
            if (
              persist([
                { id: crypto.randomUUID(), name, content, category: 'custom' },
                ...templates,
              ])
            )
              setAdding(false);
          }}
        >
          <label>
            Nama templat
            <input
              id="template-name"
              name="name"
              className={field + ' mt-2'}
              maxLength={60}
              required
            />
          </label>
          <label>
            Isi prompt
            <textarea
              id="template-content"
              name="content"
              className={field + ' mt-2 min-h-28 py-3'}
              maxLength={2000}
              required
            />
          </label>
          <button className={primary + ' justify-self-end'}>Simpan</button>
        </form>
      )}
      <div className="grid gap-[var(--panel-gap)] @2xl:grid-cols-2">
        {templates.length === 0 && (
          <p>Belum ada templat. Pilih Tambah templat untuk membuatnya.</p>
        )}
        {templates.map((item) => {
          const { icon: Icon, label, color } = category(item);
          return (
            <article
              key={item.id}
              className={
                panel +
                ' flex flex-col wrap-anywhere @2xl:px-[26px] @2xl:py-[23px]'
              }
            >
              <h3 className="flex items-center gap-3.5 text-lg font-bold tracking-[-.035em]">
                <span
                  className={
                    color +
                    ' grid size-11 shrink-0 place-items-center rounded-xl'
                  }
                >
                  <Icon size={21} />
                </span>
                {item.name}
              </h3>
              <p
                className={
                  muted +
                  ' mt-4 flex-1 pb-5 whitespace-pre-wrap @2xl:min-h-[92px]'
                }
              >
                {item.content}
              </p>
              <div
                className={
                  divider + ' flex flex-wrap items-center gap-2 border-t pt-4'
                }
              >
                <span
                  className={
                    color +
                    ' mr-auto rounded-md px-2.5 py-1 text-xs font-semibold'
                  }
                >
                  {label}
                </span>
                {item.category === 'custom' && (
                  <button
                    type="button"
                    onClick={() =>
                      persist(templates.filter((t) => t.id !== item.id))
                    }
                    className="grid size-9 place-items-center rounded-lg text-red-600 hover:bg-red-50"
                    aria-label={'Hapus ' + item.name}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => copy(item.content)}
                  className={secondary + ' min-h-[34px]! px-3.5! py-1!'}
                >
                  <Copy size={15} />
                  Salin
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <ChatLink
        title="Lanjutkan ke Dialog Sokratis"
        description="Tempel prompt yang sudah kamu salin ke kolom percakapan."
      />
    </section>
  );
}
