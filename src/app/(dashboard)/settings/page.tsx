'use client';

import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';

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

  // The URL (`?tab=`) is the single source of truth for the active
  // section — deep-linkable, and it keeps the existing links in the
  // app sidebar/header working.
  const section = resolveSection(searchParams.get('tab'));

  const go = (next: SettingsSection) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    router.replace(`/settings?${params.toString()}`);
  };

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
    }
  };

  return (
    <div className="settings-page @container mx-auto max-w-[1296px] px-[clamp(16px,4.8%,62px)] pt-6 pb-12 text-[#162725] sm:pt-10 dark:text-[#e5ede9] print:p-0">
      <SettingsRail active={section} onSelect={go} />
      {renderActivePanel()}
    </div>
  );
}
