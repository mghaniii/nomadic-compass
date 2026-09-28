'use client';

import { useMemo, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';

import { useTheme } from '@/hooks/use-theme';
import { SettingsRail } from '@/components/settings/settings-rail';
import {
  resolveSection,
  type SettingsSection,
} from '@/components/settings/settings-sections';

function SettingsPanelSkeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="bg-muted h-8 w-48 rounded-lg" />
      <div className="bg-muted/60 h-64 w-full rounded-2xl" />
    </div>
  );
}

// Code Splitting & Dynamic Imports: Only load the active panel bundle
const SettingsOverview = dynamic(
  () =>
    import('@/components/settings/settings-overview').then(
      (m) => m.SettingsOverview
    ),
  { loading: () => <SettingsPanelSkeleton /> }
);

const ProfileForm = dynamic(
  () => import('@/components/settings/profile-form').then((m) => m.ProfileForm),
  { loading: () => <SettingsPanelSkeleton /> }
);

const SecurityPanel = dynamic(
  () =>
    import('@/components/settings/security-panel').then((m) => m.SecurityPanel),
  { loading: () => <SettingsPanelSkeleton /> }
);

const AppearancePanel = dynamic(
  () =>
    import('@/components/settings/appearance-panel').then(
      (m) => m.AppearancePanel
    ),
  { loading: () => <SettingsPanelSkeleton /> }
);

const WhatsAppConfig = dynamic(
  () =>
    import('@/components/settings/whatsapp-config').then(
      (m) => m.WhatsAppConfig
    ),
  { loading: () => <SettingsPanelSkeleton /> }
);

const TemplateManager = dynamic(
  () =>
    import('@/components/settings/template-manager').then(
      (m) => m.TemplateManager
    ),
  { loading: () => <SettingsPanelSkeleton /> }
);

const FieldsAndTagsPanel = dynamic(
  () =>
    import('@/components/settings/fields-and-tags-panel').then(
      (m) => m.FieldsAndTagsPanel
    ),
  { loading: () => <SettingsPanelSkeleton /> }
);

export default function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { mode } = useTheme();

  // The URL (`?tab=`) is the single source of truth for the active
  // section — deep-linkable, and it keeps the existing links in the
  // app sidebar/header working.
  const section = resolveSection(searchParams.get('tab'));

  const go = (next: SettingsSection) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    router.replace(`/settings?${params.toString()}`, { scroll: false });
  };

  const hints: Partial<Record<SettingsSection, ReactNode>> = useMemo(
    () => ({
      appearance: mode.charAt(0).toUpperCase() + mode.slice(1),
    }),
    [mode]
  );

  const renderActivePanel = () => {
    switch (section) {
      case 'overview':
        return <SettingsOverview onSelect={go} />;
      case 'profile':
        return <ProfileForm />;
      case 'security':
        return <SecurityPanel />;
      case 'appearance':
        return <AppearancePanel />;
      case 'whatsapp':
        return <WhatsAppConfig />;
      case 'templates':
        return <TemplateManager />;
      case 'fields':
        return <FieldsAndTagsPanel />;
      default:
        return <SettingsOverview onSelect={go} />;
    }
  };

  return (
    <div>
      <div className="print:hidden">
        <h1 className="text-foreground text-2xl font-bold tracking-tight">
          Settings
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Everything in one place — your account and your workspace. Pick a
          section to manage it.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)] lg:items-start">
        <div className="print:hidden">
          <SettingsRail active={section} onSelect={go} hints={hints} />
        </div>
        <div className="min-w-0">{renderActivePanel()}</div>
      </div>
    </div>
  );
}
