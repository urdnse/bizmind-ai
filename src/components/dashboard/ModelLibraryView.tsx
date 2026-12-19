import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  LayoutGrid,
  List,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type { AIModel, AIProvider, ModelCategory } from '../../types/bizmind';
import { filterModels } from '../../utils/bizmind';
import { ProviderBadge } from '../common/ProviderBadge';

interface ModelLibraryViewProps {
  models: AIModel[];
  providers: AIProvider[];
  defaultModelId: string;
  isLoading: boolean;
  isSyncing: boolean;
  backendError: string | null;
  onRetryLoad: () => void;
  onSyncModels: (providerId?: string) => void;
  onAddModel: () => void;
  onEditModel: (model: AIModel) => void;
  onDeleteModel: (model: AIModel) => void;
  onSetDefaultModel: (model: AIModel) => void;
  onOpenInPlayground: (model: AIModel) => void;
}

const CATEGORIES: Array<ModelCategory | 'All'> = [
  'All',
  'General Purpose',
  'Reasoning',
  'Coding',
  'Fast Response',
  'Custom Models',
];

const CAPABILITY_LABELS: Record<string, string> = {
  text_generation: 'Text',
  streaming: 'Streaming',
  vision: 'Vision',
  function_calling: 'Tools',
  embeddings: 'Embeddings',
  image_generation: 'Images',
};

function formatAccessStatus(status?: AIModel['accessStatus']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'verified':
      return { label: 'Verified access', className: 'text-emerald-600 dark:text-emerald-300' };
    case 'denied':
      return { label: 'Access denied', className: 'text-rose-600 dark:text-rose-300' };
    case 'not_found':
      return { label: 'Not found', className: 'text-rose-600 dark:text-rose-300' };
    default:
      return { label: 'Unverified access', className: 'text-amber-600 dark:text-amber-300' };
  }
}

function formatPricing(model: AIModel): string {
  const hasIn = model.inputPricePer1M !== null && model.inputPricePer1M !== undefined;
  const hasOut = model.outputPricePer1M !== null && model.outputPricePer1M !== undefined;
  if (!hasIn && !hasOut) return 'Unverified';
  const parts: string[] = [];
  if (hasIn) parts.push(`$${model.inputPricePer1M} in`);
  if (hasOut) parts.push(`$${model.outputPricePer1M} out`);
  return `${parts.join(' / ')} per 1M`;
}

export const ModelLibraryView: React.FC<ModelLibraryViewProps> = ({
  models,
  providers,
  defaultModelId,
  isLoading,
  isSyncing,
  backendError,
  onRetryLoad,
  onSyncModels,
  onAddModel,
  onEditModel,
  onDeleteModel,
  onSetDefaultModel,
  onOpenInPlayground,
}) => {
  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<ModelCategory | 'All'>('All');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const filtered = filterModels(models, query, providerFilter, categoryFilter);

  const findProviderType = (providerId: string) =>
    providers.find((p) => p.id === providerId)?.type || 'custom-openai';

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Model Library
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            Discover, register, and manage models across configured providers. Catalog presence does not imply verified API key access.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start lg:flex-nowrap lg:self-end">
          <button
            type="button"
            disabled={isSyncing || providers.length === 0}
            onClick={() => onSyncModels(providerFilter !== 'all' ? providerFilter : undefined)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-violet-400/25 bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-violet-500/10 disabled:opacity-50 dark:text-violet-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {isSyncing ? 'Syncing...' : 'Sync Models'}
          </button>

          <button
            type="button"
            onClick={onAddModel}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-500"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Model
          </button>

          <div className="flex shrink-0 items-center gap-1 rounded-xl border border-violet-400/18 bg-[var(--bg-secondary)] p-1">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === 'grid'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#A9A3BC] dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === 'table'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#A9A3BC] dark:hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              Table
            </button>
          </div>
        </div>
      </div>

      {backendError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backendError}</span>
          </div>
          <button
            type="button"
            onClick={onRetryLoad}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 px-3 py-1.5 text-xs font-medium hover:bg-rose-500/15"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models by name, identifier, or provider..."
              aria-label="Search models"
              className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] py-2.5 pl-9 pr-3.5 text-sm text-slate-950 outline-none placeholder:text-slate-400 focus:border-violet-500 dark:text-white"
            />
          </div>

          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            aria-label="Filter models by provider"
            className="rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white sm:w-56"
          >
            <option value="all">All Providers</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'border-violet-500 bg-violet-600 text-white'
                  : 'border-violet-400/18 bg-[var(--bg-card)] text-slate-600 hover:border-violet-400/35 hover:text-slate-950 dark:text-[#B4B0C2] dark:hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {isLoading && models.length === 0 ? (
        <div className="biz-surface rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-[#9E98B3]">
          Loading configured models...
        </div>
      ) : filtered.length === 0 ? (
        <div className="biz-surface rounded-2xl p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            {backendError ? 'Model library unavailable' : models.length === 0 ? 'No models registered yet' : 'No models match your filters'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            {backendError
              ? 'Start the Python Flask backend on http://127.0.0.1:5000 and retry to load models.'
              : models.length === 0
                ? 'Sync models from a configured provider or register a model manually.'
                : 'Clear your search or choose another provider category.'}
          </p>
          {models.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setProviderFilter('all');
                setCategoryFilter('All');
              }}
              className="mt-4 rounded-lg border border-violet-400/25 px-4 py-2 text-xs font-medium text-violet-600 hover:bg-violet-500/10 dark:text-violet-300"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((model) => {
            const isDefault = Boolean(model.isDefault || model.modelId === defaultModelId);
            const access = formatAccessStatus(model.accessStatus);
            const caps = model.capabilities || [];

            return (
              <article key={model.id} className="biz-surface flex flex-col justify-between rounded-2xl p-6">
                <div className="flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <ProviderBadge type={findProviderType(model.providerId)} />
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-base font-semibold text-slate-950 dark:text-white">
                          {model.name}
                        </h2>
                        <div className="truncate text-xs text-slate-500 dark:text-[#9E98B3]">
                          {model.providerName} · {model.source === 'discovered' ? 'Catalog' : 'Manual'}
                        </div>
                      </div>
                    </div>
                    <span className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${access.className}`}>
                      {access.label}
                    </span>
                  </div>

                  {model.description && (
                    <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-[#CFCBE0]">
                      {model.description}
                    </p>
                  )}

                  {caps.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-violet-700 dark:text-violet-200">
                      {caps.map((cap) => (
                        <span key={cap} className="rounded-md bg-violet-500/12 px-2 py-0.5">
                          {CAPABILITY_LABELS[cap] || cap}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-[#8E89A0]">Model ID</span>
                    <span className="truncate font-mono text-slate-800 dark:text-violet-200">{model.modelId}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-[#8E89A0]">Context Window</span>
                    <span className="font-mono text-slate-800 dark:text-[#CFCBE0] tabular-nums">
                      {model.contextWindow || 'Unverified'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-[#8E89A0]">Pricing</span>
                    <span className="text-slate-800 dark:text-[#CFCBE0] tabular-nums">
                      {formatPricing(model)}
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-violet-400/12 pt-4">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSetDefaultModel(model)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isDefault
                          ? 'bg-violet-600/15 text-violet-700 dark:text-violet-200'
                          : 'border border-violet-400/20 text-slate-700 hover:bg-violet-500/10 dark:text-[#CFCBE0]'
                      }`}
                    >
                      {isDefault ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Default
                        </>
                      ) : (
                        <>
                          <Star className="h-3.5 w-3.5" aria-hidden="true" />
                          Default
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditModel(model)}
                      aria-label={`Edit model ${model.name}`}
                      className="rounded-lg border border-violet-400/20 p-1.5 text-slate-600 hover:bg-violet-500/10 dark:text-[#CFCBE0]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteModel(model)}
                      aria-label={`Delete model ${model.name}`}
                      className="rounded-lg border border-rose-500/20 p-1.5 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenInPlayground(model)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Playground
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="biz-surface overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-violet-400/14 text-xs font-semibold text-slate-500 dark:text-[#9E98B3]">
                <th className="px-5 py-3.5">Model</th>
                <th className="px-4 py-3.5">Provider</th>
                <th className="px-4 py-3.5">Identifier</th>
                <th className="px-4 py-3.5">Context</th>
                <th className="px-4 py-3.5">Access</th>
                <th className="px-4 py-3.5">Source</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-violet-400/10">
              {filtered.map((model) => {
                const isDefault = Boolean(model.isDefault || model.modelId === defaultModelId);
                const access = formatAccessStatus(model.accessStatus);
                return (
                  <tr key={model.id} className="transition-colors hover:bg-violet-500/[0.04]">
                    <td className="px-5 py-3.5 font-semibold text-slate-950 dark:text-white">
                      {model.name}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-[#CFCBE0]">{model.providerName}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-violet-200">{model.modelId}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-[#CFCBE0] tabular-nums">
                      {model.contextWindow || 'Unverified'}
                    </td>
                    <td className={`px-4 py-3.5 text-xs font-medium ${access.className}`}>{access.label}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-[#CFCBE0]">
                      {model.source === 'discovered' ? 'Catalog' : 'Manual'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSetDefaultModel(model)}
                          className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-300"
                        >
                          {isDefault ? 'Default' : 'Set Default'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditModel(model)}
                          aria-label={`Edit model ${model.name}`}
                          className="rounded-lg border border-violet-400/20 p-1.5 text-slate-600 hover:bg-violet-500/10 dark:text-[#CFCBE0]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteModel(model)}
                          aria-label={`Delete model ${model.name}`}
                          className="rounded-lg border border-rose-500/20 p-1.5 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInPlayground(model)}
                          className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                        >
                          Open
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
