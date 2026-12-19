import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  INITIAL_KNOWLEDGE,
  INITIAL_PROVIDERS,
} from './data/mockData';
import type {
  AIModel,
  AIProvider,
  AppMode,
  AppSettings,
  Conversation,
  DashboardRoute,
  KnowledgeEntry,
  ToastNotice,
} from './types/bizmind';
import {
  type ChatStreamMeta,
  type ConversationListParams,
  createModel,
  createProvider,
  deleteConversation,
  deleteModel,
  deleteProvider,
  getConversation,
  listConversations,
  listModels,
  listProviders,
  type ModelWritePayload,
  type PaginationMeta,
  type ProviderPayload,
  regenerateChatMessage,
  renameConversation,
  sendChatMessage,
  setDefaultProvider,
  streamChatMessage,
  syncModels,
  testProviderConnection,
  updateModel,
  updateProvider,
} from './services/api';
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

function buildModelsFromProviders(providers: AIProvider[]): AIModel[] {
  const result: AIModel[] = [];
  for (const prov of providers) {
    const seen = new Set<string>();
    const rawList = [prov.defaultModelId, ...(Array.isArray(prov.configuredModels) ? prov.configuredModels : [])];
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
        contextWindow: 'Configured',
        availability: prov.status === 'connected' ? 'Available' : prov.hasApiKey === false ? 'Offline' : 'Limited',
        description: `Configured via ${prov.name} (${prov.apiFormat}).`,
        speedTier: 'Fast',
      });
    }
  }
  return result;
}

function normalizeConversation(raw: Conversation): Conversation {
  return {
    ...raw,
    messages: Array.isArray(raw.messages) ? raw.messages : [],
  };
}

export default function App() {
  const [mode, setMode] = useState<AppMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'dashboard';
    }
    return 'landing';
  });
  const [activeRoute, setActiveRoute] = useState<DashboardRoute>('overview');

  const [providers, setProviders] = useState<AIProvider[]>(INITIAL_PROVIDERS);
  const [backendProvidersLoaded, setBackendProvidersLoaded] = useState(false);
  const [models, setModels] = useState<AIModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelsSyncing, setModelsSyncing] = useState(false);
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<AIModel | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [tableConversations, setTableConversations] = useState<Conversation[]>([]);
  const [tablePagination, setTablePagination] = useState<PaginationMeta | null>(null);
  const [tableAvailableModels, setTableAvailableModels] = useState<string[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableError, setTableError] = useState<string | null>(null);
  const lastConvQueryRef = useRef<ConversationListParams>({ sort: 'newest', page: 1, pageSize: 20 });

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [knowledgeEntries, setKnowledgeEntries] = useState<KnowledgeEntry[]>(INITIAL_KNOWLEDGE);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [selectedModelId, setSelectedModelId] = useState<string>('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingDraft, setStreamingDraft] = useState('');
  const [streamingMeta, setStreamingMeta] = useState<ChatStreamMeta | null>(null);
  const [pendingUserPrompt, setPendingUserPrompt] = useState<string | null>(null);
  const [failedChat, setFailedChat] = useState<FailedChatAttempt | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [providersLoading, setProvidersLoading] = useState(false);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AIProvider | null>(null);
  const [inspectedProviderId, setInspectedProviderId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (mode === 'landing') {
      root.classList.add('dark');
    } else {
      root.classList.toggle('dark', settings.theme === 'dark');
    }
  }, [mode, settings.theme]);

  const loadModels = useCallback(async () => {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const data = await listModels({ pageSize: 200 });
      if (!data || !Array.isArray(data.models)) {
        throw new Error(
          'Unexpected response from /api/models. Ensure the Python Flask server is running on port 5000.',
        );
      }
      setModels(data.models);
    } catch (err) {
      setModels([]);
      setModelsError(
        err instanceof Error
          ? err.message
          : 'Unable to load the model library from the Python Flask backend.',
      );
    } finally {
      setModelsLoading(false);
    }
  }, []);

  const playgroundModels = useMemo(() => {
    if (!backendProvidersLoaded) return [];
    return buildModelsFromProviders(providers);
  }, [backendProvidersLoaded, providers]);

  useEffect(() => {
    if (playgroundModels.length === 0) {
      if (selectedModelId) setSelectedModelId('');
      return;
    }
    if (!playgroundModels.some((m) => m.id === selectedModelId)) {
      const defaultProv = providers.find((p) => p.isDefault && p.hasApiKey !== false);
      const preferred =
        (defaultProv &&
          playgroundModels.find(
            (m) => m.providerId === defaultProv.id && m.modelId === defaultProv.defaultModelId,
          )) ||
        playgroundModels.find((m) => {
          const prov = providers.find((p) => p.id === m.providerId);
          return prov && prov.hasApiKey !== false;
        }) ||
        playgroundModels[0];
      if (preferred) setSelectedModelId(preferred.id);
    }
  }, [playgroundModels, providers, selectedModelId]);

  const loadProviders = useCallback(async () => {
    setProvidersLoading(true);
    setProvidersError(null);
    try {
      const data = await listProviders();
      if (!data || !Array.isArray(data.providers)) {
        throw new Error(
          'Unexpected response from /api/providers. Ensure the Python Flask server is running on port 5000.',
        );
      }
      const serverProviders = data.providers;
      setProviders(serverProviders);
      setBackendProvidersLoaded(true);
      const defaultProv = serverProviders.find((p) => p.isDefault);
      if (defaultProv) {
        setSettings((prev) => ({
          ...prev,
          defaultProviderId: defaultProv.id,
          defaultModelId: defaultProv.defaultModelId,
        }));
      }
    } catch (err) {
      setBackendProvidersLoaded(false);
      setProvidersError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the Python Flask backend on port 5000.',
      );
    } finally {
      setProvidersLoading(false);
    }
  }, []);

  const loadConversations = useCallback(async () => {
    setConversationsLoading(true);
    setConversationsError(null);
    try {
      const data = await listConversations({ page: 1, pageSize: 100 });
      if (!data || !Array.isArray(data.conversations)) {
        throw new Error(
          'Unexpected response from /api/conversations. Ensure the Python Flask server is running on port 5000.',
        );
      }
      setConversations((prev) => {
        const prevMessages = new Map(prev.map((c) => [c.id, c.messages]));
        return data.conversations.map((item) => ({
          ...item,
          messages:
            Array.isArray(item.messages) && item.messages.length > 0
              ? item.messages
              : prevMessages.get(item.id) || [],
        }));
      });
    } catch (err) {
      setConversationsError(
        err instanceof Error
          ? err.message
          : 'Unable to load conversation history from the Python Flask backend.',
      );
    } finally {
      setConversationsLoading(false);
    }
  }, []);

  const loadFilteredConversations = useCallback(async (params: ConversationListParams) => {
    lastConvQueryRef.current = params;
    setTableLoading(true);
    setTableError(null);
    try {
      const data = await listConversations(params);
      if (!data || !Array.isArray(data.conversations)) {
        throw new Error(
          'Unexpected response from /api/conversations. Ensure the Python Flask server is running on port 5000.',
        );
      }
      setTableConversations(data.conversations.map(normalizeConversation));
      setTablePagination(data.pagination ?? null);
      if (Array.isArray(data.availableModels)) {
        setTableAvailableModels(data.availableModels);
      }
    } catch (err) {
      setTableConversations([]);
      setTablePagination(null);
      setTableError(
        err instanceof Error
          ? err.message
          : 'Unable to load conversations from the Python Flask backend.',
      );
    } finally {
      setTableLoading(false);
    }
  }, []);

  const handleConversationQueryChange = useCallback(
    (params: ConversationListParams) => {
      void loadFilteredConversations(params);
    },
    [loadFilteredConversations],
  );

  useEffect(() => {
    if (mode === 'dashboard') {
      void loadProviders();
      void loadModels();
      void loadConversations();
    }
  }, [mode, loadProviders, loadModels, loadConversations]);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastNotice['tone'] = 'success') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const enterDashboard = useCallback((route: DashboardRoute = 'overview') => {
    setActiveRoute(route);
    setMode('dashboard');
    window.scrollTo({ top: 0 });
  }, []);

  const handleStartNewChat = useCallback(() => {
    setActiveConversationId(null);
    setFailedChat(null);
    setActiveRoute('playground');
    setMode('dashboard');
  }, []);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      setActiveConversationId(id);
      setFailedChat(null);
      try {
        const data = await getConversation(id);
        const full = normalizeConversation(data.conversation);
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === full.id);
          return exists ? prev.map((c) => (c.id === full.id ? full : c)) : [full, ...prev];
        });
        if (full.providerId && full.modelId) {
          const matchedId = `${full.providerId}::${full.modelId}`;
          if (playgroundModels.some((m) => m.id === matchedId)) {
            setSelectedModelId(matchedId);
          }
        }
      } catch (err) {
        pushToast(
          'Could not load conversation',
          err instanceof Error ? err.message : 'Backend request failed.',
          'error',
        );
      }
    },
    [playgroundModels, pushToast],
  );

  const handleOpenConversation = useCallback(
    (id: string) => {
      void handleSelectConversation(id);
      setActiveRoute('playground');
      setMode('dashboard');
    },
    [handleSelectConversation],
  );

  const handleSaveProvider = useCallback(
    async (payload: ProviderPayload, editingId?: string) => {
      const { provider: saved } = editingId
        ? await updateProvider(editingId, payload)
        : await createProvider(payload);

      setProvidersError(null);
      setProviders((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
      });
      void loadModels();

      pushToast(
        editingId ? 'Provider updated' : 'Provider saved',
        `${saved.name} (${saved.defaultModelId}) was saved with encrypted credentials.`,
      );
      setEditingProvider(null);
    },
    [loadModels, pushToast],
  );

  const handleRetestProvider = useCallback(
    async (provider: AIProvider) => {
      const previousStatus = provider.status;
      setProviders((prev) =>
        prev.map((p) => (p.id === provider.id ? { ...p, status: 'testing' } : p)),
      );
      try {
        const result = await testProviderConnection({ providerId: provider.id });
        setProvidersError(null);
        if (result.provider) {
          setProviders((prev) =>
            prev.map((p) => (p.id === provider.id ? result.provider! : p)),
          );
          void loadModels();
        } else {
          setProviders((prev) =>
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
        }
        pushToast(
          result.connected ? 'Connection verified' : 'Connection check failed',
          result.message,
          result.connected ? 'success' : 'error',
        );
      } catch (err) {
        setProviders((prev) =>
          prev.map((p) => (p.id === provider.id ? { ...p, status: previousStatus } : p)),
        );
        pushToast(
          'Connection test failed',
          err instanceof Error
            ? err.message
            : 'Unable to reach the backend to verify this provider.',
          'error',
        );
      }
    },
    [loadModels, pushToast],
  );

  const handleSetDefaultProvider = useCallback(
    async (provider: AIProvider) => {
      try {
        const { provider: updated } = await setDefaultProvider(provider.id);
        setProvidersError(null);
        setProviders((prev) =>
          prev.map((p) => (p.id === updated.id ? updated : { ...p, isDefault: false })),
        );
        setSettings((prev) => ({
          ...prev,
          defaultProviderId: updated.id,
          defaultModelId: updated.defaultModelId,
        }));
        pushToast(
          'Default provider updated',
          `${updated.name} is now the default workspace provider.`,
        );
      } catch (err) {
        pushToast(
          'Failed to update default provider',
          err instanceof Error ? err.message : 'Backend request failed.',
          'error',
        );
      }
    },
    [pushToast],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'provider') {
      const target = pendingDelete.item;
      setPendingDelete(null);
      try {
        await deleteProvider(target.id);
        setProvidersError(null);
        setProviders((prev) => prev.filter((p) => p.id !== target.id));
        setModels((prev) => prev.filter((m) => m.providerId !== target.id));
        if (inspectedProviderId === target.id) setInspectedProviderId(null);
        pushToast('Provider removed', `${target.name} has been removed from the backend.`, 'info');
        void loadProviders();
      } catch (err) {
        pushToast(
          'Could not remove provider',
          err instanceof Error ? err.message : 'Backend delete request failed.',
          'error',
        );
      }
      return;
    }
    if (pendingDelete.kind === 'model') {
      const target = pendingDelete.item;
      setPendingDelete(null);
      try {
        await deleteModel(target.id);
        setModels((prev) => prev.filter((m) => m.id !== target.id));
        void loadProviders();
        pushToast('Model removed', `${target.name} (${target.modelId}) was removed.`, 'info');
      } catch (err) {
        pushToast(
          'Could not remove model',
          err instanceof Error ? err.message : 'Backend delete request failed.',
          'error',
        );
      }
      return;
    }
    if (pendingDelete.kind === 'conversation') {
      const target = pendingDelete.item;
      setPendingDelete(null);
      try {
        await deleteConversation(target.id);
        setConversations((prev) => prev.filter((c) => c.id !== target.id));
        setTableConversations((prev) => prev.filter((c) => c.id !== target.id));
        if (activeConversationId === target.id) setActiveConversationId(null);
        void loadFilteredConversations(lastConvQueryRef.current);
        pushToast('Conversation deleted', `"${target.title}" was removed.`, 'info');
      } catch (err) {
        pushToast(
          'Could not delete conversation',
          err instanceof Error ? err.message : 'Backend delete request failed.',
          'error',
        );
      }
      return;
    }
    if (pendingDelete.kind === 'knowledge') {
      const target = pendingDelete.item;
      setKnowledgeEntries((prev) => prev.filter((k) => k.id !== target.id));
      pushToast('Knowledge entry deleted', `"${target.title}" was removed.`, 'info');
    }
    setPendingDelete(null);
  }, [
    pendingDelete,
    inspectedProviderId,
    activeConversationId,
    pushToast,
    loadProviders,
    loadFilteredConversations,
  ]);

  const applyServerConversation = useCallback((rawConv: Conversation) => {
    const updated = normalizeConversation(rawConv);
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== updated.id);
      return [updated, ...filtered];
    });
    setActiveConversationId(updated.id);
  }, []);

  const runChatRequest = useCallback(
    async (params: {
      conversationId: string | null;
      providerId: string;
      modelId: string;
      message?: string;
      isRegenerate: boolean;
    }) => {
      if (isGenerating) return;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsGenerating(true);
      setStreamingDraft('');
      setStreamingMeta(null);
      setFailedChat(null);
      setPendingUserPrompt(params.isRegenerate ? null : params.message || null);

      const endpoint = params.isRegenerate ? '/api/chat/regenerate' : '/api/chat/send';
      const requestBody = {
        conversationId: params.conversationId,
        providerId: params.providerId,
        modelId: params.modelId,
        message: params.isRegenerate ? undefined : params.message,
        temperature: settings.temperature,
      };

      try {
        if (settings.streamResponses) {
          let receivedConversation: Conversation | null = null;
          await streamChatMessage(
            endpoint,
            requestBody,
            {
              onMeta: (meta) => setStreamingMeta(meta),
              onDelta: (chunk) => setStreamingDraft((prev) => prev + chunk),
              onDone: (payload) => {
                receivedConversation = payload.conversation;
                applyServerConversation(payload.conversation);
              },
            },
            controller.signal,
          );
          if (receivedConversation && params.isRegenerate) {
            pushToast('Response regenerated', `Updated via ${params.modelId}.`, 'info');
          }
        } else {
          const result = params.isRegenerate
            ? await regenerateChatMessage(requestBody, controller.signal)
            : await sendChatMessage(requestBody, controller.signal);
          applyServerConversation(result.conversation);
          if (params.isRegenerate) {
            pushToast('Response regenerated', `Updated via ${result.modelName}.`, 'info');
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          pushToast('Generation cancelled', 'Partial output was not saved.', 'info');
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to complete the AI provider request.';
        setFailedChat({
          message,
          retryLabel: params.isRegenerate ? 'Retry Regenerate' : 'Retry',
          payload: params,
        });
        pushToast('AI request failed', message, 'error');
      } finally {
        abortControllerRef.current = null;
        setIsGenerating(false);
        setStreamingDraft('');
        setStreamingMeta(null);
        setPendingUserPrompt(null);
      }
    },
    [
      applyServerConversation,
      isGenerating,
      pushToast,
      settings.streamResponses,
      settings.temperature,
    ],
  );

  const handleSendMessage = useCallback(
    (content: string, _attachments: string[]) => {
      if (isGenerating) return;
      const model =
        playgroundModels.find((m) => m.id === selectedModelId) || playgroundModels[0];
      if (!model) {
        const msg =
          providersError ||
          'No configured AI provider model is available. Add a provider with an API key first.';
        setFailedChat({
          message: msg,
          retryLabel: 'Retry',
          payload: {
            conversationId: activeConversationId,
            providerId: '',
            modelId: '',
            message: content,
            isRegenerate: false,
          },
        });
        pushToast('Cannot send message', msg, 'error');
        return;
      }
      void runChatRequest({
        conversationId: activeConversationId,
        providerId: model.providerId,
        modelId: model.modelId,
        message: content,
        isRegenerate: false,
      });
    },
    [activeConversationId, isGenerating, playgroundModels, providersError, pushToast, runChatRequest, selectedModelId],
  );

  const handleCancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleRetryFailed = useCallback(() => {
    if (!failedChat || isGenerating) return;
    const { payload } = failedChat;
    if (!payload.providerId || !payload.modelId) {
      const model =
        playgroundModels.find((m) => m.id === selectedModelId) || playgroundModels[0];
      if (!model) return;
      void runChatRequest({
        ...payload,
        providerId: model.providerId,
        modelId: model.modelId,
      });
      return;
    }
    void runChatRequest(payload);
  }, [failedChat, isGenerating, playgroundModels, runChatRequest, selectedModelId]);

  const handleRegenerateLast = useCallback(() => {
    if (!activeConversationId || isGenerating) return;
    const model =
      playgroundModels.find((m) => m.id === selectedModelId) || playgroundModels[0];
    if (!model) return;
    void runChatRequest({
      conversationId: activeConversationId,
      providerId: model.providerId,
      modelId: model.modelId,
      isRegenerate: true,
    });
  }, [activeConversationId, isGenerating, playgroundModels, runChatRequest, selectedModelId]);

  const handleRenameConversation = useCallback(
    async (id: string, title: string) => {
      try {
        const { conversation: updated } = await renameConversation(id, title);
        setConversations((prev) =>
          prev.map((c) => (c.id === updated.id ? { ...c, ...updated, messages: c.messages } : c)),
        );
        setTableConversations((prev) =>
          prev.map((c) => (c.id === updated.id ? { ...c, ...updated, messages: c.messages } : c)),
        );
        pushToast('Conversation renamed', `Updated title to "${updated.title}".`, 'info');
      } catch (err) {
        pushToast(
          'Could not rename conversation',
          err instanceof Error ? err.message : 'Backend request failed.',
          'error',
        );
      }
    },
    [pushToast],
  );

  const handleSaveKnowledge = useCallback(
    (entry: KnowledgeEntry) => {
      setKnowledgeEntries((prev) => {
        const exists = prev.some((e) => e.id === entry.id);
        return exists ? prev.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...prev];
      });
      pushToast('Knowledge base updated', `"${entry.title}" has been saved.`);
    },
    [pushToast],
  );

  const handleSaveModel = useCallback(
    async (payload: ModelWritePayload, editingId?: string) => {
      const { model: saved } = editingId
        ? await updateModel(editingId, payload)
        : await createModel(payload);
      setModelsError(null);
      setModels((prev) => {
        const exists = prev.some((m) => m.id === saved.id);
        return exists ? prev.map((m) => (m.id === saved.id ? saved : m)) : [saved, ...prev];
      });
      void loadProviders();
      pushToast(
        editingId ? 'Model updated' : 'Model registered',
        `${saved.name} (${saved.modelId}) saved. Catalog access remains ${saved.accessStatus || 'unverified'} until verified.`,
      );
      setEditingModel(null);
    },
    [loadProviders, pushToast],
  );

  const handleSyncModels = useCallback(
    async (providerId?: string) => {
      if (modelsSyncing) return;
      setModelsSyncing(true);
      try {
        const result = await syncModels(providerId);
        await Promise.all([loadModels(), loadProviders()]);
        const unsupported = result.results.filter((r) => !r.supported);
        const failed = result.results.filter((r) => r.supported && !r.ok);
        if (result.results.length === 0) {
          pushToast('No providers to sync', 'Add a provider before syncing models.', 'info');
        } else if (failed.length === result.results.length) {
          pushToast(
            'Model sync failed',
            failed.map((r) => `${r.providerName}: ${r.message}`).join(' • '),
            'error',
          );
        } else if (unsupported.length > 0 || failed.length > 0) {
          const notes = [
            `Added ${result.summary.totalAdded}, updated ${result.summary.totalUpdated}.`,
            unsupported.length > 0
              ? `Discovery unsupported: ${unsupported.map((r) => r.providerName).join(', ')}.`
              : '',
            failed.length > 0 ? `Failed: ${failed.map((r) => r.providerName).join(', ')}.` : '',
          ]
            .filter(Boolean)
            .join(' ');
          pushToast('Model sync completed with notes', notes, 'info');
        } else {
          pushToast(
            'Models synced',
            `Checked ${result.summary.providersChecked} provider(s): ${result.summary.totalAdded} added, ${result.summary.totalUpdated} updated. Access stays unverified until tested.`,
          );
        }
      } catch (err) {
        pushToast(
          'Model sync failed',
          err instanceof Error ? err.message : 'Unable to sync models from the backend.',
          'error',
        );
      } finally {
        setModelsSyncing(false);
      }
    },
    [loadModels, loadProviders, modelsSyncing, pushToast],
  );

  const handleSetDefaultModel = useCallback(
    async (model: AIModel) => {
      try {
        const { model: updated } = await updateModel(model.id, { isDefault: true });
        setSettings((prev) => ({
          ...prev,
          defaultProviderId: updated.providerId,
          defaultModelId: updated.modelId,
        }));
        setSelectedModelId(`${updated.providerId}::${updated.modelId}`);
        await Promise.all([loadModels(), loadProviders()]);
        pushToast('Default model updated', `${updated.name} is now your workspace default.`);
      } catch (err) {
        pushToast(
          'Could not set default model',
          err instanceof Error ? err.message : 'Backend request failed.',
          'error',
        );
      }
    },
    [loadModels, loadProviders, pushToast],
  );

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
              onSelectConversation={(id) => void handleSelectConversation(id)}
              onNewConversation={() => {
                setActiveConversationId(null);
                setFailedChat(null);
              }}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={(conv) =>
                setPendingDelete({ kind: 'conversation', item: conv })
              }
              models={playgroundModels}
              providers={backendProvidersLoaded ? providers : []}
              selectedModelId={selectedModelId}
              onSelectModel={setSelectedModelId}
              onSendMessage={handleSendMessage}
              onCancelGeneration={handleCancelGeneration}
              onRegenerateLast={handleRegenerateLast}
              isGenerating={isGenerating}
              streamingDraft={streamingDraft}
              streamingMeta={streamingMeta}
              pendingUserPrompt={pendingUserPrompt}
              conversationsLoading={conversationsLoading}
              backendError={providersError || conversationsError}
              onRetryLoad={() => {
                void loadProviders();
                void loadConversations();
              }}
              failedChat={
                failedChat
                  ? { message: failedChat.message, retryLabel: failedChat.retryLabel }
                  : null
              }
              onRetryFailed={handleRetryFailed}
              onDismissFailed={() => setFailedChat(null)}
              showCodeLineNumbers={settings.showCodeLineNumbers}
            />
          )}

          {activeRoute === 'providers' && (
            <ProvidersView
              providers={providers}
              isLoading={providersLoading}
              backendError={providersError}
              onRetryLoad={() => void loadProviders()}
              onAddProvider={() => {
                setEditingProvider(null);
                setProviderModalOpen(true);
              }}
              onEditProvider={(provider) => {
                setEditingProvider(provider);
                setProviderModalOpen(true);
              }}
              onDeleteProvider={(provider) =>
                setPendingDelete({ kind: 'provider', item: provider })
              }
              onInspectProvider={(provider) => setInspectedProviderId(provider.id)}
              onRetestProvider={(provider) => void handleRetestProvider(provider)}
              onSetDefaultProvider={(provider) => void handleSetDefaultProvider(provider)}
            />
          )}

          {activeRoute === 'models' && (
            <ModelLibraryView
              models={models}
              providers={backendProvidersLoaded ? providers : []}
              defaultModelId={settings.defaultModelId}
              isLoading={modelsLoading}
              isSyncing={modelsSyncing}
              backendError={modelsError}
              onRetryLoad={() => void loadModels()}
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
              onSetDefaultModel={(model) => void handleSetDefaultModel(model)}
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
              providers={backendProvidersLoaded ? providers : []}
              availableModels={tableAvailableModels}
              pagination={tablePagination}
              isLoading={tableLoading}
              backendError={tableError}
              onQueryChange={handleConversationQueryChange}
              onRetryLoad={() => void loadFilteredConversations(lastConvQueryRef.current)}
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
                pushToast('Preferences saved', 'Your workspace settings are updated for this session.')
              }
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

      {/* Custom Provider Add/Edit Modal */}
      <ProviderFormModal
        open={providerModalOpen}
        editingProvider={editingProvider}
        onClose={() => {
          setProviderModalOpen(false);
          setEditingProvider(null);
        }}
        onSave={handleSaveProvider}
        autoTestOnSave={settings.autoTestOnSave}
      />

      {/* Provider Details Drawer */}
      <ProviderDetailsDrawer
        provider={inspectedProvider}
        onClose={() => setInspectedProviderId(null)}
        onEdit={(provider) => {
          setInspectedProviderId(null);
          setEditingProvider(provider);
          setProviderModalOpen(true);
        }}
        onDelete={(provider) => setPendingDelete({ kind: 'provider', item: provider })}
        onRetest={(provider) => void handleRetestProvider(provider)}
        onSetDefault={(provider) => void handleSetDefaultProvider(provider)}
      />

      {/* Model Registration / Metadata Modal */}
      <ModelFormModal
        open={modelModalOpen}
        editingModel={editingModel}
        providers={backendProvidersLoaded ? providers : []}
        onClose={() => {
          setModelModalOpen(false);
          setEditingModel(null);
        }}
        onSave={handleSaveModel}
      />

      {/* Delete Confirmation Dialog */}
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
            ? 'This will remove the configured endpoint and its catalog entries from the backend.'
            : pendingDelete?.kind === 'model'
              ? `"${pendingDelete.item.modelId}" will be removed from the model library and its provider's configured list.`
              : pendingDelete?.kind === 'conversation'
                ? `"${pendingDelete.item.title}" will be permanently removed from your session history.`
                : pendingDelete?.kind === 'knowledge'
                  ? `"${pendingDelete.item.title}" will be removed from the Knowledge Base.`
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

      {/* Toast Notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
