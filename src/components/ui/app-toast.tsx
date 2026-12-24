"use client";

import { isValidElement, type ReactNode } from "react";
import {
  toast as sonnerToast,
  type Action,
  type ExternalToast,
} from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
  XCircle,
} from "lucide-react";

import { cn } from "@/lib/utils";

type ToastTone = "default" | "success" | "info" | "warning" | "error" | "loading";

const TONE_STYLES: Record<
  ToastTone,
  { accent: string; icon: string; Icon: typeof Info }
> = {
  default: {
    accent: "border-l-[var(--primary)]",
    icon: "text-[var(--primary)]",
    Icon: Info,
  },
  success: {
    accent: "border-l-[#2d6a4f] dark:border-l-[#52b788]",
    icon: "text-[#2d6a4f] dark:text-[#52b788]",
    Icon: CheckCircle2,
  },
  info: {
    accent: "border-l-[var(--muted-foreground)]",
    icon: "text-[var(--muted-foreground)]",
    Icon: Info,
  },
  warning: {
    accent: "border-l-[#d97706] dark:border-l-[#fbbf24]",
    icon: "text-[#d97706] dark:text-[#fbbf24]",
    Icon: AlertTriangle,
  },
  error: {
    accent: "border-l-[var(--destructive)]",
    icon: "text-[var(--destructive)]",
    Icon: XCircle,
  },
  loading: {
    accent: "border-l-[var(--primary)]",
    icon: "text-[var(--primary)]",
    Icon: Loader2,
  },
};

interface AppToastCardProps {
  id: string | number;
  tone: ToastTone;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: Action | ReactNode;
  cancel?: Action | ReactNode;
}

function isAction(value: unknown): value is Action {
  return (
    typeof value === "object" &&
    value !== null &&
    "label" in value &&
    "onClick" in value &&
    typeof (value as Action).onClick === "function"
  );
}

function AppToastCard({
  id,
  tone,
  title,
  description,
  icon,
  action,
  cancel,
}: AppToastCardProps) {
  const config = TONE_STYLES[tone];
  const Icon = config.Icon;
  const showClose = true;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "relative flex w-[372px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-2xl border border-l-[3px] border-[var(--border)] bg-[var(--popover)] p-4 pr-11 text-[var(--popover-foreground)] shadow-[0_16px_40px_-18px_rgba(15,32,28,0.35),0_2px_6px_-2px_rgba(15,32,28,0.08)]",
        config.accent
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center",
          config.icon
        )}
      >
        {icon ?? (
          <Icon
            className={cn("h-[18px] w-[18px]", tone === "loading" && "animate-spin")}
          />
        )}
      </span>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="text-[13.5px] font-semibold leading-snug tracking-[-0.01em]">
          {title}
        </div>
        {description ? (
          <div className="text-xs leading-relaxed text-muted-foreground">
            {description}
          </div>
        ) : null}
        {(action || cancel) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {isAction(action) ? (
              <button
                type="button"
                onClick={(event) => {
                  action.onClick(event);
                  if (!event.defaultPrevented) sonnerToast.dismiss(id);
                }}
                className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)]"
              >
                {action.label}
              </button>
            ) : action && isValidElement(action) ? (
              action
            ) : null}
            {isAction(cancel) ? (
              <button
                type="button"
                onClick={(event) => {
                  cancel.onClick(event);
                  if (!event.defaultPrevented) sonnerToast.dismiss(id);
                }}
                className="rounded-lg bg-[var(--secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--secondary-foreground)] transition-colors hover:bg-[var(--accent)]"
              >
                {cancel.label}
              </button>
            ) : cancel && isValidElement(cancel) ? (
              cancel
            ) : null}
          </div>
        )}
      </div>

      {showClose && (
        <button
          type="button"
          onClick={() => sonnerToast.dismiss(id)}
          aria-label="Tutup notifikasi"
          className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function showToast(
  tone: ToastTone,
  message: ReactNode,
  options?: ExternalToast
): string | number {
  const rawDescription = options?.description;
  const description =
    typeof rawDescription === "function" ? rawDescription() : rawDescription;
  const action = options?.action;
  const cancel = options?.cancel;
  const icon = options?.icon;

  const customOptions: ExternalToast = options ? { ...options } : {};
  delete customOptions.description;
  delete customOptions.action;
  delete customOptions.cancel;
  delete customOptions.icon;

  return sonnerToast.custom(
    (id) => (
      <AppToastCard
        id={id}
        tone={tone}
        title={message}
        description={description}
        icon={icon}
        action={action}
        cancel={cancel}
      />
    ),
    customOptions
  );
}

/**
 * Wrapper notifikasi berbasis Sonner headless (`toast.custom`).
 *
 * Semua notifikasi memakai kartu native proyek (token warna, sudut, ikon)
 * tanpa perlu override CSS global ataupun `!important`, sementara posisi,
 * animasi, swipe, dan timer tetap ditangani Sonner.
 */
export function createToast(defaults: ExternalToast = {}) {
  const withDefaults = (options?: ExternalToast): ExternalToast => ({
    ...defaults,
    ...options,
  });

  return Object.assign(
    (message: ReactNode, options?: ExternalToast) =>
      showToast("default", message, withDefaults(options)),
    {
      success: (message: ReactNode, options?: ExternalToast) =>
        showToast("success", message, withDefaults(options)),
      info: (message: ReactNode, options?: ExternalToast) =>
        showToast("info", message, withDefaults(options)),
      warning: (message: ReactNode, options?: ExternalToast) =>
        showToast("warning", message, withDefaults(options)),
      error: (message: ReactNode, options?: ExternalToast) =>
        showToast("error", message, withDefaults(options)),
      loading: (message: ReactNode, options?: ExternalToast) =>
        showToast("loading", message, withDefaults(options)),
      custom: sonnerToast.custom,
      dismiss: sonnerToast.dismiss,
      promise: sonnerToast.promise,
    }
  );
}

export const toast = createToast();
