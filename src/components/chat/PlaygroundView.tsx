import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { AIModel, AIProvider, ChatMessage, Conversation } from '../../types/bizmind';
import { SUGGESTED_PROMPTS } from '../../data/mockData';
import type { ChatStreamMeta } from '../../services/api';
import { MAX_UPLOAD_BYTES, formatByteSize } from '../../services/knowledgeEngine';
import {
  PromptBar,
  type PromptBarCommand,
  type PromptBarModel,
  type PromptBarSource,
} from './PromptBar';
import { ModelIcon } from './ModelIcon';
import { dictate } from './dictate';
import LatticeLoader from './LatticeLoader';
import { MarkdownContent } from './MarkdownContent';

export interface FailedChatNotice {
  message: string;
  retryLabel: string;
}

interface PlaygroundViewProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (conv: Conversation) => void;
  models: AIModel[];
  providers: AIProvider[];
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
  onSendMessage: (content: string, attachments: string[], effort?: string) => void;
  onCancelGeneration: () => void;
  onRegenerateLast: () => void;
  isGenerating: boolean;
  streamingDraft: string;
  streamingMeta: ChatStreamMeta | null;
  retryStatus?: string | null;
  pendingUserPrompt: string | null;
  conversationsLoading?: boolean;
  backendError?: string | null;
  onRetryLoad?: () => void;
  failedChat?: FailedChatNotice | null;
  onRetryFailed?: () => void;
  onDismissFailed?: () => void;
  onOpenKnowledgeBase?: () => void;
  showCodeLineNumbers: boolean;
}

function formatConversationTimestamp(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatMessageUsage(msg: ChatMessage): string {
  const parts: string[] = [];
  const usage = msg.usage;
  if (usage) {
    if (usage.inputTokens !== null && usage.inputTokens !== undefined) {
      parts.push(`${usage.inputTokens.toLocaleString()} in`);
    }
    if (usage.outputTokens !== null && usage.outputTokens !== undefined) {
      parts.push(`${usage.outputTokens.toLocaleString()} out`);
    }
    if (usage.totalTokens !== null && usage.totalTokens !== undefined) {
      parts.push(`${usage.totalTokens.toLocaleString()} tok`);
    }
  } else {
    parts.push('Usage unavailable');
  }
  if (msg.latencyMs !== null && msg.latencyMs !== undefined) {
    parts.push(`${(msg.latencyMs / 1000).toFixed(msg.latencyMs >= 1000 ? 1 : 2)} s`);
  }
  return parts.join(' · ');
}

export const PlaygroundView: React.FC<PlaygroundViewProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  models,
  providers,
  selectedModelId,
  onSelectModel,
  onSendMessage,
  onCancelGeneration,
  onRegenerateLast,
  isGenerating,
  streamingDraft,
  streamingMeta,
  retryStatus = null,
  pendingUserPrompt,
  conversationsLoading = false,
  backendError = null,
  onRetryLoad,
  failedChat = null,
  onRetryFailed,
  onDismissFailed,
  onOpenKnowledgeBase,
  showCodeLineNumbers,
}) => {
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyHidden, setHistoryHidden] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const activeConversation = conversations.find((c) => c.id === activeConversationId) || null;
  const activeModel = models.find((m) => m.id === selectedModelId) || models[0] || null;
  const activeProvider = activeModel
    ? providers.find((p) => p.id === activeModel.providerId) || null
    : null;
  const canSend = Boolean(activeModel && activeProvider && activeProvider.hasApiKey !== false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages?.length, isGenerating, streamingDraft, pendingUserPrompt]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draft.trim() || isGenerating || !canSend) return;
    onSendMessage(draft.trim(), attachments);
    setDraft('');
    setAttachments([]);
  };

  const handleCopyMessage = (msg: ChatMessage) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(msg.content).catch(() => {});
    }
    setCopiedId(msg.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleAddFiles = (fileList: FileList | null) => {
    setAttachmentError(null);
    if (!fileList || fileList.length === 0) return;
    const accepted: string[] = [];
    let rejectedMsg: string | null = null;
    for (const file of Array.from(fileList)) {
      if (file.size > MAX_UPLOAD_BYTES) {
        rejectedMsg = `"${file.name}" exceeds the ${formatByteSize(MAX_UPLOAD_BYTES)} local limit.`;
        continue;
      }
      accepted.push(file.name);
    }
    if (rejectedMsg) setAttachmentError(rejectedMsg);
    if (accepted.length > 0) {
      setAttachments((prev) => Array.from(new Set([...prev, ...accepted])).slice(0, 4));
    }
  };

  const handleCommitRename = async (convId: string) => {
    const trimmed = editingTitle.trim();
    setEditingConvId(null);
    if (!trimmed) return;
    await onRenameConversation(convId, trimmed);
  };

  const renderHistoryList = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-violet-400/14 p-3.5">
        <span className="font-display text-sm font-semibold text-slate-950 dark:text-white">
          History
        </span>
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            setHistoryOpen(false);
          }}
          className="ml-auto inline-flex items-center gap-1 rounded-lg bg-violet-600/15 px-2.5 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-600/25 dark:text-violet-200"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New
        </button>
        <button
          type="button"
          aria-label="Hide chat history"
          title="Hide chat history"
          aria-controls="chat-history"
          aria-expanded="true"
          onClick={() => setHistoryHidden(true)}
          className="hidden rounded-lg p-1.5 text-slate-600 hover:bg-violet-500/10 md:block dark:text-violet-200"
        >
          <PanelLeftClose size={17} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {conversationsLoading && conversations.length === 0 ? (
          <p className="p-3 text-xs text-slate-500 dark:text-[#8E89A0]">
            Loading conversations...
          </p>
        ) : conversations.length === 0 ? (
          <p className="p-3 text-xs text-slate-500 dark:text-[#8E89A0]">
            {backendError
              ? 'Conversation history is unavailable while the backend is offline.'
              : 'No saved conversations yet. Send a message to start your first thread.'}
          </p>
        ) : (
          conversations.map((conv) => {
            const active = conv.id === activeConversationId;
            const isEditing = editingConvId === conv.id;
            return (
              <div
                key={conv.id}
                className={`group flex items-start gap-1 rounded-xl p-2.5 transition-colors ${
                  active
                    ? 'bg-violet-600/15 text-slate-950 dark:bg-violet-600/20 dark:text-white'
                    : 'text-slate-700 hover:bg-violet-500/8 dark:text-[#CFCBE0]'
                }`}
              >
                {isEditing ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleCommitRename(conv.id);
                    }}
                  >
                    <input
                      type="text"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingConvId(null);
                      }}
                      autoFocus
                      aria-label="Conversation title"
                      className="min-w-0 flex-1 rounded-md border border-violet-400/40 bg-[var(--bg-card)] px-2 py-1 text-xs text-slate-950 outline-none dark:text-white"
                    />
                    <button
                      type="submit"
                      aria-label="Save conversation title"
                      className="rounded-md p-1 text-emerald-500 hover:bg-emerald-500/15"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingConvId(null)}
                      aria-label="Cancel rename"
                      className="rounded-md p-1 text-slate-400 hover:bg-violet-500/15"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv.id);
                        setHistoryOpen(false);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-semibold">{conv.title}</div>
                      <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-[#8E89A0]">
                        {conv.modelName || 'No model'} · {formatConversationTimestamp(conv.updatedAt)}
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 opacity-75 sm:opacity-0 sm:group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingConvId(conv.id);
                          setEditingTitle(conv.title);
                        }}
                        aria-label={`Rename conversation ${conv.title}`}
                        className="rounded-md p-1 text-slate-400 transition-colors hover:bg-violet-500/15 hover:text-violet-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteConversation(conv)}
                        aria-label={`Delete conversation ${conv.title}`}
                        className="rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const visibleMessages = activeConversation?.messages || [];
  const hasThreadContent =
    visibleMessages.length > 0 || Boolean(pendingUserPrompt) || isGenerating;

  return (
    <div className="flex h-full overflow-hidden">
      {/* Desktop Conversation History Sidebar */}
      <aside id="chat-history" className={`hidden w-60 lg:w-72 shrink-0 border-r border-violet-400/14 bg-[var(--bg-secondary)]/55 ${historyHidden ? '' : 'md:block'}`}>
        {renderHistoryList()}
      </aside>

      {/* Mobile History Overlay */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setHistoryOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-72 border-r border-violet-400/20 bg-[var(--bg-secondary)] shadow-2xl">
            <div className="flex justify-end p-2">
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Close conversation history"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-500/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-[calc(100%-3rem)]">{renderHistoryList()}</div>
          </div>
        </div>
      )}

      {/* Central Conversation Area */}
      <div className="flex min-w-0 flex-1 flex-col bg-[var(--bg-primary)]">
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b border-violet-400/14 bg-[var(--bg-primary)] px-4 py-3 sm:px-6 ${historyHidden ? '' : 'md:hidden lg:flex'}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label="Open conversation history"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-violet-400/20 text-slate-600 dark:text-violet-200 md:hidden"
            >
              <History className="h-4 w-4" />
            </button>

            {historyHidden && (
              <button
                type="button"
                aria-label="Show chat history"
                title="Show chat history"
                aria-controls="chat-history"
                aria-expanded="false"
                onClick={() => setHistoryHidden(false)}
                className="hidden items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-violet-500/10 md:flex dark:text-violet-200"
              >
                <PanelLeftOpen size={17} />
                History
              </button>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-3 text-xs text-slate-500 dark:text-[#9E98B3]">
            {activeProvider && (
              <span className="hidden sm:inline">
                {activeProvider.id === 'builtin-free-ai' ? 'Built in' : `${activeProvider.name} · ${activeProvider.apiFormat}`}
              </span>
            )}
            <button
              type="button"
              onClick={onNewConversation}
              disabled={isGenerating}
              className="inline-flex items-center gap-1 rounded-lg border border-violet-400/20 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-violet-500/10 disabled:opacity-50 dark:text-violet-100 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Chat
            </button>
          </div>
        </div>

        {/* Backend Unreachable Notice */}
        {backendError && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-200 sm:px-6">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{backendError}</span>
            </div>
            {onRetryLoad && (
              <button
                type="button"
                onClick={onRetryLoad}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 px-2.5 py-1 text-xs font-medium hover:bg-rose-500/15"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </button>
            )}
          </div>
        )}

        {/* Message Stream or Welcome Empty State */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          {!hasThreadContent ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/25 via-violet-600/20 to-indigo-600/20 border border-violet-400/30 shadow-[0_0_40px_rgba(124,58,237,0.3)]">
                <svg
                  viewBox="0 0 24 24"
                  className="h-7 w-7 text-violet-500 dark:text-violet-300"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M12 3.5 20 8v8l-8 4.5L4 16V8l8-4.5Z" strokeLinejoin="round" />
                  <path d="M12 8.2v7.6M8.3 10.2l7.4 3.6" strokeLinecap="round" />
                </svg>
              </div>
              <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
                How can I help your business today?
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-[#B4B0C2]">
                {canSend
                  ? `Chatting with ${activeModel?.name}`
                  : backendError
                    ? 'Unable to reach BizMind.'
                    : 'Model offline. You can connect your own provider.'}
              </p>

              <div className="mt-8 grid w-full gap-2.5 sm:grid-cols-2">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={!canSend || isGenerating}
                    onClick={() => onSendMessage(prompt, [])}
                    className="biz-surface rounded-xl px-4 py-3.5 text-left text-sm font-medium text-slate-800 transition-colors hover:border-violet-400/45 hover:bg-violet-500/8 disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#E5E2F0]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6">
              {visibleMessages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && idx === visibleMessages.length - 1;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-[#8E89A0]">
                      <span className="font-medium text-slate-700 dark:text-[#CFCBE0]">
                        {isUser ? 'You' : msg.modelName || msg.modelId || activeModel?.name}
                      </span>
                      {!isUser && msg.providerName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{msg.providerName}</span>
                        </>
                      )}
                      {msg.timestamp && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{msg.timestamp}</span>
                        </>
                      )}
                    </div>

                    <div
                      className={`max-w-[92%] rounded-2xl px-5 py-4 sm:max-w-[85%] ${
                        isUser
                          ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white text-sm leading-relaxed shadow-[0_8px_28px_rgba(124,58,237,0.22)]'
                          : 'biz-surface w-full text-slate-900 dark:text-[#E5E2F0]'
                      }`}
                    >
                      {isUser ? (
                        <div>
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] text-violet-100">
                              {msg.attachments.map((file) => (
                                <span
                                  key={file}
                                  className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5"
                                >
                                  <Paperclip className="h-3 w-3" aria-hidden="true" />
                                  {file}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <MarkdownContent
                          content={msg.content}
                          showLineNumbers={showCodeLineNumbers}
                        />
                      )}
                    </div>

                    {!isUser && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-violet-500/10 hover:text-slate-900 dark:text-[#9E98B3] dark:hover:text-white"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>
                        {isLastAssistant && (
                          <button
                            type="button"
                            onClick={onRegenerateLast}
                            disabled={isGenerating || !canSend}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-violet-500/10 hover:text-slate-900 disabled:opacity-50 dark:text-[#9E98B3] dark:hover:text-white"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Regenerate
                          </button>
                        )}
                        <span className="ml-1 text-[11px] tabular-nums text-slate-500 dark:text-[#8E89A0]">
                          {formatMessageUsage(msg)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

              {pendingUserPrompt && (
                <div className="flex flex-col items-end">
                  <div className="mb-1.5 text-[11px] text-slate-500 dark:text-[#8E89A0]">
                    You · Sending...
                  </div>
                  <div className="max-w-[92%] rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 px-5 py-4 text-sm leading-relaxed text-white opacity-90 shadow-[0_8px_28px_rgba(124,58,237,0.22)] sm:max-w-[85%]">
                    <p className="whitespace-pre-wrap">{pendingUserPrompt}</p>
                  </div>
                </div>
              )}

              {isGenerating && !streamingDraft && (
                <div className="flex items-center py-3 text-slate-900 dark:text-neutral-100">
                  <LatticeLoader label="Thinking" pattern="orbit" grid={3} shape="round" showTimer />
                </div>
              )}
              {isGenerating && streamingDraft && (
                <div className="flex flex-col items-start">
                  <div className="mb-1.5 text-[11px] text-slate-500 dark:text-[#8E89A0]">
                    {streamingMeta?.modelName || activeModel?.name || 'AI Provider'}
                    {streamingMeta?.providerName ? ` · ${streamingMeta.providerName}` : ''} · Streaming response...
                  </div>
                  <div className="biz-surface w-full max-w-[92%] rounded-2xl px-5 py-4 text-slate-900 dark:text-[#E5E2F0] sm:max-w-[85%]">
                    <MarkdownContent content={streamingDraft} showLineNumbers={showCodeLineNumbers} />
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Bottom Multiline Message Composer */}
        <div className="border-t border-violet-400/14 bg-[var(--bg-primary)] px-2 py-3.5 sm:px-8">
          <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
            {failedChat && (
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                <div className="flex min-w-0 items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="break-words">{failedChat.message}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onRetryFailed && (
                    <button
                      type="button"
                      onClick={onRetryFailed}
                      disabled={isGenerating || !canSend}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 font-medium hover:bg-rose-500/30 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {failedChat.retryLabel}
                    </button>
                  )}
                  {onDismissFailed && (
                    <button
                      type="button"
                      onClick={onDismissFailed}
                      aria-label="Dismiss error"
                      className="rounded-lg p-1 hover:bg-rose-500/20"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={(e) => {
                handleAddFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
              aria-hidden="true"
            />
            {attachmentError && (
              <p className="mb-2 text-xs text-rose-400">{attachmentError}</p>
            )}
            <PromptBar
              width="100%"
              value={draft}
              onValueChange={(val) => {
                setDraft(val);
                if (attachmentError) setAttachmentError(null);
              }}
              attachments={attachments}
              onAttachmentsChange={setAttachments}
              placeholder="Ask anything"
              onDictate={async signal => {
                setAttachmentError(null);
                try {
                  return await dictate(signal);
                } catch (error) {
                  if (!signal.aborted) setAttachmentError(error instanceof Error ? error.message : 'Dictation unavailable.');
                }
              }}
              sources={[
                {
                  key: 'files',
                  name: 'Photos & files',
                  description: 'Attach locally to this prompt',
                  icon: <Paperclip className="h-[15px] w-[15px]" aria-hidden="true" />,
                  onSelect: () => fileInputRef.current?.click(),
                },
                ...(onOpenKnowledgeBase
                  ? [
                      {
                        key: 'knowledge',
                        name: 'Knowledge Base',
                        description: 'Manage session context notes',
                        icon: <BookOpen className="h-[15px] w-[15px]" aria-hidden="true" />,
                        onSelect: onOpenKnowledgeBase,
                      },
                    ]
                  : []),
              ] satisfies PromptBarSource[]}
              commands={[
                {
                  key: 'new',
                  name: '/new',
                  description: 'Start a fresh conversation',
                  onSelect: () => {
                    onNewConversation();
                    setDraft('');
                  },
                },
                {
                  key: 'clear',
                  name: '/clear',
                  description: 'Clear the current draft',
                  onSelect: () => setDraft(''),
                },
                ...(activeConversation && activeConversation.messages.length > 0 && canSend
                  ? [
                      {
                        key: 'regenerate',
                        name: '/regenerate',
                        description: 'Regenerate the latest assistant reply',
                        onSelect: () => {
                          setDraft('');
                          onRegenerateLast();
                        },
                      },
                    ]
                  : []),
              ] satisfies PromptBarCommand[]}
              models={!models.length ? [{ key: '', name: 'No model', tag: 'Offline' }] : models.map(
                (m): PromptBarModel => ({
                  key: m.id,
                  name: m.name,
                  icon: <ModelIcon name={m.name} provider={m.providerId === 'builtin-free-ai'
                    ? undefined : providers.find(p => p.id === m.providerId)?.type} />,
                  tag: m.providerId === 'builtin-free-ai'
                    ? m.availability === 'Offline'
                      ? 'Offline'
                      : m.providerName === 'BizMind'
                        ? new Set(['GPT 6.3 Astra', 'Opus 5.6', 'Sonnet 5.6']).has(m.name)
                          ? 'New'
                          : undefined
                        : m.providerName
                    : m.providerName,
                }),
              )}
              selectedModelKey={selectedModelId}
              onModelChange={onSelectModel}
              efforts={['Low', 'Medium', 'High', 'Extra', 'Max']}
              defaultEffort="High"
              busy={isGenerating}
              canSendWhenDisabled={canSend}
              onSend={(text, detail) => {
                if (!text.trim() || isGenerating || !canSend) return;
                onSendMessage(text.trim(), detail.attachments, detail.effort);
              }}
              onStop={onCancelGeneration}
            />
            {isGenerating && retryStatus && (
              <p className="mt-1.5 text-center text-[11px] text-violet-300">
                {retryStatus}
              </p>
            )}
            <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-[#8E89A0]">
              Chat history stays in this tab.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};
