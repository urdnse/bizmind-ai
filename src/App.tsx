import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from './data/mockData';
import type {
  AIModel,
  AIProvider,
  AppMode,
  AppSettings,
  BuiltInFreeAIStatus,
  ChatMessage,
  Conversation,
  DashboardRoute,
  KnowledgeEntry,
  SessionUsageEvent,
  ToastNotice,
} from './types/bizmind';
import {
  type ChatStreamMeta,
  type ModelWritePayload,
  type ProviderPayload,
  discoverProviderModels,
  getPublicConfig,
  regenerateChatMessage,
  sendChatMessage,
  streamChatMessage,
  testProviderConnection,
  toStatelessProviderConfig,
} from './services/api';
import {
  type IncomingFetchedModel,
  addModelsToLibrary,
  makePlaygroundModelKey,
  parsePlaygroundModelKey,
} from './utils/bizmind';
import {
  buildKnowledgeChunks,
  formatKnowledgeContextForPrompt,
  retrieveRelevantChunks,
} from './services/knowledgeEngine';
import {
  loadSessionState,
  resetSessionState,
  saveSessionState,
} from './services/sessionStore';
import { LandingPage } from './components/landing/LandingPage';
import { DashboardShell } from './components/layout/DashboardShell';
import { OverviewView } from './components/dashboard/OverviewView';
import { PlaygroundView } from './components/chat/PlaygroundView';
import { ProvidersView } from './components/providers/ProvidersView';
import { ProviderFormModal } from './components/providers/ProviderFormModal';
import { ProviderDetailsDrawer } from './components/providers/ProviderDetailsDrawer';
import { ModelLibraryView } from './components/dashboard/ModelLibraryView';
import { ModelFormModal } from './components/dashboard/ModelFormModal';
import { KnowledgeBaseView } from './components/dashboard/KnowledgeBaseView';
import { ConversationsView } from './components/dashboard/ConversationsView';
import { AnalyticsView } from './components/dashboard/AnalyticsView';
import { SettingsView } from './components/dashboard/SettingsView';
import { SupportView } from './components/dashboard/SupportView';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { ToastStack } from './components/common/ToastStack';

const BUILTIN_PROVIDER_ID = 'builtin-free-ai';

type PendingDelete =
  | { kind: 'provider'; item: AIProvider }
  | { kind: 'model'; item: AIModel }
  | { kind: 'conversation'; item: Conversation }
  | { kind: 'knowledge'; item: KnowledgeEntry }
  | null;

type FailedChatAttempt = {
  message: string;
  retryLabel: string;
  payload: {
    conversationId: string | null;
    providerId: string;
    modelId: string;
    message?: string;
    isRegenerate: boolean;
  };
};

type ConversationQuery = {
  q?: string;
  providerId?: string;
  modelId?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: 'newest' | 'oldest';
  page?: number;
  pageSize?: number;
};

type PaginationMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function makeTitleFromPrompt(prompt: string): string {
  const collapsed = prompt.trim().replace(/\s+/g, ' ');
  if (!collapsed) return 'New Conversation';
  const words = collapsed.split(' ').slice(0, 6).join(' ');
  return words.length < collapsed.length ? `${words.slice(0, 64)}...` : words.slice(0, 72);
}

function buildModelsFromProviders(providers: AIProvider[]): AIModel[] {
  const result: AIModel[] = [];
  for (const prov of providers) {
    const seen = new Set<string>();
    const rawList = [
      prov.defaultModelId,
      ...(Array.isArray(prov.configuredModels) ? prov.configuredModels : []),
    ];
    for (const rawId of rawList) {
      const modelId = String(rawId || '').trim();
      if (!modelId || seen.has(modelId)) continue;
      seen.add(modelId);
      result.push({
        id: `${prov.id}::${modelId}`,
        name: modelId,
        modelId,
        providerId: prov.id,
        providerName: prov.name,
        category: prov.isCustom ? 'Custom Models' : 'General Purpose',
        contextWindow: prov.id === BUILTIN_PROVIDER_ID ? 'Server configured' : 'Session configured',
        availability:
          prov.status === 'connected'
            ? 'Available'
            : prov.hasApiKey === false
              ? 'Offline'
              : 'Limited',
        description:
          prov.id === BUILTIN_PROVIDER_ID
            ? 'Built in. No key required.'
            : `Configured in browser session via ${prov.name} (${prov.apiFormat}).`,
        speedTier: 'Fast',
        isDefault: prov.isDefault && modelId === prov.defaultModelId,
      });
    }
  }
  return result;
}

export default function App() {
  const initialSession = useMemo(() => loadSessionState(), []);

  const [mode, setMode] = useState<AppMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'dashboard';
    }
    return 'landing';
  });
  const [activeRoute, setActiveRoute] = useState<DashboardRoute>('overview');

  const [builtInFreeAI, setBuiltInFreeAI] = useState<BuiltInFreeAIStatus>({
    available: false,
    provider: null,
    model: null,
    apiFormat: null,
  });
  const [apiError, setApiError] = useState<string | null>(null);

  const [userProviders, setUserProviders] = useState<AIProvider[]>(initialSession.providers);
  const [customModels, setCustomModels] = useState<AIModel[]>(initialSession.models);
  const [modelsSyncing, setModelsSyncing] = useState(false);
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<AIModel | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>(initialSession.conversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialSession.activeConversationId,
  );
  const [convQuery, setConvQuery] = useState<ConversationQuery>({
    sort: 'newest',
    page: 1,
    pageSize: 20,
  });

  const [knowledgeEntries, setKnowledgeEntries] = useState<KnowledgeEntry[]>(
    initialSession.knowledgeEntries,
  );
  const [settings, setSettings] = useState<AppSettings>(initialSession.settings);
  const [selectedModelId, setSelectedModelId] = useState<string>(initialSession.selectedModelId);
  const [usageEvents, setUsageEvents] = useState<SessionUsageEvent[]>(initialSession.usageEvents);

  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingDraft, setStreamingDraft] = useState('');
  const [streamingMeta, setStreamingMeta] = useState<ChatStreamMeta | null>(null);
  const [retryStatus, setRetryStatus] = useState<string | null>(null);
  const [pendingUserPrompt, setPendingUserPrompt] = useState<string | null>(null);
  const [failedChat, setFailedChat] = useState<FailedChatAttempt | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AIProvider | null>(null);
  const [inspectedProviderId, setInspectedProviderId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const knowledgeChunks = useMemo(
    () => buildKnowledgeChunks(knowledgeEntries),
    [knowledgeEntries],
  );

  // Combine optional server-configured built-in Free AI provider with user's BYOK providers.
  const providers = useMemo<AIProvider[]>(() => {
    const list: AIProvider[] = [...userProviders];
    if (builtInFreeAI.available && builtInFreeAI.model && builtInFreeAI.provider) {
      const builtInEntry: AIProvider = {
        id: BUILTIN_PROVIDER_ID,
        name: builtInFreeAI.provider,
        type: builtInFreeAI.provider === 'BizMind' ? 'custom-openai' : builtInFreeAI.provider as AIProvider['type'],
        category: 'Built-in',
        apiFormat: (builtInFreeAI.apiFormat as AIProvider['apiFormat']) || 'openai-compatible',
        baseUrl: 'Managed by BizMind',
        apiKey: '',
        hasApiKey: true,
        defaultModelId: builtInFreeAI.model,
        configuredModels: builtInFreeAI.models ?? [builtInFreeAI.model],
        status: 'connected',
        lastTested: 'Server configured',
        lastUsed: 'Session',
        latencyLabel: '—',
        monthlyRequests: usageEvents.filter(
          (e) => e.providerId === BUILTIN_PROVIDER_ID && e.requestType === 'chat',
        ).length,
        isDefault: !userProviders.some((p) => p.isDefault),
        notes: 'No personal API key required.',
      };
      return [builtInEntry, ...list];
    }
    return list;
  }, [builtInFreeAI, userProviders, usageEvents]);

  const models = useMemo<AIModel[]>(() => {
    const byKey = new Map<string, AIModel>();
    for (const m of buildModelsFromProviders(providers)) {
      byKey.set(makePlaygroundModelKey(m.providerId, m.modelId), m);
    }
    for (const m of customModels) {
      byKey.set(makePlaygroundModelKey(m.providerId, m.modelId), m);
    }
    return Array.from(byKey.values());
  }, [providers, customModels]);

  // Every registered model appears in the AI Playground selector, keyed by exact (providerId, modelId).
  const playgroundModels = useMemo<AIModel[]>(() => {
    const list = models.map(m => ({ ...m, id: makePlaygroundModelKey(m.providerId, m.modelId) }));
    if (!builtInFreeAI.available) {
      for (const name of builtInFreeAI.models ?? []) {
        list.push({
          id: makePlaygroundModelKey(BUILTIN_PROVIDER_ID, name),
          providerId: BUILTIN_PROVIDER_ID, providerName: 'BizMind', modelId: name, name,
          availability: 'Offline', category: 'General Purpose', speedTier: 'Fast',
          contextWindow: 'Server configured', description: 'Offline',
        });
      }
    }
    return list;
  }, [models, builtInFreeAI]);
  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastNotice['tone'] = 'success') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev, { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const recordUsageEvent = useCallback(
    (evt: Omit<SessionUsageEvent, 'id' | 'timestamp'>) => {
      setUsageEvents((prev) => [
        ...prev.slice(-199),
        {
          ...evt,
          id: makeId('evt'),
          timestamp: new Date().toISOString(),
        },
      ]);
    },
    [],
  );

  // Apply theme class.
  useEffect(() => {
    const root = document.documentElement;
    if (mode === 'landing') {
      root.classList.add('dark');
    } else {
      root.classList.toggle('dark', settings.theme === 'dark');
    }
  }, [mode, settings.theme]);

  // Persist user-specific state to browser sessionStorage (never localStorage or server).
  useEffect(() => {
    saveSessionState({
      version: 1,
      providers: userProviders,
      models: customModels,
      conversations,
      activeConversationId,
      selectedProviderId: settings.defaultProviderId,
      selectedModelId,
      knowledgeEntries,
      knowledgeChunks,
      settings,
      usageEvents,
    });
  }, [
    userProviders,
    customModels,
    conversations,
    activeConversationId,
    selectedModelId,
    knowledgeEntries,
    knowledgeChunks,
    settings,
    usageEvents,
  ]);

  // Fetch safe public config (built-in Free AI availability — never any secret key).
  const refreshPublicConfig = useCallback(async () => {
    setApiError(null);
    try {
      const cfg = await getPublicConfig();
      setBuiltInFreeAI(cfg.builtInFreeAI);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to reach the BizMind AI API.',
      );
    }
  }, []);

  useEffect(() => {
    void refreshPublicConfig();
  }, [refreshPublicConfig]);

  // Keep selectedModelId valid.
  useEffect(() => {
    if (playgroundModels.length === 0) {
      if (selectedModelId) setSelectedModelId('');
      return;
    }
    if (!playgroundModels.some((m) => m.id === selectedModelId)) {
      const preferred =
        playgroundModels.find((m) => m.isDefault) ||
        playgroundModels.find((m) => m.availability === 'Available') ||
        playgroundModels[0];
      if (preferred) setSelectedModelId(preferred.id);
    }
  }, [playgroundModels, selectedModelId]);

  const enterDashboard = useCallback(
    (route: DashboardRoute = 'overview') => {
      setActiveRoute(route);
      setMode('dashboard');
      window.scrollTo({ top: 0 });
    },
    [],
  );

  const handleStartNewChat = useCallback(() => {
    setActiveConversationId(null);
    setFailedChat(null);
    setActiveRoute('playground');
  }, []);

  const handleOpenConversation = useCallback((id: string) => {
    setActiveConversationId(id);
    setFailedChat(null);
    setActiveRoute('playground');
  }, []);

  const handleSelectConversation = useCallback((id: string) => {
    setActiveConversationId(id);
    setFailedChat(null);
  }, []);

  const handleRenameConversation = useCallback(
    async (id: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: clean, updatedAt: new Date().toISOString() } : c)),
      );
      pushToast('Conversation renamed', `Updated title to "${clean}".`);
    },
    [pushToast],
  );

  const handleSaveProvider = useCallback(
    async (payload: ProviderPayload) => {
      const existing = editingProvider;
      const nowIso = new Date().toISOString();
      const rawKey = (payload.apiKey || '').trim();
      const effectiveKey = payload.clearApiKey
        ? ''
        : rawKey && !rawKey.includes('••••')
          ? rawKey
          : existing?.apiKey || '';

      const providerId = existing ? existing.id : makeId('prov');
      const nextProvider: AIProvider = {
        id: providerId,
        name: payload.name.trim(),
        type: payload.type,
        category: existing?.category || (payload.isCustom ? 'Self-Hosted / Private Gateway' : 'BYOK Provider'),
        apiFormat: payload.apiFormat,
        baseUrl: payload.baseUrl.trim().replace(/\/$/, ''),
        apiKey: effectiveKey,
        hasApiKey: Boolean(effectiveKey),
        defaultModelId: payload.defaultModelId.trim(),
        configuredModels: Array.from(
          new Set([
            payload.defaultModelId.trim(),
            ...(payload.configuredModels || existing?.configuredModels || []),
          ].filter(Boolean)),
        ),
        organizationId: payload.organizationId?.trim() || undefined,
        customHeaders: payload.customHeaders?.trim() || undefined,
        status: existing?.status || (effectiveKey ? 'not_configured' : 'not_configured'),
        lastTested: existing?.lastTested || 'Not tested',
        lastUsed: existing?.lastUsed || 'Never',
        latencyLabel: existing?.latencyLabel || '—',
        monthlyRequests: existing?.monthlyRequests || 0,
        isCustom: payload.isCustom ?? payload.type === 'custom-openai',
        isDefault: Boolean(payload.isDefault ?? existing?.isDefault),
        notes: payload.notes?.trim() || undefined,
      };

      setUserProviders((prev) => {
        const cleared = nextProvider.isDefault
          ? prev.map((p) => ({ ...p, isDefault: false }))
          : prev;
        if (existing) {
          return cleared.map((p) => (p.id === providerId ? nextProvider : p));
        }
        return [nextProvider, ...cleared];
      });

      setProviderModalOpen(false);
      setEditingProvider(null);
      pushToast(
        existing ? 'Provider updated' : 'Provider added',
        `Saved in browser sessionStorage for this tab (${nowIso.slice(11, 16)}).`,
      );

      if (settings.autoTestOnSave && nextProvider.apiKey) {
        try {
          const result = await testProviderConnection({
            provider: toStatelessProviderConfig(nextProvider),
            modelId: nextProvider.defaultModelId,
          });
          setUserProviders((prev) =>
            prev.map((p) =>
              p.id === providerId
                ? {
                    ...p,
                    status: result.connected ? 'connected' : 'failed',
                    lastTested: result.checkedAt,
                    latencyLabel: result.latencyLabel,
                  }
                : p,
            ),
          );
          recordUsageEvent({
            providerId,
            providerName: nextProvider.name,
            modelId: nextProvider.defaultModelId,
            requestType: 'test',
            status: result.connected ? 'success' : 'error',
            latencyMs: result.latencyMs,
            inputTokens: null,
            outputTokens: null,
            totalTokens: null,
          });
          pushToast(
            result.connected ? 'Connection verified' : 'Connection test failed',
            result.message,
            result.connected ? 'success' : 'error',
          );
        } catch (err) {
          pushToast(
            'Connection test failed',
            err instanceof Error ? err.message : 'Unable to verify provider endpoint.',
            'error',
          );
        }
      }
    },
    [editingProvider, pushToast, recordUsageEvent, settings.autoTestOnSave],
  );

  const handleRetestProvider = useCallback(
    async (provider: AIProvider) => {
      if (provider.id === BUILTIN_PROVIDER_ID) {
        await refreshPublicConfig();
        pushToast('Built-in Free AI status refreshed', 'Managed via server environment variables.');
        return;
      }
      if (!provider.apiKey) {
        pushToast('API key required', `Add an API key to ${provider.name} before testing.`, 'error');
        return;
      }
      setUserProviders((prev) =>
        prev.map((p) => (p.id === provider.id ? { ...p, status: 'testing' } : p)),
      );
      try {
        const result = await testProviderConnection({
          provider: toStatelessProviderConfig(provider),
          modelId: provider.defaultModelId,
        });
        setUserProviders((prev) =>
          prev.map((p) =>
            p.id === provider.id
              ? {
                  ...p,
                  status: result.connected ? 'connected' : 'failed',
                  lastTested: result.checkedAt,
                  latencyLabel: result.latencyLabel,
                }
              : p,
          ),
        );
        recordUsageEvent({
          providerId: provider.id,
          providerName: provider.name,
          modelId: provider.defaultModelId,
          requestType: 'test',
          status: result.connected ? 'success' : 'error',
          latencyMs: result.latencyMs,
          inputTokens: null,
          outputTokens: null,
          totalTokens: null,
        });
        pushToast(
          result.connected ? 'Connection verified' : 'Connection test failed',
          result.message,
          result.connected ? 'success' : 'error',
        );
      } catch (err) {
        setUserProviders((prev) =>
          prev.map((p) => (p.id === provider.id ? { ...p, status: 'failed' } : p)),
        );
        pushToast(
          'Connection test failed',
          err instanceof Error ? err.message : 'Unable to reach provider endpoint.',
          'error',
        );
      }
    },
    [pushToast, recordUsageEvent, refreshPublicConfig],
  );

  const handleSetDefaultProvider = useCallback(
    (provider: AIProvider) => {
      if (provider.id === BUILTIN_PROVIDER_ID) {
        setUserProviders((prev) => prev.map((p) => ({ ...p, isDefault: false })));
      } else {
        setUserProviders((prev) =>
          prev.map((p) => ({ ...p, isDefault: p.id === provider.id })),
        );
      }
      setSettings((prev) => ({
        ...prev,
        defaultProviderId: provider.id,
        defaultModelId: provider.defaultModelId,
      }));
      setSelectedModelId(`${provider.id}::${provider.defaultModelId}`);
      pushToast('Default provider updated', `${provider.name} is now your session default.`);
    },
    [pushToast],
  );

  const handleSaveModel = useCallback(
    async (payload: ModelWritePayload, editingId?: string) => {
      const targetProviderId = payload.providerId || editingModel?.providerId || '';
      const targetModelId = (payload.modelId || editingModel?.modelId || '').trim();
      const targetName = (payload.name || targetModelId || editingModel?.name || '').trim();
      const targetProvider = providers.find((p) => p.id === targetProviderId);
      const id = editingId || editingModel?.id || makeId('mod');
      const nextModel: AIModel = {
        id,
        name: targetName,
        modelId: targetModelId,
        providerId: targetProviderId,
        providerName: targetProvider?.name || editingModel?.providerName || 'Custom Provider',
        category: payload.category || editingModel?.category || 'Custom Models',
        contextWindow: payload.contextWindowTokens
          ? `${payload.contextWindowTokens.toLocaleString()} tokens`
          : editingModel?.contextWindow || 'Unverified',
        contextWindowTokens: payload.contextWindowTokens ?? editingModel?.contextWindowTokens ?? null,
        capabilities: payload.capabilities || editingModel?.capabilities || [],
        inputPricePer1M: payload.inputPricePer1M ?? editingModel?.inputPricePer1M ?? null,
        outputPricePer1M: payload.outputPricePer1M ?? editingModel?.outputPricePer1M ?? null,
        catalogStatus: 'manual',
        accessStatus: editingModel?.accessStatus || 'unverified',
        source: 'manual',
        availability: payload.availability || editingModel?.availability || 'Limited',
        description: payload.description || editingModel?.description || 'Added in browser session.',
        speedTier: payload.speedTier || editingModel?.speedTier || 'Fast',
        isDefault: Boolean(payload.isDefault),
      };
      setCustomModels((prev) =>
        editingId || editingModel
          ? prev.map((m) => (m.id === id ? nextModel : m))
          : [nextModel, ...prev],
      );
      if (targetProvider && targetProvider.id !== BUILTIN_PROVIDER_ID) {
        setUserProviders((prev) =>
          prev.map((p) =>
            p.id === targetProvider.id
              ? {
                  ...p,
                  configuredModels: Array.from(
                    new Set([...p.configuredModels, nextModel.modelId]),
                  ),
                }
              : p,
          ),
        );
      }
      setModelModalOpen(false);
      setEditingModel(null);
      pushToast(editingModel ? 'Model updated' : 'Model registered', `${nextModel.name} saved in session.`);
    },
    [editingModel, providers, pushToast],
  );

  const handleSyncModels = useCallback(
    async (providerId?: string) => {
      if (modelsSyncing) return;
      const targets = userProviders.filter((p) =>
        providerId ? p.id === providerId : Boolean(p.apiKey),
      );
      if (targets.length === 0) {
        pushToast(
          'No BYOK providers to discover',
          'Add a provider with an API key first to discover models.',
          'info',
        );
        return;
      }
      setModelsSyncing(true);
      let addedCount = 0;
      try {
        for (const prov of targets) {
          const outcome = await discoverProviderModels(toStatelessProviderConfig(prov));
          recordUsageEvent({
            providerId: prov.id,
            providerName: prov.name,
            modelId: prov.defaultModelId,
            requestType: 'discover',
            status: outcome.ok ? 'success' : 'error',
            latencyMs: null,
            inputTokens: null,
            outputTokens: null,
            totalTokens: null,
          });
          if (outcome.ok && outcome.models.length > 0) {
            setCustomModels((prev) => {
              const existingIds = new Set(prev.map((m) => `${m.providerId}::${m.modelId}`));
              const additions: AIModel[] = [];
              for (const dm of outcome.models) {
                const key = `${prov.id}::${dm.modelId}`;
                if (existingIds.has(key)) continue;
                addedCount += 1;
                additions.push({
                  id: makeId('mod'),
                  name: dm.name || dm.modelId,
                  modelId: dm.modelId,
                  providerId: prov.id,
                  providerName: prov.name,
                  category: 'General Purpose',
                  contextWindow: dm.contextWindowTokens
                    ? `${dm.contextWindowTokens.toLocaleString()} tokens`
                    : 'Unverified',
                  contextWindowTokens: dm.contextWindowTokens,
                  capabilities: dm.capabilities,
                  inputPricePer1M: dm.inputPricePer1M,
                  outputPricePer1M: dm.outputPricePer1M,
                  catalogStatus: 'discovered',
                  accessStatus: 'unverified',
                  source: 'api-discovery',
                  availability: 'Limited',
                  description: dm.description || `Discovered from ${prov.name}.`,
                  speedTier: 'Fast',
                });
              }
              return [...additions, ...prev];
            });
          }
        }
        pushToast(
          'Model discovery complete',
          `Added ${addedCount} model(s) to this browser session. Access remains unverified until tested.`,
        );
      } catch (err) {
        pushToast(
          'Model discovery failed',
          err instanceof Error ? err.message : 'Unable to discover models.',
          'error',
        );
      } finally {
        setModelsSyncing(false);
      }
    },
    [modelsSyncing, pushToast, recordUsageEvent, userProviders],
  );

  const handleAddModelsToProvider = useCallback(
    (providerId: string, incoming: IncomingFetchedModel[]): { added: number; skipped: number } => {
      const targetProvider = userProviders.find((p) => p.id === providerId);
      if (!targetProvider) return { added: 0, skipped: 0 };

      const result = addModelsToLibrary(models, targetProvider, incoming, makeId);
      if (result.added > 0) {
        const addedSet = new Set(result.addedModelIds);
        const newEntries = result.models.filter(
          (m) => m.providerId === providerId && addedSet.has(m.modelId),
        );
        setCustomModels((prev) => {
          const existingKeys = new Set(prev.map((m) => makePlaygroundModelKey(m.providerId, m.modelId)));
          const fresh = newEntries.filter(
            (m) => !existingKeys.has(makePlaygroundModelKey(m.providerId, m.modelId)),
          );
          return [...fresh, ...prev];
        });
        setUserProviders((prev) =>
          prev.map((p) =>
            p.id === providerId
              ? {
                  ...p,
                  configuredModels: Array.from(
                    new Set([...p.configuredModels, ...result.addedModelIds]),
                  ),
                }
              : p,
          ),
        );
        pushToast(
          result.added === 1 ? 'Model added' : 'Models added',
          `Added ${result.added} new model${result.added === 1 ? '' : 's'} to ${targetProvider.name}${
            result.skipped > 0 ? ` (${result.skipped} already added)` : ''
          }.`,
        );
      }
      return { added: result.added, skipped: result.skipped };
    },
    [models, pushToast, userProviders],
  );

  const handleSetDefaultModel = useCallback(
    (model: AIModel) => {
      setSettings((prev) => ({
        ...prev,
        defaultProviderId: model.providerId,
        defaultModelId: model.modelId,
      }));
      setSelectedModelId(`${model.providerId}::${model.modelId}`);
      pushToast('Default model updated', `${model.name} is now your session default.`);
    },
    [pushToast],
  );

  const handleSaveKnowledge = useCallback(
    (entry: Omit<KnowledgeEntry, 'id' | 'updatedAt'> & { id?: string }) => {
      const updatedAt = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
      });
      if (entry.id) {
        setKnowledgeEntries((prev) =>
          prev.map((item) => (item.id === entry.id ? { ...item, ...entry, updatedAt } : item)),
        );
        pushToast('Knowledge entry updated', 'Saved in browser sessionStorage.');
      } else {
        setKnowledgeEntries((prev) => [
          { ...entry, id: makeId('kb'), updatedAt },
          ...prev,
        ]);
        pushToast('Knowledge entry added', 'Indexed locally in browser session.');
      }
    },
    [pushToast],
  );

  const handleConfirmDelete = useCallback(() => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'provider') {
      const targetId = pendingDelete.item.id;
      setUserProviders((prev) => prev.filter((p) => p.id !== targetId));
      setCustomModels((prev) => prev.filter((m) => m.providerId !== targetId));
      if (inspectedProviderId === targetId) setInspectedProviderId(null);
      pushToast('Provider removed', `${pendingDelete.item.name} removed from this session.`);
    } else if (pendingDelete.kind === 'model') {
      const target = pendingDelete.item;
      setCustomModels((prev) =>
        prev.filter((m) => m.id !== target.id && !(m.providerId === target.providerId && m.modelId === target.modelId)),
      );
      if (target.providerId !== BUILTIN_PROVIDER_ID) {
        setUserProviders((prev) =>
          prev.map((p) => {
            if (p.id !== target.providerId) return p;
            const remaining = p.configuredModels.filter((mid) => mid !== target.modelId);
            return {
              ...p,
              configuredModels: remaining,
              defaultModelId:
                p.defaultModelId === target.modelId ? remaining[0] || '' : p.defaultModelId,
            };
          }),
        );
      }
      pushToast('Model removed', `${target.name} removed from this session.`);
    } else if (pendingDelete.kind === 'conversation') {
      const targetId = pendingDelete.item.id;
      setConversations((prev) => prev.filter((c) => c.id !== targetId));
      if (activeConversationId === targetId) setActiveConversationId(null);
      pushToast('Conversation deleted', 'Removed from browser session history.');
    } else if (pendingDelete.kind === 'knowledge') {
      setKnowledgeEntries((prev) => prev.filter((k) => k.id !== pendingDelete.item.id));
      pushToast('Knowledge entry deleted', 'Removed from temporary session Knowledge Base.');
    }
    setPendingDelete(null);
  }, [activeConversationId, inspectedProviderId, pendingDelete, pushToast]);

  const handleCancelGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setStreamingDraft('');
    setStreamingMeta(null);
    setRetryStatus(null);
    setPendingUserPrompt(null);
  }, []);

  const handleResetSession = useCallback(() => {
    handleCancelGeneration();
    const fresh = resetSessionState();
    setUserProviders(fresh.providers);
    setCustomModels(fresh.models);
    setConversations(fresh.conversations);
    setActiveConversationId(fresh.activeConversationId);
    setKnowledgeEntries(fresh.knowledgeEntries);
    setSettings({ ...DEFAULT_SETTINGS });
    setUsageEvents([]);
    setSelectedModelId('');
    setFailedChat(null);
    pushToast('Session reset', 'All temporary browser session data has been cleared.');
  }, [handleCancelGeneration, pushToast]);

  const executeChat = useCallback(
    async (opts: {
      conversationId: string | null;
      providerId: string;
      modelId: string;
      message?: string;
      isRegenerate: boolean;
      effort?: string;
    }) => {
      if (abortControllerRef.current) return;
      const provider = providers.find((p) => p.id === opts.providerId);
      if (!provider) {
        pushToast('Provider unavailable', 'Select a configured AI provider first.', 'error');
        return;
      }

      const useBuiltIn = provider.id === BUILTIN_PROVIDER_ID;
      if (!useBuiltIn && !provider.apiKey) {
        pushToast('API key required', `Add an API key to ${provider.name} to chat.`, 'error');
        return;
      }

      const existingConv = opts.conversationId
        ? conversations.find((c) => c.id === opts.conversationId) || null
        : null;
      const historyMsgs = (existingConv?.messages || []).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      let kbContext = '';
      if (settings.includeKnowledgeContext && knowledgeChunks.length > 0) {
        const queryText =
          opts.message ||
          [...(existingConv?.messages || [])]
            .reverse()
            .find((m) => m.role === 'user')?.content ||
          '';
        const matched = retrieveRelevantChunks(queryText, knowledgeChunks, 4);
        kbContext = formatKnowledgeContextForPrompt(matched);
      }

      // Scale the workspace response budget without sending provider-specific reasoning options.
      const effortScale: Record<string, number> = { Low: 0.5, Medium: 0.75, High: 1, Extra: 1.5, Max: 2 };
      const maxTokensMap = { Concise: 600, Balanced: 1400, Detailed: 2800 };
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsGenerating(true);
      setStreamingDraft('');
      setStreamingMeta(null);
      setRetryStatus(null);
      setFailedChat(null);
      setPendingUserPrompt(opts.isRegenerate ? null : opts.message || null);

      const requestPayload = {
        useBuiltInFreeAI: useBuiltIn,
        provider: useBuiltIn ? undefined : toStatelessProviderConfig(provider),
        modelId: opts.modelId,
        message: opts.isRegenerate ? undefined : opts.message,
        messages: historyMsgs,
        knowledgeContext: kbContext || undefined,
        temperature: settings.temperature,
        maxTokens: Math.round(maxTokensMap[settings.responseLength] * (effortScale[opts.effort ?? 'High'] ?? 1)),
        regenerate: opts.isRegenerate,
        requestId: makeId('req'),
      };

      const applyCompletedMessage = (res: {
        content: string;
        usage: ChatMessage['usage'];
        latencyMs: number | null;
      }) => {
        const nowTime = nowTimeLabel();
        const nowIso = new Date().toISOString();
        const assistantMsg: ChatMessage = {
          id: makeId('msg'),
          role: 'assistant',
          content: res.content,
          timestamp: nowTime,
          providerId: provider.id,
          providerName: provider.name,
          modelId: opts.modelId,
          modelName: opts.modelId,
          usage: res.usage,
          latencyMs: res.latencyMs,
          status: 'completed',
        };

        if (existingConv) {
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== existingConv.id) return c;
              const baseMessages = opts.isRegenerate
                ? c.messages.slice(0, c.messages[c.messages.length - 1]?.role === 'assistant' ? -1 : undefined)
                : [
                    ...c.messages,
                    {
                      id: makeId('msg'),
                      role: 'user' as const,
                      content: opts.message || '',
                      timestamp: nowTime,
                      providerId: provider.id,
                      providerName: provider.name,
                      modelId: opts.modelId,
                      modelName: opts.modelId,
                      status: 'completed',
                    },
                  ];
              const nextMessages = [...baseMessages, assistantMsg];
              return {
                ...c,
                providerId: provider.id,
                providerName: provider.name,
                modelId: opts.modelId,
                modelName: opts.modelId,
                updatedAt: nowIso,
                messageCount: nextMessages.length,
                preview: res.content.replace(/\s+/g, ' ').slice(0, 140),
                messages: nextMessages,
              };
            }),
          );
          setActiveConversationId(existingConv.id);
        } else {
          const newConvId = makeId('conv');
          const userMsg: ChatMessage = {
            id: makeId('msg'),
            role: 'user',
            content: opts.message || '',
            timestamp: nowTime,
            providerId: provider.id,
            providerName: provider.name,
            modelId: opts.modelId,
            modelName: opts.modelId,
            status: 'completed',
          };
          const newConv: Conversation = {
            id: newConvId,
            title: makeTitleFromPrompt(opts.message || 'New Conversation'),
            providerId: provider.id,
            providerName: provider.name,
            modelId: opts.modelId,
            modelName: opts.modelId,
            createdAt: nowIso,
            updatedAt: nowIso,
            messageCount: 2,
            preview: res.content.replace(/\s+/g, ' ').slice(0, 140),
            messages: [userMsg, assistantMsg],
          };
          setConversations((prev) => [newConv, ...prev]);
          setActiveConversationId(newConvId);
        }

        if (!useBuiltIn) {
          setUserProviders((prev) =>
            prev.map((p) =>
              p.id === provider.id
                ? {
                    ...p,
                    lastUsed: nowIso,
                    monthlyRequests: p.monthlyRequests + 1,
                    latencyLabel: res.latencyMs !== null ? `${res.latencyMs} ms` : p.latencyLabel,
                  }
                : p,
            ),
          );
        }

        recordUsageEvent({
          providerId: provider.id,
          providerName: provider.name,
          modelId: opts.modelId,
          requestType: 'chat',
          status: 'success',
          latencyMs: res.latencyMs,
          inputTokens: res.usage?.inputTokens ?? null,
          outputTokens: res.usage?.outputTokens ?? null,
          totalTokens: res.usage?.totalTokens ?? null,
        });
      };

      try {
        if (settings.streamResponses) {
          let streamedContent = '';
          const done = await streamChatMessage(
            opts.isRegenerate ? '/api/chat/regenerate' : '/api/chat/stream',
            requestPayload,
            {
              onMeta: (meta) => setStreamingMeta(meta),
              onStatus: (status) => {
                setRetryStatus(status.phase === 'retrying' ? status.message : status.message || null);
              },
              onDelta: (text) => {
                setRetryStatus(null);
                streamedContent += text;
                setStreamingDraft(streamedContent);
              },
            },
            controller.signal,
          );
          if (!controller.signal.aborted) {
            applyCompletedMessage({ ...done, content: done.content || streamedContent });
          }
        } else {
          const res = opts.isRegenerate
            ? await regenerateChatMessage(requestPayload, controller.signal)
            : await sendChatMessage(requestPayload, controller.signal);
          if (!controller.signal.aborted) applyCompletedMessage(res);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message = err instanceof Error ? err.message : 'Chat request failed.';
        recordUsageEvent({
          providerId: provider.id,
          providerName: provider.name,
          modelId: opts.modelId,
          requestType: 'chat',
          status: 'error',
          latencyMs: null,
          inputTokens: null,
          outputTokens: null,
          totalTokens: null,
        });
        setFailedChat({
          message,
          retryLabel: opts.isRegenerate ? 'Retry regeneration' : 'Retry message',
          payload: opts,
        });
        pushToast('Chat error', message, 'error');
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setIsGenerating(false);
          setStreamingDraft('');
          setStreamingMeta(null);
          setRetryStatus(null);
          setPendingUserPrompt(null);
        }
      }
    },
    [
      conversations,
      knowledgeChunks,
      providers,
      pushToast,
      recordUsageEvent,
      settings.includeKnowledgeContext,
      settings.responseLength,
      settings.streamResponses,
      settings.temperature,
    ],
  );

  const handleSendMessage = useCallback(
    (content: string, _attachments: string[], effort?: string) => {
      const parsed = parsePlaygroundModelKey(selectedModelId);
      if (!parsed) {
        pushToast(
          'No AI model selected',
          'Choose an available model.',
          'error',
        );
        return;
      }
      void executeChat({
        conversationId: activeConversationId,
        providerId: parsed.providerId,
        modelId: parsed.modelId,
        message: content,
        effort,
        isRegenerate: false,
      });
    },
    [activeConversationId, executeChat, pushToast, selectedModelId],
  );

  const handleRegenerateLast = useCallback(() => {
    if (!activeConversationId) return;
    const parsed = parsePlaygroundModelKey(selectedModelId);
    if (!parsed) return;
    void executeChat({
      conversationId: activeConversationId,
      providerId: parsed.providerId,
      modelId: parsed.modelId,
      isRegenerate: true,
    });
  }, [activeConversationId, executeChat, selectedModelId]);

  const handleRetryFailed = useCallback(() => {
    if (!failedChat) return;
    void executeChat(failedChat.payload);
  }, [executeChat, failedChat]);

  // Client-side Conversations filtering & pagination
  const { tableConversations, tablePagination, tableAvailableModels } = useMemo(() => {
    const distinctModels = Array.from(
      new Set(conversations.map((c) => c.modelId).filter(Boolean)),
    ).sort();
    let filtered = [...conversations];
    const q = (convQuery.q || '').trim().toLowerCase();
    if (q) {
      filtered = filtered.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.preview.toLowerCase().includes(q) ||
          c.providerName.toLowerCase().includes(q) ||
          c.modelName.toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q)),
      );
    }
    if (convQuery.providerId && convQuery.providerId !== 'all') {
      filtered = filtered.filter((c) => c.providerId === convQuery.providerId);
    }
    if (convQuery.modelId && convQuery.modelId !== 'all') {
      filtered = filtered.filter((c) => c.modelId === convQuery.modelId);
    }
    filtered.sort((a, b) => {
      const ta = new Date(a.updatedAt).getTime() || 0;
      const tb = new Date(b.updatedAt).getTime() || 0;
      return convQuery.sort === 'oldest' ? ta - tb : tb - ta;
    });
    const pageSize = convQuery.pageSize || 20;
    const page = convQuery.page || 1;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const start = (page - 1) * pageSize;
    return {
      tableConversations: filtered.slice(start, start + pageSize),
      tablePagination: { page, pageSize, total, totalPages } as PaginationMeta,
      tableAvailableModels: distinctModels,
    };
  }, [conversations, convQuery]);

  const inspectedProvider = inspectedProviderId
    ? providers.find((p) => p.id === inspectedProviderId) || null
    : null;

  const connectedProviderCount = providers.filter((p) => p.status === 'connected').length;

  return (
    <>
      {mode === 'landing' ? (
        <LandingPage onEnterDashboard={enterDashboard} />
      ) : (
        <DashboardShell
          activeRoute={activeRoute}
          onNavigate={setActiveRoute}
          onGoToLanding={() => {
            setMode('landing');
            window.scrollTo({ top: 0 });
          }}
          onStartNewChat={handleStartNewChat}
          settings={settings}
          onToggleTheme={() =>
            setSettings((prev) => ({
              ...prev,
              theme: prev.theme === 'dark' ? 'light' : 'dark',
            }))
          }
          connectedProviderCount={connectedProviderCount}
        >
          {activeRoute === 'overview' && (
            <OverviewView
              providers={providers}
              models={models}
              conversations={conversations}
              onNavigate={setActiveRoute}
              onStartNewChat={handleStartNewChat}
              onOpenAddProvider={() => {
                setEditingProvider(null);
                setProviderModalOpen(true);
              }}
              onOpenConversation={handleOpenConversation}
            />
          )}

          {activeRoute === 'playground' && (
            <PlaygroundView
              conversations={conversations}
              activeConversationId={activeConversationId}
              onSelectConversation={handleSelectConversation}
              onNewConversation={() => {
                setActiveConversationId(null);
                setFailedChat(null);
              }}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={(conv) =>
                setPendingDelete({ kind: 'conversation', item: conv })
              }
              models={playgroundModels}
              providers={providers}
              selectedModelId={selectedModelId}
              onSelectModel={setSelectedModelId}
              onSendMessage={handleSendMessage}
              onCancelGeneration={handleCancelGeneration}
              onRegenerateLast={handleRegenerateLast}
              isGenerating={isGenerating}
              streamingDraft={streamingDraft}
              streamingMeta={streamingMeta}
              retryStatus={retryStatus}
              pendingUserPrompt={pendingUserPrompt}
              conversationsLoading={false}
              backendError={apiError}
              onRetryLoad={() => void refreshPublicConfig()}
              failedChat={
                failedChat
                  ? { message: failedChat.message, retryLabel: failedChat.retryLabel }
                  : null
              }
              onRetryFailed={handleRetryFailed}
              onDismissFailed={() => setFailedChat(null)}
              onOpenKnowledgeBase={() => setActiveRoute('knowledge')}
              showCodeLineNumbers={settings.showCodeLineNumbers}
            />
          )}

          {activeRoute === 'providers' && (
            <ProvidersView
              providers={providers}
              isLoading={false}
              backendError={apiError}
              onRetryLoad={() => void refreshPublicConfig()}
              onAddProvider={() => {
                setEditingProvider(null);
                setProviderModalOpen(true);
              }}
              onEditProvider={(provider) => {
                if (provider.id === BUILTIN_PROVIDER_ID) {
                  pushToast(
                    'Server-managed provider',
                    'Built-in Free AI is configured via Vercel environment variables.',
                    'info',
                  );
                  return;
                }
                setEditingProvider(provider);
                setProviderModalOpen(true);
              }}
              onDeleteProvider={(provider) => {
                if (provider.id === BUILTIN_PROVIDER_ID) return;
                setPendingDelete({ kind: 'provider', item: provider });
              }}
              onInspectProvider={(provider) => setInspectedProviderId(provider.id)}
              onRetestProvider={(provider) => void handleRetestProvider(provider)}
              onSetDefaultProvider={handleSetDefaultProvider}
            />
          )}

          {activeRoute === 'models' && (
            <ModelLibraryView
              models={models}
              providers={providers}
              defaultModelId={settings.defaultModelId}
              isLoading={false}
              isSyncing={modelsSyncing}
              backendError={apiError}
              onRetryLoad={() => void refreshPublicConfig()}
              onSyncModels={(providerId) => void handleSyncModels(providerId)}
              onAddModel={() => {
                setEditingModel(null);
                setModelModalOpen(true);
              }}
              onEditModel={(model) => {
                setEditingModel(model);
                setModelModalOpen(true);
              }}
              onDeleteModel={(model) => setPendingDelete({ kind: 'model', item: model })}
              onSetDefaultModel={handleSetDefaultModel}
              onOpenInPlayground={(model) => {
                setSelectedModelId(`${model.providerId}::${model.modelId}`);
                setActiveConversationId(null);
                setActiveRoute('playground');
              }}
            />
          )}

          {activeRoute === 'knowledge' && (
            <KnowledgeBaseView
              entries={knowledgeEntries}
              onSaveEntry={handleSaveKnowledge}
              onDeleteEntry={(entry) => setPendingDelete({ kind: 'knowledge', item: entry })}
            />
          )}

          {activeRoute === 'conversations' && (
            <ConversationsView
              conversations={tableConversations}
              providers={providers}
              availableModels={tableAvailableModels}
              pagination={tablePagination}
              isLoading={false}
              backendError={null}
              onQueryChange={(q) => setConvQuery(q)}
              onRetryLoad={() => {}}
              onOpenConversation={handleOpenConversation}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={(conv) =>
                setPendingDelete({ kind: 'conversation', item: conv })
              }
              onStartNewChat={handleStartNewChat}
            />
          )}

          {activeRoute === 'analytics' && (
            <AnalyticsView providers={providers} conversations={conversations} />
          )}

          {activeRoute === 'settings' && (
            <SettingsView
              settings={settings}
              providers={providers}
              models={models}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onSaveToast={() =>
                pushToast(
                  'Preferences saved',
                  'Settings are stored in your browser tab sessionStorage.',
                )
              }
              onResetSession={handleResetSession}
            />
          )}

          {activeRoute === 'support' && (
            <SupportView
              onNavigate={setActiveRoute}
              onSendFeedback={(subject) =>
                pushToast('Message recorded', `Simulated support note submitted: "${subject}".`)
              }
            />
          )}
        </DashboardShell>
      )}

      <ProviderFormModal
        open={providerModalOpen}
        editingProvider={editingProvider}
        registeredModels={models}
        onAddModels={handleAddModelsToProvider}
        onClose={() => {
          setProviderModalOpen(false);
          setEditingProvider(null);
        }}
        onSave={handleSaveProvider}
        autoTestOnSave={settings.autoTestOnSave}
      />

      <ProviderDetailsDrawer
        provider={inspectedProvider}
        onClose={() => setInspectedProviderId(null)}
        onEdit={(provider) => {
          setInspectedProviderId(null);
          if (provider.id === BUILTIN_PROVIDER_ID) return;
          setEditingProvider(provider);
          setProviderModalOpen(true);
        }}
        onDelete={(provider) => {
          if (provider.id === BUILTIN_PROVIDER_ID) return;
          setPendingDelete({ kind: 'provider', item: provider });
        }}
        onRetest={(provider) => void handleRetestProvider(provider)}
        onSetDefault={handleSetDefaultProvider}
      />

      <ModelFormModal
        open={modelModalOpen}
        editingModel={editingModel}
        providers={providers.filter((p) => p.id !== BUILTIN_PROVIDER_ID)}
        onClose={() => {
          setModelModalOpen(false);
          setEditingModel(null);
        }}
        onSave={handleSaveModel}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title={
          pendingDelete?.kind === 'provider'
            ? `Remove ${pendingDelete.item.name}?`
            : pendingDelete?.kind === 'model'
              ? `Remove ${pendingDelete.item.name}?`
              : pendingDelete?.kind === 'conversation'
                ? 'Delete conversation?'
                : 'Delete knowledge entry?'
        }
        description={
          pendingDelete?.kind === 'provider'
            ? 'This removes the provider configuration and API key from your current browser session.'
            : pendingDelete?.kind === 'model'
              ? `"${pendingDelete.item.modelId}" will be removed from your session model library.`
              : pendingDelete?.kind === 'conversation'
                ? `"${pendingDelete.item.title}" will be permanently removed from your session history.`
                : pendingDelete?.kind === 'knowledge'
                  ? `"${pendingDelete.item.title}" will be removed from your temporary session Knowledge Base.`
                  : ''
        }
        confirmLabel={
          pendingDelete?.kind === 'provider'
            ? 'Remove Provider'
            : pendingDelete?.kind === 'model'
              ? 'Remove Model'
              : 'Delete'
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
