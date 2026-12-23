import React from 'react';
import Dock from './Dock';
import {
  BarChart3,
  BookOpen,
  Cpu,
  Globe,
  HelpCircle,
  LayoutDashboard,
  MessageSquareText,
  MessagesSquare,
  Moon,
  Plus,
  Server,
  Settings,
  Sun,
} from 'lucide-react';
import type { AppSettings, DashboardRoute } from '../../types/bizmind';
import { BrandMark } from '../common/BrandMark';

interface DashboardShellProps {
  activeRoute: DashboardRoute;
  onNavigate: (route: DashboardRoute) => void;
  onGoToLanding: () => void;
  onStartNewChat: () => void;
  settings: AppSettings;
  onToggleTheme: () => void;
  connectedProviderCount: number;
  children: React.ReactNode;
}

const routes = [
  ['overview', 'Overview', LayoutDashboard],
  ['playground', 'AI Playground', MessageSquareText],
  ['conversations', 'Conversations', MessagesSquare],
  ['knowledge', 'Knowledge Base', BookOpen],
  ['providers', 'AI Providers', Server],
  ['models', 'Model Library', Cpu],
  ['analytics', 'Usage & Analytics', BarChart3],
  ['settings', 'Settings', Settings],
  ['support', 'Help & Support', HelpCircle],
] as const;

export const DashboardShell: React.FC<DashboardShellProps> = ({
  activeRoute,
  onNavigate,
  onGoToLanding,
  onStartNewChat,
  settings,
  onToggleTheme,
  connectedProviderCount,
  children,
}) => {
  const items = routes.map(([id, label, Icon]) => ({
    label,
    icon: <Icon className="size-[1em]" strokeWidth={1.8} />,
    active: activeRoute === id,
    badge: id === 'providers' && connectedProviderCount ? connectedProviderCount : undefined,
    onClick: () => onNavigate(id),
  }));
  const title = routes.find(([id]) => id === activeRoute)?.[1];

  return (
    <div className="flex min-h-dvh bg-[var(--bg-primary)] text-[var(--text-primary)] [--dock-space:calc(76px+env(safe-area-inset-bottom))] sm:[--dock-space:calc(94px+env(safe-area-inset-bottom))]">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-violet-400/14 bg-[var(--bg-primary)]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={onGoToLanding} aria-label="Return to website" className="flex shrink-0">
              <BrandMark compact />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-500 dark:text-[#8E89A0] sm:inline">BizMind AI</span>
              <span className="hidden text-slate-400 dark:text-[#6E6785] sm:inline">/</span>
              <span className="truncate font-display font-semibold text-slate-950 dark:text-white">
                {title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoToLanding}
              className="hidden items-center gap-1.5 rounded-lg border border-violet-400/20 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-violet-500/10 dark:text-[#CFCBE0] sm:inline-flex whitespace-nowrap shrink-0"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              Website
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-violet-400/20 text-slate-700 transition-colors hover:bg-violet-500/10 dark:text-violet-200"
            >
              {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onStartNewChat}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Chat
            </button>
          </div>
        </header>

        <main className={`flex-1 mb-[var(--dock-space)] ${activeRoute === 'playground' ? 'p-0' : 'p-4 sm:p-6 lg:p-8'}`}>
          <div className={activeRoute === 'playground' ? 'h-[calc(100dvh-4rem-var(--dock-space))]' : 'mx-auto max-w-7xl'}>
            {children}
          </div>
        </main>
      </div>
      <nav aria-label="Workspace navigation" className="pointer-events-none fixed inset-x-0 bottom-[env(safe-area-inset-bottom)] z-30 h-0 [&_.dock]:pointer-events-auto">
        <Dock items={[...items.slice(0, 7), { separator: true }, ...items.slice(7)]} theme={settings.theme} />
      </nav>
    </div>
  );
};
