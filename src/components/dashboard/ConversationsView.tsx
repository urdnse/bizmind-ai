import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AIProvider, Conversation } from '../../types/bizmind';
import type { ConversationListParams, PaginationMeta } from '../../services/api';

interface ConversationsViewProps {
  conversations: Conversation[];
  providers: AIProvider[];
  availableModels: string[];
  pagination: PaginationMeta | null;
  isLoading: boolean;
  backendError: string | null;
  onQueryChange: (params: ConversationListParams) => void;
  onRetryLoad: () => void;
  onOpenConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (conv: Conversation) => void;
  onStartNewChat: () => void;
}

function formatDateTime(value?: string): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ConversationsView: React.FC<ConversationsViewProps> = ({
  conversations,
  providers,
  availableModels,
  pagination,
  isLoading,
  backendError,
  onQueryChange,
  onRetryLoad,
  onOpenConversation,
  onRenameConversation,
  onDeleteConversation,
  onStartNewChat,
}) => {
  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onQueryChange({
        q: query,
        providerId: providerFilter,
        modelId: modelFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sort,
        page,
        pageSize: 20,
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, providerFilter, modelFilter, dateFrom, dateTo, sort, page, onQueryChange]);

  const handleResetFilters = () => {
    setQuery('');
    setProviderFilter('all');
    setModelFilter('all');
    setDateFrom('');
    setDateTo('');
    setSort('newest');
    setPage(1);
  };

  const handleSaveRename = async (id: string) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    await onRenameConversation(id, trimmed);
  };

  const hasFilters =
    Boolean(query.trim()) ||
    providerFilter !== 'all' ||
    modelFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sort !== 'newest';

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Conversations
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            Browse, search titles and message content, filter, and reopen saved database sessions.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewChat}
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Conversation
        </button>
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
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search conversation titles or message content..."
              aria-label="Search conversations"
              className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] py-2.5 pl-9 pr-3.5 text-sm text-slate-950 outline-none placeholder:text-slate-400 focus:border-violet-500 dark:text-white"
            />
          </div>

          <select
            value={providerFilter}
            onChange={(e) => {
              setProviderFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter conversations by provider"
            className="rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white sm:w-52"
          >
            <option value="all">All Providers</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={modelFilter}
            onChange={(e) => {
              setModelFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter conversations by model"
            className="rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white sm:w-52"
          >
            <option value="all">All Models</option>
            {availableModels.map((modelId) => (
              <option key={modelId} value={modelId}>
                {modelId}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-[#9E98B3]">
            <span>From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Filter from date"
              className="rounded-lg border border-violet-400/20 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-[#9E98B3]">
            <span>To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="Filter to date"
              className="rounded-lg border border-violet-400/20 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </label>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value === 'oldest' ? 'oldest' : 'newest');
              setPage(1);
            }}
            aria-label="Sort conversations"
            className="rounded-lg border border-violet-400/20 bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-slate-950 outline-none focus:border-violet-500 dark:text-white"
          >
            <option value="newest">Newest activity</option>
            <option value="oldest">Oldest activity</option>
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-300"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Table / List */}
      {isLoading && conversations.length === 0 ? (
        <div className="biz-surface rounded-2xl p-12 text-center text-sm text-slate-500 dark:text-[#9E98B3]">
          Loading saved conversations...
        </div>
      ) : conversations.length === 0 ? (
        <div className="biz-surface rounded-2xl p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            {backendError ? 'Conversations unavailable' : 'No conversations found'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            {backendError
              ? 'Start the Python Flask backend on http://127.0.0.1:5000 and retry to load saved threads.'
              : 'Try clearing filters or start a new conversation in the AI Playground.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="biz-surface overflow-x-auto rounded-2xl">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-violet-400/14 text-xs font-semibold text-slate-500 dark:text-[#9E98B3]">
                  <th className="px-5 py-3.5">Conversation</th>
                  <th className="px-4 py-3.5">Provider</th>
                  <th className="px-4 py-3.5">Model</th>
                  <th className="px-4 py-3.5">Created</th>
                  <th className="px-4 py-3.5">Last Activity</th>
                  <th className="px-4 py-3.5 text-right">Messages</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-400/10">
                {conversations.map((conv) => {
                  const isEditing = editingId === conv.id;
                  return (
                    <tr key={conv.id} className="transition-colors hover:bg-violet-500/[0.04]">
                      <td className="px-5 py-4">
                        {isEditing ? (
                          <form
                            className="flex max-w-sm items-center gap-1.5"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSaveRename(conv.id);
                            }}
                          >
                            <input
                              type="text"
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              autoFocus
                              aria-label="Conversation title"
                              className="min-w-0 flex-1 rounded-md border border-violet-400/40 bg-[var(--bg-card)] px-2.5 py-1 text-xs text-slate-950 outline-none dark:text-white"
                            />
                            <button
                              type="submit"
                              aria-label="Save title"
                              className="rounded-md p-1 text-emerald-500 hover:bg-emerald-500/15"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel rename"
                              className="rounded-md p-1 text-slate-400 hover:bg-violet-500/15"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenConversation(conv.id)}
                            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-md"
                          >
                            <div className="font-semibold text-slate-950 hover:text-violet-600 dark:text-white dark:hover:text-violet-300">
                              {conv.title}
                            </div>
                            <div className="mt-0.5 line-clamp-1 max-w-md text-xs text-slate-500 dark:text-[#9E98B3]">
                              {conv.preview || 'No preview available'}
                            </div>
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-700 dark:text-[#CFCBE0] whitespace-nowrap">
                        {conv.providerName || '—'}
                      </td>
                      <td className="px-4 py-4 font-mono text-xs text-slate-600 dark:text-violet-200 whitespace-nowrap">
                        {conv.modelName || conv.modelId || '—'}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-500 dark:text-[#9E98B3] tabular-nums whitespace-nowrap">
                        {formatDateTime(conv.createdAt)}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-500 dark:text-[#9E98B3] tabular-nums whitespace-nowrap">
                        {formatDateTime(conv.updatedAt)}
                      </td>
                      <td className="px-4 py-4 text-right font-mono text-xs text-slate-600 dark:text-[#CFCBE0] tabular-nums">
                        {conv.messageCount}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenConversation(conv.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-400/20 px-2.5 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-500/10 dark:text-violet-200"
                          >
                            Open
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(conv.id);
                              setEditingTitle(conv.title);
                            }}
                            aria-label={`Rename conversation ${conv.title}`}
                            className="rounded-lg border border-violet-400/20 p-1.5 text-slate-600 hover:bg-violet-500/10 dark:text-[#CFCBE0]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteConversation(conv)}
                            aria-label={`Delete conversation ${conv.title}`}
                            className="rounded-lg border border-rose-500/20 p-1.5 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#9E98B3]">
              <span>
                Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1 || isLoading}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-400/20 px-2.5 py-1.5 font-medium hover:bg-violet-500/10 disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages || isLoading}
                  onClick={() => setPage((prev) => prev + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-400/20 px-2.5 py-1.5 font-medium hover:bg-violet-500/10 disabled:opacity-45"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
