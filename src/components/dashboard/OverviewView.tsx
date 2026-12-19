import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  Cpu,
  MessageSquarePlus,
  Plus,
} from 'lucide-react';
import type { AIModel, AIProvider, Conversation, DashboardRoute } from '../../types/bizmind';
import { ACTIVITY_SERIES } from '../../data/mockData';
import { formatNumber, getStatusLabel } from '../../utils/bizmind';
import { ProviderBadge } from '../common/ProviderBadge';

interface OverviewViewProps {
  providers: AIProvider[];
  models: AIModel[];
  conversations: Conversation[];
  onNavigate: (route: DashboardRoute) => void;
  onStartNewChat: () => void;
  onOpenAddProvider: () => void;
  onOpenConversation: (id: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  providers,
  models,
  conversations,
  onNavigate,
  onStartNewChat,
  onOpenAddProvider,
  onOpenConversation,
}) => {
  const connectedCount = providers.filter((p) => p.status === 'connected').length;
  const totalRequests = providers.reduce((sum, p) => sum + p.monthlyRequests, 0);

  const summaryStats = [
    {
      label: 'Connected Providers',
      value: `${connectedCount} / ${providers.length}`,
      detail: 'Active configured endpoints',
    },
    {
      label: 'Available Models',
      value: String(models.filter((m) => m.availability === 'Available').length),
      detail: `${models.length} total catalog entries`,
    },
    {
      label: 'Total Conversations',
      value: formatNumber(conversations.length + 1819),
      detail: 'Demo workspace total',
    },
    {
      label: 'API Requests',
      value: formatNumber(totalRequests),
      detail: 'Simulated monthly volume',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Welcome back!
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            Your AI workspace is ready. Demonstration metrics are shown across connected providers.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddProvider}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Connect Provider
        </button>
      </div>

      {/* Summary KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryStats.map((stat) => (
          <div key={stat.label} className="biz-surface rounded-2xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-[#A1A1AA]">{stat.label}</div>
            <div className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white tabular-nums">
              {stat.value}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-[#8E89A0]">{stat.detail}</div>
          </div>
        ))}
      </div>

      {/* Main Split: Model Activity Chart + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="biz-surface rounded-2xl p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                Model Activity
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
                Simulated daily AI requests over the past 7 days
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline dark:text-violet-300"
            >
              Full Analytics
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={ACTIVITY_SERIES} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="overviewViolet" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.42} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(167,139,250,0.12)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#8E89A0', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#8E89A0', fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#130D24',
                    borderColor: 'rgba(167,139,250,0.28)',
                    borderRadius: '12px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="requests"
                  name="API Requests"
                  stroke="#8B5CF6"
                  strokeWidth={2.2}
                  fill="url(#overviewViolet)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="biz-surface flex flex-col justify-between rounded-2xl p-6 lg:col-span-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
              Quick Actions
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
              Jump straight into common workspace tasks
            </p>

            <div className="mt-5 space-y-2.5">
              {[
                {
                  label: 'Start New Chat',
                  desc: 'Open a fresh AI Playground thread',
                  icon: MessageSquarePlus,
                  action: onStartNewChat,
                },
                {
                  label: 'Connect Provider',
                  desc: 'Configure a custom API endpoint',
                  icon: Plus,
                  action: onOpenAddProvider,
                },
                {
                  label: 'Explore Models',
                  desc: 'Compare models & defaults',
                  icon: Cpu,
                  action: () => onNavigate('models'),
                },
                {
                  label: 'View Analytics',
                  desc: 'Review usage & sentiment trends',
                  icon: BarChart3,
                  action: () => onNavigate('analytics'),
                },
              ].map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.label}
                    type="button"
                    onClick={qa.action}
                    className="flex w-full items-center gap-3.5 rounded-xl border border-violet-400/14 bg-[var(--bg-elevated)]/65 p-3.5 text-left transition-colors hover:border-violet-400/35 hover:bg-violet-500/10"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-300">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-950 dark:text-white">
                        {qa.label}
                      </span>
                      <span className="block truncate text-xs text-slate-500 dark:text-[#9E98B3]">
                        {qa.desc}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Split: Connected Providers + Recent Conversations */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="biz-surface rounded-2xl p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                Connected Providers
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
                Manage endpoints, models, and connection states
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('providers')}
              className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-300"
            >
              Manage all
            </button>
          </div>

          <div className="mt-5 divide-y divide-violet-400/12">
            {providers.slice(0, 4).map((provider) => {
              const statusClass =
                provider.status === 'connected'
                  ? 'text-emerald-600 dark:text-emerald-300'
                  : provider.status === 'failed'
                    ? 'text-rose-600 dark:text-rose-300'
                    : 'text-slate-500 dark:text-[#A1A1AA]';
              return (
                <div
                  key={provider.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <ProviderBadge type={provider.type} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                        {provider.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-[#9E98B3]">
                        <span className={statusClass}>{getStatusLabel(provider.status)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{provider.configuredModels.length} models</span>
                        <span aria-hidden="true">·</span>
                        <span>Last used {provider.lastUsed}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('providers')}
                    className="rounded-lg border border-violet-400/20 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-violet-500/10 dark:text-violet-100 whitespace-nowrap shrink-0"
                  >
                    Manage
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="biz-surface rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                Recent Conversations
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
                Pick up where you left off
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('conversations')}
              className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-300"
            >
              View all
            </button>
          </div>

          <div className="mt-5 divide-y divide-violet-400/12">
            {conversations.slice(0, 4).map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onOpenConversation(conv.id)}
                className="block w-full py-3.5 text-left transition-colors first:pt-0 last:pb-0 hover:opacity-85"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                    {conv.title}
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-500 dark:text-[#8E89A0] tabular-nums">
                    {conv.updatedAt}
                  </span>
                </div>
                <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-[#A9A3BC]">
                  {conv.preview}
                </p>
                <div className="mt-1 text-[11px] text-violet-600 dark:text-violet-300/85">
                  {conv.providerName} · {conv.modelName}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
