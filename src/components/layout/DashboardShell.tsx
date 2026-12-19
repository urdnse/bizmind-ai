import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  HelpCircle,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  MessagesSquare,
  Moon,
  Plus,
  Server,
  Settings,
  Sun,
  X,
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

interface NavGroup {
  heading: string;
  items: { id: DashboardRoute; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'WORKSPACE',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'playground', label: 'AI Playground', icon: MessageSquareText },
      { id: 'conversations', label: 'Conversations', icon: MessagesSquare },
      { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
    ],
  },
  {
    heading: 'AI MANAGEMENT',
    items: [
      { id: 'providers', label: 'AI Providers', icon: Server },
      { id: 'models', label: 'Model Library', icon: Cpu },
      { id: 'analytics', label: 'Usage & Analytics', icon: BarChart3 },
    ],
  },
  {
    heading: 'PREFERENCES',
    items: [
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'support', label: 'Help & Support', icon: HelpCircle },
    ],
  },
];

const ROUTE_TITLES: Record<DashboardRoute, string> = {
  overview: 'Overview',
  playground: 'AI Playground',
  conversations: 'Conversations',
  knowledge: 'Knowledge Base',
  providers: 'AI Providers',
  models: 'Model Library',
  analytics: 'Usage & Analytics',
  settings: 'Settings',
  support: 'Help & Support',
};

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
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials = settings.userName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarBody = (isMobile = false) => (
    <div className="flex h-full flex-col">
      <div className={`flex h-16 items-center border-b border-violet-400/14 px-4 ${collapsed && !isMobile ? 'justify-center' : 'justify-between'}`}>
        <button
          type="button"
          onClick={onGoToLanding}
          className="flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          aria-label="Return to BizMind AI landing page"
        >
          <BrandMark compact={collapsed && !isMobile} />
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-violet-500/10 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-violet-500/10 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {!isMobile && collapsed && (
        <div className="flex justify-center pt-3">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-violet-500/10 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Workspace navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            {(!collapsed || isMobile) && (
              <div className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-slate-500 dark:text-[#7E7895]">
                {group.heading}
              </div>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed && !isMobile ? item.label : undefined}
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      collapsed && !isMobile ? 'justify-center px-0' : ''
                    } ${
                      active
                        ? 'bg-violet-600/15 text-violet-700 dark:bg-violet-600/20 dark:text-white ring-1 ring-inset ring-violet-500/30'
                        : 'text-slate-600 hover:bg-violet-500/10 hover:text-slate-950 dark:text-[#A9A3BC] dark:hover:bg-white/[0.04] dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-violet-600 dark:text-violet-300' : 'text-slate-500 dark:text-[#8E89A0]'
                      }`}
                    />
                    {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    {(!collapsed || isMobile) && item.id === 'providers' && (
                      <span className="ml-auto font-mono text-[11px] text-slate-500 dark:text-violet-300/80 tabular-nums">
                        {connectedProviderCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Profile section */}
      <div className="border-t border-violet-400/14 p-3">
        <button
          type="button"
          onClick={() => {
            onNavigate('settings');
            setMobileOpen(false);
          }}
          className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-violet-500/10 ${
            collapsed && !isMobile ? 'justify-center' : ''
          }`}
          aria-label="Open profile settings"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-indigo-700 font-display text-xs font-bold text-white">
            {initials || 'EV'}
          </span>
          {(!collapsed || isMobile) && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-950 dark:text-white">
                {settings.userName}
              </span>
              <span className="block truncate text-xs text-slate-500 dark:text-[#8E89A0]">
                {settings.userRole}
              </span>
            </span>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 border-r border-violet-400/14 bg-[var(--bg-secondary)] transition-[width] duration-200 lg:block ${
          collapsed ? 'w-[76px]' : 'w-[256px]'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[268px] border-r border-violet-400/18 bg-[var(--bg-secondary)] shadow-2xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-violet-400/14 bg-[var(--bg-primary)]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open workspace navigation"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-violet-400/20 text-slate-700 hover:bg-violet-500/10 dark:text-violet-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-500 dark:text-[#8E89A0] sm:inline">Workspace</span>
              <span className="hidden text-slate-400 dark:text-[#6E6785] sm:inline">/</span>
              <span className="truncate font-display font-semibold text-slate-950 dark:text-white">
                {ROUTE_TITLES[activeRoute]}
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

        <main className={`flex-1 ${activeRoute === 'playground' ? 'p-0' : 'p-4 sm:p-6 lg:p-8'}`}>
          <div className={activeRoute === 'playground' ? 'h-[calc(100vh-4rem)]' : 'mx-auto max-w-7xl'}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
