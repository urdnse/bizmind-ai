import React, { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import type { AIProvider } from '../../types/bizmind';
import { formatNumber, getStatusLabel, maskApiKey } from '../../utils/bizmind';
import { ProviderBadge } from '../common/ProviderBadge';

interface ProvidersViewProps {
  providers: AIProvider[];
  isLoading?: boolean;
  backendError?: string | null;
  onRetryLoad?: () => void;
  onAddProvider: () => void;
  onEditProvider: (provider: AIProvider) => void;
  onDeleteProvider: (provider: AIProvider) => void;
  onInspectProvider: (provider: AIProvider) => void;
  onRetestProvider: (provider: AIProvider) => void;
  onSetDefaultProvider?: (provider: AIProvider) => void;
}

function formatLastTested(raw: string): string {
  if (!raw || raw === 'Not tested' || raw === 'Just now') return raw || 'Not tested';
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return raw;
  return new Date(parsed).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ProvidersView: React.FC<ProvidersViewProps> = ({
  providers,
  isLoading = false,
  backendError = null,
  onRetryLoad,
  onAddProvider,
  onEditProvider,
  onDeleteProvider,
  onInspectProvider,
  onRetestProvider,
  onSetDefaultProvider,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AIProvider['status']>('all');

  const filtered = providers.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.configuredModels.some((m) => m.toLowerCase().includes(q))
    );
  });

  const connectedCount = providers.filter((p) => p.status === 'connected').length;
  const failedCount = providers.filter((p) => p.status === 'failed').length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Your AI. Your Rules.
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-[#B4B0C2]">
            Connect your preferred AI providers and manage all your models from one unified workspace.
            BYOK keys stay in your browser tab&apos;s sessionStorage and are never persisted server-side.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddProvider}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.35)] transition-transform duration-150 hover:-translate-y-0.5 hover:from-violet-500 hover:to-indigo-500 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Custom Provider
        </button>
      </div>

      {/* Backend connectivity notice when Flask API is unreachable */}
      {backendError && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 sm:flex-row sm:items-center dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-semibold">Backend API unreachable</div>
              <p className="mt-0.5 opacity-90">{backendError}</p>
            </div>
          </div>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 px-3 py-1.5 font-medium transition-colors hover:bg-amber-500/15 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Sync
            </button>
          )}
        </div>
      )}

      {/* Summary Bar */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="biz-surface rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-[#A1A1AA]">Total Configured</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {providers.length} providers
          </div>
        </div>
        <div className="biz-surface rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-[#A1A1AA]">Connected Endpoints</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {connectedCount} active
          </div>
        </div>
        <div className="biz-surface rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-[#A1A1AA]">Needs Attention</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {failedCount} failed · {providers.filter((p) => p.status === 'not_configured').length} pending
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search providers or model IDs..."
            aria-label="Search providers or model IDs"
            className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] py-2 pl-9 pr-3.5 text-sm text-slate-950 outline-none placeholder:text-slate-400 focus:border-violet-500 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--bg-secondary)] p-1 border border-violet-400/14">
          {[
            { id: 'all', label: 'All' },
            { id: 'connected', label: 'Connected' },
            { id: 'failed', label: 'Failed' },
            { id: 'not_configured', label: 'Not Configured' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as 'all' | AIProvider['status'])}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#A9A3BC] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Provider Cards Grid */}
      {isLoading ? (
        <div className="biz-surface flex items-center justify-center gap-2.5 rounded-2xl p-12 text-sm text-slate-600 dark:text-[#B4B0C2]">
          <Loader2 className="h-4 w-4 animate-spin text-violet-500" aria-hidden="true" />
          Loading providers from backend...
        </div>
      ) : filtered.length === 0 ? (
        <div className="biz-surface rounded-2xl p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            {providers.length === 0 ? 'No providers configured yet' : 'No matching providers'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            {providers.length === 0
              ? 'Add your first Google Gemini, OpenAI, Groq, OpenRouter, Together AI, or custom endpoint.'
              : 'Adjust your search filter or add a new custom OpenAI-compatible provider.'}
          </p>
          {providers.length === 0 ? (
            <button
              type="button"
              onClick={onAddProvider}
              className="mt-5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
            >
              Add Provider
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              className="mt-5 rounded-lg border border-violet-400/25 px-4 py-2 text-xs font-medium text-violet-600 hover:bg-violet-500/10 dark:text-violet-300"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((provider) => {
            const statusColor =
              provider.status === 'connected'
                ? 'text-emerald-600 dark:text-emerald-300'
                : provider.status === 'testing'
                  ? 'text-violet-600 dark:text-violet-300'
                  : provider.status === 'failed'
                    ? 'text-rose-600 dark:text-rose-300'
                    : 'text-slate-500 dark:text-[#A1A1AA]';

            return (
              <article
                key={provider.id}
                className="biz-surface flex flex-col justify-between rounded-2xl p-6 transition-colors hover:border-violet-400/35"
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                    <button
                      type="button"
                      onClick={() => onInspectProvider(provider)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-lg"
                    >
                      <ProviderBadge type={provider.type} size="lg" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="truncate font-display text-[15px] font-semibold text-slate-950 dark:text-white hover:text-violet-600 dark:hover:text-violet-300">
                            {provider.name}
                          </h2>
                          {provider.isDefault && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-violet-600 dark:text-violet-300 shrink-0">
                              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                              Default
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-[#9E98B3]">
                          {provider.category}
                        </div>
                      </div>
                    </button>

                    <span className={`inline-flex items-center gap-1 pt-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${statusColor}`}>
                      {provider.status === 'connected' && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {provider.status === 'testing' && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      {provider.status === 'failed' && <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
                      {getStatusLabel(provider.status)}
                    </span>
                  </div>

                  <div className="mt-5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 dark:text-[#8E89A0]">Endpoint</span>
                      <span className="truncate font-mono text-slate-700 dark:text-[#CFCBE0]">
                        {provider.baseUrl.replace(/^https?:\/\//, '')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 dark:text-[#8E89A0]">API Key</span>
                      <span className="font-mono text-slate-700 dark:text-violet-200/90">
                        {maskApiKey(provider.apiKey)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 dark:text-[#8E89A0]">Models</span>
                      <span className="truncate font-mono text-slate-700 dark:text-[#CFCBE0] tabular-nums">
                        {provider.configuredModels.length} · {provider.defaultModelId}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 dark:text-[#8E89A0]">Last Checked</span>
                      <span className="text-slate-700 dark:text-[#CFCBE0] tabular-nums">
                        {formatLastTested(provider.lastTested)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 dark:text-[#8E89A0]">Requests</span>
                      <span className="text-slate-700 dark:text-[#CFCBE0] tabular-nums">
                        {formatNumber(provider.monthlyRequests)} / mo
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-violet-400/12 pt-4">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onInspectProvider(provider)}
                      className="text-xs font-semibold text-violet-600 transition-colors hover:text-violet-500 dark:text-violet-300 dark:hover:text-white whitespace-nowrap"
                    >
                      Details
                    </button>
                    {onSetDefaultProvider && !provider.isDefault && (
                      <button
                        type="button"
                        onClick={() => onSetDefaultProvider(provider)}
                        className="text-xs font-medium text-slate-500 transition-colors hover:text-violet-600 dark:text-[#A9A3BC] dark:hover:text-violet-200 whitespace-nowrap"
                      >
                        Set Default
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRetestProvider(provider)}
                      aria-label={`Test connection for ${provider.name}`}
                      className="rounded-lg border border-violet-400/20 p-1.5 text-slate-600 transition-colors hover:bg-violet-500/10 hover:text-slate-950 dark:text-[#CFCBE0] dark:hover:text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditProvider(provider)}
                      aria-label={`Edit ${provider.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-violet-400/20 px-2 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-violet-500/10 dark:text-[#CFCBE0] dark:hover:text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProvider(provider)}
                      aria-label={`Remove ${provider.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/20 px-2 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
