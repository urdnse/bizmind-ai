import React from 'react';
import { Edit3, RefreshCw, Star, Trash2, X } from 'lucide-react';
import type { AIProvider } from '../../types/bizmind';
import { formatNumber, getStatusLabel, maskApiKey } from '../../utils/bizmind';
import { ProviderBadge } from '../common/ProviderBadge';

interface ProviderDetailsDrawerProps {
  provider: AIProvider | null;
  onClose: () => void;
  onEdit: (provider: AIProvider) => void;
  onDelete: (provider: AIProvider) => void;
  onRetest: (provider: AIProvider) => void;
  onSetDefault?: (provider: AIProvider) => void;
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

export const ProviderDetailsDrawer: React.FC<ProviderDetailsDrawerProps> = ({
  provider,
  onClose,
  onEdit,
  onDelete,
  onRetest,
  onSetDefault,
}) => {
  if (!provider) return null;

  const statusTone =
    provider.status === 'connected'
      ? 'text-emerald-600 dark:text-emerald-300'
      : provider.status === 'failed'
        ? 'text-rose-600 dark:text-rose-300'
        : provider.status === 'testing'
          ? 'text-violet-600 dark:text-violet-300'
          : 'text-slate-500 dark:text-[#A1A1AA]';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="drawer-provider-title">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="biz-surface relative z-10 flex h-full w-full max-w-lg flex-col border-l border-violet-400/20 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-violet-400/14 p-6">
          <div className="flex items-center gap-3.5">
            <ProviderBadge type={provider.type} size="lg" />
            <div>
              <h2 id="drawer-provider-title" className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {provider.name}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-[#A1A1AA]">
                <span>{provider.category}</span>
                <span aria-hidden="true">·</span>
                <span className={statusTone}>{getStatusLabel(provider.status)}</span>
                {provider.isDefault && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-violet-600 dark:text-violet-300">
                      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                      Default
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close provider details"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-violet-500/10 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {provider.notes && (
            <p className="text-sm leading-relaxed text-slate-600 dark:text-[#CFCBE0]">{provider.notes}</p>
          )}

          <dl className="divide-y divide-violet-400/12 text-sm">
            <div className="py-3.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-[#8E89A0]">Configured Endpoint</dt>
              <dd className="mt-1 break-all font-mono text-xs text-slate-950 dark:text-violet-100">
                {provider.baseUrl}
              </dd>
            </div>
            <div className="py-3.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-[#8E89A0]">API Format</dt>
              <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-white">
                {provider.id === 'builtin-free-ai' ? 'Managed by BizMind' : provider.apiFormat}
              </dd>
            </div>
            <div className="py-3.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-[#8E89A0]">Masked API Key</dt>
              <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-violet-200">
                {maskApiKey(provider.apiKey)}
              </dd>
            </div>
            {provider.organizationId && (
              <div className="py-3.5">
                <dt className="text-xs font-medium text-slate-500 dark:text-[#8E89A0]">Organization ID</dt>
                <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-white">
                  {provider.organizationId}
                </dd>
              </div>
            )}
            {provider.customHeaders && (
              <div className="py-3.5">
                <dt className="text-xs font-medium text-slate-500 dark:text-[#8E89A0]">Custom Headers</dt>
                <dd className="mt-1.5 overflow-x-auto rounded-lg bg-[#0B0717] p-3 font-mono text-[11px] text-violet-200">
                  {provider.customHeaders}
                </dd>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 py-3.5">
              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-[#8E89A0]">Last Tested</dt>
                <dd className="mt-1 text-xs text-slate-900 dark:text-white tabular-nums">
                  {formatLastTested(provider.lastTested)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-[#8E89A0]">Monthly Requests</dt>
                <dd className="mt-1 text-xs text-slate-900 dark:text-white tabular-nums">
                  {formatNumber(provider.monthlyRequests)}
                </dd>
              </div>
            </div>
          </dl>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">Connected Models</h3>
            <ul className="mt-2.5 divide-y divide-violet-400/10 rounded-xl border border-violet-400/14 bg-[var(--bg-secondary)]">
              {provider.configuredModels.map((mod) => (
                <li key={mod} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <span className="font-mono text-slate-900 dark:text-violet-100">{mod}</span>
                  {mod === provider.defaultModelId && (
                    <span className="text-[11px] font-medium text-violet-600 dark:text-violet-300">Default</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-violet-400/14 p-6">
          <button
            type="button"
            onClick={() => onDelete(provider)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3.5 py-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete Provider
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {onSetDefault && !provider.isDefault && (
              <button
                type="button"
                onClick={() => onSetDefault(provider)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/25 px-3 py-2 text-xs font-medium text-violet-700 transition-colors hover:bg-violet-500/10 dark:text-violet-200"
              >
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                Set Default
              </button>
            )}
            <button
              type="button"
              onClick={() => onRetest(provider)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/25 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-violet-500/10 dark:text-violet-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Test
            </button>
            <button
              type="button"
              onClick={() => onEdit(provider)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-500"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Configuration
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
