import Link from 'next/link';
import { MessageSquareText, type LucideIcon } from 'lucide-react';
import type { Learner } from '@/hooks/use-auth';

export const card =
  'min-w-0 rounded-2xl border border-[#dfe8e5] bg-white shadow-xs dark:border-white/10 dark:bg-[#162325]';
export const panel = card + ' p-[var(--panel-pad)]';
export const stack = 'grid min-w-0 gap-[var(--panel-gap)]';
export const muted = 'text-[#596d69] dark:text-[#afc4bf] text-[15px] leading-6';
export const heading = 'text-[21px] font-bold tracking-[-.04em] leading-7';
export const divider = 'border-[#dfe8e5] dark:border-white/10';
export const field =
  'block h-[45px] w-full min-w-0 rounded-[9px] border border-[#d6e2df] bg-white px-3.5 text-[15px] font-normal placeholder:text-[#71827f] outline-none focus:border-emerald-600 focus:ring-3 focus:ring-emerald-600/10 dark:bg-[#102023] dark:border-white/20 dark:placeholder:text-slate-400';
const action =
  'inline-flex min-h-[43px] items-center justify-center gap-2 rounded-[9px] px-[18px] py-2 text-sm font-semibold shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60';
export const primary =
  action + ' bg-[var(--settings-accent)] text-white hover:brightness-90';
export const secondary =
  action +
  ' border border-[#d9e4e1] bg-white hover:bg-[#f2f8f6] dark:bg-[#152728] dark:hover:bg-white/10 dark:border-white/15';
export const notice =
  'flex flex-wrap items-center gap-4 rounded-2xl border border-[#c9eadd] bg-[#e9f7f2] p-5 @2xl:px-[26px] @2xl:py-[25px] dark:border-emerald-700/50 dark:bg-emerald-900/20';
export const tones = {
  green: 'bg-[#dff6ee] text-[#00795b]',
  blue: 'bg-[#eaf0ff] text-[#2862df]',
  purple: 'bg-[#f1ebff] text-[#7540d6]',
  amber: 'bg-[#fff3da] text-[#a86000]',
  pink: 'bg-[#fceaf0] text-[#be3764]',
  whatsapp: 'bg-[#def9e9] text-[#008845]',
};
export function PanelTitle({
  icon: Icon,
  tone = 'green',
  children,
}: {
  icon: LucideIcon;
  tone?: keyof typeof tones;
  children: React.ReactNode;
}) {
  return (
    <h2 className="flex items-center gap-3 text-[19px] leading-tight font-bold tracking-[-.035em]">
      <span
        className={
          'grid size-10 shrink-0 place-items-center rounded-[10px] ' +
          tones[tone]
        }
      >
        <Icon size={20} />
      </span>
      {children}
    </h2>
  );
}
export function ChatLink({
  description,
  title,
}: {
  description: string;
  title: string;
}) {
  return (
    <div className={notice}>
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#d2f1e5] text-[#00795b]">
        <MessageSquareText size={20} />
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="font-semibold">{title}</h3>
        <p className={muted + ' mt-1'}>{description}</p>
      </div>
      <Link
        href="/inbox"
        className={secondary + ' text-[#00694f] dark:text-emerald-300'}
      >
        Buka chat web
      </Link>
    </div>
  );
}
export function QuietHours({ learner }: { learner: Learner | null }) {
  if (!learner) return <>—</>;
  const format = (value: string) => value.slice(0, 5).replace(':', '.');
  return (
    <>
      {format(learner.dnd_start_time || '22:00')} –{' '}
      {format(learner.dnd_end_time || '07:00')}{' '}
      <span className="text-[.8em]">
        {learner.timezone === 'Asia/Jakarta' ? 'WIB' : learner.timezone}
      </span>
    </>
  );
}
