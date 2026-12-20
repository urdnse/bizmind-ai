import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Eraser,
  HelpCircle,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  SquarePen,
  X,
} from 'lucide-react';
import type { AIModel, AIProvider } from '../../types/bizmind';
import './BizMindPromptBar.css';

export interface SlashCommandItem {
  id: 'clear' | 'new' | 'regenerate' | 'model' | 'help';
  command: string;
  label: string;
  description: string;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  { id: 'new', command: '/new', label: 'New Chat', description: 'Start a fresh conversation' },
  { id: 'clear', command: '/clear', label: 'Clear Draft', description: 'Clear the current prompt text' },
  {
    id: 'regenerate',
    command: '/regenerate',
    label: 'Regenerate',
    description: 'Regenerate the latest assistant reply',
  },
  { id: 'model', command: '/model', label: 'Switch Model', description: 'Open the configured model picker' },
  { id: 'help', command: '/help', label: 'Help', description: 'Show available slash commands' },
];

export interface BizMindPromptBarProps {
  draft: string;
  onDraftChange: (value: string) => void;
  attachments: string[];
  onAddFiles: (files: FileList | null) => void;
  onRemoveAttachment: (fileName: string) => void;
  attachmentError?: string | null;
  models: AIModel[];
  providers: AIProvider[];
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
  canSend: boolean;
  canRegenerate: boolean;
  isGenerating: boolean;
  retryStatus?: string | null;
  onSend: () => void;
  onCancel: () => void;
  onNewConversation: () => void;
  onRegenerateLast: () => void;
  onOpenKnowledgeBase?: () => void;
}

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as new () => SpeechRecognitionLike) : null;
}

export const BizMindPromptBar: React.FC<BizMindPromptBarProps> = ({
  draft,
  onDraftChange,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  attachmentError = null,
  models,
  providers,
  selectedModelId,
  onSelectModel,
  canSend,
  canRegenerate,
  isGenerating,
  retryStatus = null,
  onSend,
  onCancel,
  onNewConversation,
  onRegenerateLast,
  onOpenKnowledgeBase,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [showHelpPanel, setShowHelpPanel] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);

  useEffect(() => {
    setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore teardown errors.
      }
    };
  }, []);

  // Auto-expand textarea up to ~5 lines (~120px) before internal scrolling.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(120, Math.max(44, el.scrollHeight));
    el.style.height = `${next}px`;
  }, [draft]);

  // Close menus on outside click.
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setPlusMenuOpen(false);
        setModelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Reset slash dismissed flag when draft stops starting with "/".
  useEffect(() => {
    if (!draft.startsWith('/')) {
      setSlashDismissed(false);
    }
  }, [draft]);

  const activeModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) || models[0] || null,
    [models, selectedModelId],
  );
  const activeProvider = useMemo(
    () => (activeModel ? providers.find((p) => p.id === activeModel.providerId) || null : null),
    [activeModel, providers],
  );

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.modelId.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.providerName.toLowerCase().includes(q),
    );
  }, [models, modelSearch]);

  const slashQuery = draft.startsWith('/') && !draft.includes(' ') && !draft.includes('\n')
    ? draft.slice(1).toLowerCase()
    : null;

  const filteredCommands = useMemo(() => {
    if (slashQuery === null || slashDismissed) return [];
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.command.slice(1).includes(slashQuery) ||
        cmd.label.toLowerCase().includes(slashQuery),
    );
  }, [slashQuery, slashDismissed]);

  const slashMenuOpen = filteredCommands.length > 0 && !isGenerating;

  useEffect(() => {
    if (slashIndex >= filteredCommands.length) {
      setSlashIndex(0);
    }
  }, [filteredCommands.length, slashIndex]);

  const runSlashCommand = (cmd: SlashCommandItem) => {
    setSlashDismissed(true);
    setShowHelpPanel(false);
    if (cmd.id === 'clear') {
      onDraftChange('');
    } else if (cmd.id === 'new') {
      onDraftChange('');
      onNewConversation();
    } else if (cmd.id === 'regenerate') {
      onDraftChange('');
      if (canRegenerate) onRegenerateLast();
    } else if (cmd.id === 'model') {
      onDraftChange('');
      setModelMenuOpen(true);
    } else if (cmd.id === 'help') {
      onDraftChange('');
      setShowHelpPanel(true);
    }
    textareaRef.current?.focus();
  };

  const toggleDictation = () => {
    setSpeechError(null);
    if (isRecording) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors.
      }
      setIsRecording(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError('Voice dictation is not supported in this browser.');
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = navigator.language || 'en-US';
      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) transcript += `${item} `;
        }
        const cleaned = transcript.trim();
        if (cleaned) {
          onDraftChange(draft ? `${draft.trimEnd()} ${cleaned}` : cleaned);
        }
      };
      recognition.onerror = () => {
        setSpeechError('Microphone access was denied or dictation failed.');
        setIsRecording(false);
      };
      recognition.onend = () => {
        setIsRecording(false);
      };
      recognitionRef.current = recognition;
      setIsRecording(true);
      recognition.start();
    } catch {
      setSpeechError('Unable to start browser voice dictation.');
      setIsRecording(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;

    if (slashMenuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % filteredCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const chosen = filteredCommands[slashIndex] || filteredCommands[0];
        if (chosen) runSlashCommand(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
    }

    if (e.key === 'Escape') {
      setPlusMenuOpen(false);
      setModelMenuOpen(false);
      setShowHelpPanel(false);
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isGenerating && draft.trim() && canSend) {
        onSend();
      }
    }
  };

  const transition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.16, ease: 'easeOut' as const };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Hidden native file input wired to the existing attachment handler */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={(e) => {
          onAddFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
        aria-hidden="true"
      />

      {/* Slash Command Menu */}
      <AnimatePresence>
        {slashMenuOpen && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
            transition={transition}
            role="listbox"
            aria-label="Slash commands"
            className="biz-prompt-menu absolute bottom-full left-0 z-40 mb-2 w-full max-w-sm overflow-hidden p-1.5"
          >
            {filteredCommands.map((cmd, idx) => {
              const active = idx === slashIndex;
              const disabled = cmd.id === 'regenerate' && !canRegenerate;
              const Icon =
                cmd.id === 'new'
                  ? SquarePen
                  : cmd.id === 'clear'
                    ? Eraser
                    : cmd.id === 'regenerate'
                      ? RefreshCw
                      : cmd.id === 'model'
                        ? Sparkles
                        : HelpCircle;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={disabled}
                  onMouseEnter={() => setSlashIndex(idx)}
                  onClick={() => runSlashCommand(cmd)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors disabled:opacity-40 ${
                    active
                      ? 'bg-[#8B35F5]/18 text-slate-950 dark:text-[#FAFAFA]'
                      : 'text-slate-700 hover:bg-[#8B35F5]/10 dark:text-[#A99BB9]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[#A855F7]" aria-hidden="true" />
                  <span className="font-mono font-semibold text-[#8B35F5] dark:text-[#C4A1FF]">
                    {cmd.command}
                  </span>
                  <span className="truncate text-slate-500 dark:text-[#A99BB9]">
                    {cmd.description}
                  </span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* /help inline panel */}
      <AnimatePresence>
        {showHelpPanel && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={transition}
            className="biz-prompt-menu absolute bottom-full left-0 z-40 mb-2 w-full max-w-md p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-[#FAFAFA]">
                Available Slash Commands
              </span>
              <button
                type="button"
                onClick={() => setShowHelpPanel(false)}
                aria-label="Close commands help"
                className="rounded-md p-1 text-slate-400 hover:bg-[#8B35F5]/10 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid gap-1 text-xs">
              {SLASH_COMMANDS.map((cmd) => (
                <div key={cmd.id} className="flex items-center justify-between gap-3 py-1">
                  <code className="font-mono text-[#8B35F5] dark:text-[#C4A1FF]">{cmd.command}</code>
                  <span className="text-slate-500 dark:text-[#A99BB9]">{cmd.description}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Attached File Chips */}
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((file) => (
            <span
              key={file}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#382746]/30 bg-[#8B35F5]/10 px-2.5 py-1 text-xs text-violet-700 dark:border-[#382746] dark:bg-[#21172D] dark:text-[#C4A1FF]"
            >
              <Paperclip className="h-3 w-3" aria-hidden="true" />
              <span className="max-w-[180px] truncate">{file}</span>
              <button
                type="button"
                onClick={() => onRemoveAttachment(file)}
                aria-label={`Remove attachment ${file}`}
                className="hover:text-[#EF4444]"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Main Prompt Bar Container */}
      <div className="biz-prompt-bar flex flex-col gap-1.5 px-3 pb-2.5 pt-2">
        <textarea
          ref={textareaRef}
          rows={1}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isGenerating}
          placeholder={
            canSend
              ? `Message ${activeModel?.name || 'selected model'}... (type / for commands)`
              : 'Configure a provider in AI Providers to start chatting...'
          }
          aria-label="Message prompt"
          className="biz-prompt-textarea w-full resize-none overflow-y-auto bg-transparent px-1.5 py-1.5 text-sm leading-relaxed text-slate-950 outline-none placeholder:text-slate-400 disabled:opacity-60 dark:text-[#FAFAFA] dark:placeholder:text-[#A99BB9]"
        />

        {/* Bottom Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {/* Plus Attachment / Source Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen((o) => !o);
                  setModelMenuOpen(false);
                }}
                aria-label="Add files or context"
                aria-expanded={plusMenuOpen}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-transparent text-slate-500 transition-colors hover:border-[#382746]/30 hover:bg-[#8B35F5]/10 hover:text-slate-900 dark:text-[#A99BB9] dark:hover:border-[#382746] dark:hover:bg-[#21172D] dark:hover:text-[#FAFAFA]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>

              <AnimatePresence>
                {plusMenuOpen && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.97 }}
                    transition={transition}
                    className="biz-prompt-menu absolute bottom-full left-0 z-40 mb-2 w-56 max-w-[calc(100vw-2rem)] p-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-[#8B35F5]/10 dark:text-[#FAFAFA]"
                    >
                      <Paperclip className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
                      <div>
                        <div className="font-medium">Add files</div>
                        <div className="text-[10px] text-slate-500 dark:text-[#A99BB9]">
                          Attach locally to this prompt
                        </div>
                      </div>
                    </button>
                    {onOpenKnowledgeBase && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onOpenKnowledgeBase();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-[#8B35F5]/10 dark:text-[#FAFAFA]"
                      >
                        <BookOpen className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
                        <div>
                          <div className="font-medium">Knowledge Base</div>
                          <div className="text-[10px] text-slate-500 dark:text-[#A99BB9]">
                            Manage session context notes
                          </div>
                        </div>
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Real Model Picker */}
            <div className="relative min-w-0">
              <button
                type="button"
                onClick={() => {
                  setModelMenuOpen((o) => !o);
                  setPlusMenuOpen(false);
                  setModelSearch('');
                }}
                aria-label="Select AI model"
                aria-expanded={modelMenuOpen}
                className="inline-flex h-8 max-w-[230px] items-center gap-1.5 rounded-xl border border-[#382746]/25 bg-slate-100/80 px-2.5 text-xs font-medium text-slate-800 transition-colors hover:border-[#8B35F5]/50 hover:bg-[#8B35F5]/10 dark:border-[#382746] dark:bg-[#21172D] dark:text-[#FAFAFA] sm:max-w-[290px]"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#A855F7]" aria-hidden="true" />
                <span className="truncate">
                  {activeModel ? activeModel.name : 'No model configured'}
                </span>
                {activeProvider && (
                  <span className="hidden truncate text-[10px] text-slate-500 dark:text-[#A99BB9] sm:inline">
                    · {activeProvider.name}
                  </span>
                )}
                <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
              </button>

              <AnimatePresence>
                {modelMenuOpen && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.97 }}
                    transition={transition}
                    className="biz-prompt-menu absolute bottom-full left-0 z-40 mb-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden"
                  >
                    {models.length > 0 && (
                      <div className="flex items-center gap-2 border-b border-[#382746]/20 px-3 py-2 dark:border-[#382746]">
                        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <input
                          type="text"
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          placeholder="Search configured models..."
                          aria-label="Search configured models"
                          className="w-full bg-transparent text-xs text-slate-950 outline-none placeholder:text-slate-400 dark:text-[#FAFAFA] dark:placeholder:text-[#A99BB9]"
                        />
                      </div>
                    )}
                    <ul
                      role="listbox"
                      aria-label="Configured AI models"
                      className="max-h-60 overflow-y-auto p-1.5"
                    >
                      {models.length === 0 ? (
                        <li className="px-3 py-4 text-center text-xs text-slate-500 dark:text-[#A99BB9]">
                          No models available. Add a provider and fetch or register models in AI Providers.
                        </li>
                      ) : filteredModels.length === 0 ? (
                        <li className="px-3 py-3 text-center text-xs text-slate-500 dark:text-[#A99BB9]">
                          No models match &ldquo;{modelSearch}&rdquo;.
                        </li>
                      ) : (
                        filteredModels.map((m) => {
                          const selected = m.id === selectedModelId;
                          return (
                            <li key={m.id} role="option" aria-selected={selected}>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectModel(m.id);
                                  setModelMenuOpen(false);
                                }}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[#8B35F5]/12 ${
                                  selected
                                    ? 'bg-[#8B35F5]/18 text-violet-700 dark:text-[#C4A1FF]'
                                    : 'text-slate-800 dark:text-[#FAFAFA]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-mono text-xs font-medium">
                                    {m.name}
                                  </div>
                                  <div className="truncate text-[10px] text-slate-500 dark:text-[#A99BB9]">
                                    {m.providerName}
                                  </div>
                                </div>
                                {selected && (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-[#34D399]" aria-hidden="true" />
                                )}
                              </button>
                            </li>
                          );
                        })
                      )}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Right Controls: Dictation + Send/Stop */}
          <div className="flex items-center gap-1.5">
            {isGenerating && retryStatus && (
              <span className="hidden max-w-[200px] truncate text-[11px] text-[#C4A1FF] md:inline">
                {retryStatus}
              </span>
            )}

            {speechSupported && !isGenerating && (
              <button
                type="button"
                onClick={toggleDictation}
                aria-label={isRecording ? 'Stop voice dictation' : 'Start voice dictation'}
                title={isRecording ? 'Stop voice dictation' : 'Voice dictation'}
                className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                  isRecording
                    ? 'bg-[#EF4444]/15 text-[#EF4444]'
                    : 'text-slate-500 hover:bg-[#8B35F5]/10 hover:text-slate-900 dark:text-[#A99BB9] dark:hover:bg-[#21172D] dark:hover:text-[#FAFAFA]'
                }`}
              >
                {isRecording ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}

            <AnimatePresence mode="wait" initial={false}>
              {isGenerating ? (
                <motion.button
                  key="stop"
                  type="button"
                  onClick={onCancel}
                  aria-label="Cancel generation"
                  initial={prefersReducedMotion ? false : { scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { scale: 0.85, opacity: 0 }}
                  transition={transition}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EF4444] text-white transition-colors hover:bg-red-500"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                </motion.button>
              ) : (
                <motion.button
                  key="send"
                  type="submit"
                  disabled={!draft.trim() || !canSend}
                  aria-label="Send message"
                  initial={prefersReducedMotion ? false : { scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { scale: 0.85, opacity: 0 }}
                  transition={transition}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#8B35F5] text-white transition-colors hover:bg-[#A855F7] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Inline status/validation hints */}
      {(attachmentError || speechError || isRecording) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-3 px-1 text-[11px]">
          {isRecording && (
            <span className="inline-flex items-center gap-1.5 text-[#EF4444]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] animate-pulse" />
              Listening for speech...
            </span>
          )}
          {attachmentError && <span className="text-[#EF4444]">{attachmentError}</span>}
          {speechError && <span className="text-[#EF4444]">{speechError}</span>}
        </div>
      )}
    </div>
  );
};
