import type {
  AIModel,
  AIProvider,
  AppSettings,
  Conversation,
  KnowledgeChunk,
  KnowledgeEntry,
  SessionUsageEvent,
} from '../types/bizmind';
import { DEFAULT_SETTINGS, INITIAL_KNOWLEDGE } from '../data/mockData';
import { buildKnowledgeChunks } from './knowledgeEngine';

/**
 * Centralized, schema-versioned browser sessionStorage layer.
 *
 * SECURITY NOTICE:
 * - Uses window.sessionStorage exclusively (never localStorage, IndexedDB, or cookies).
 * - sessionStorage is NOT a secure vault: credentials stored here are accessible to
 *   JavaScript running on the same origin.
 * - Normal browser behavior clears sessionStorage when the tab/window closes, though
 *   browser session-restore features may preserve it in some circumstances.
 */

export const SESSION_STORAGE_KEY = 'bizmind_ai_session_v1';
export const SESSION_SCHEMA_VERSION = 1;
const MAX_STORED_BYTES = 4 * 1024 * 1024; // ~4 MB safety margin

export interface SessionState {
  version: number;
  providers: AIProvider[];
  models: AIModel[];
  conversations: Conversation[];
  activeConversationId: string | null;
  selectedProviderId: string;
  selectedModelId: string;
  knowledgeEntries: KnowledgeEntry[];
  knowledgeChunks: KnowledgeChunk[];
  settings: AppSettings;
  usageEvents: SessionUsageEvent[];
}

export function createDefaultSessionState(): SessionState {
  const knowledgeEntries = INITIAL_KNOWLEDGE.map((entry) => ({ ...entry }));
  return {
    version: SESSION_SCHEMA_VERSION,
    providers: [],
    models: [],
    conversations: [],
    activeConversationId: null,
    selectedProviderId: '',
    selectedModelId: '',
    knowledgeEntries,
    knowledgeChunks: buildKnowledgeChunks(knowledgeEntries),
    settings: { ...DEFAULT_SETTINGS },
    usageEvents: [],
  };
}

function getStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    return window.sessionStorage;
  }
  return null;
}

export function loadSessionState(storage?: Storage): SessionState {
  const store = getStorage(storage);
  if (!store) return createDefaultSessionState();

  try {
    const raw = store.getItem(SESSION_STORAGE_KEY);
    if (!raw) return createDefaultSessionState();

    const parsed = JSON.parse(raw) as Partial<SessionState> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== SESSION_SCHEMA_VERSION
    ) {
      return createDefaultSessionState();
    }

    const knowledgeEntries = Array.isArray(parsed.knowledgeEntries)
      ? parsed.knowledgeEntries
      : INITIAL_KNOWLEDGE;

    return {
      version: SESSION_SCHEMA_VERSION,
      providers: Array.isArray(parsed.providers) ? parsed.providers : [],
      models: Array.isArray(parsed.models) ? parsed.models : [],
      conversations: Array.isArray(parsed.conversations)
        ? parsed.conversations.map((c) => ({
            ...c,
            messages: Array.isArray(c.messages) ? c.messages : [],
          }))
        : [],
      activeConversationId:
        typeof parsed.activeConversationId === 'string'
          ? parsed.activeConversationId
          : null,
      selectedProviderId:
        typeof parsed.selectedProviderId === 'string'
          ? parsed.selectedProviderId
          : '',
      selectedModelId:
        typeof parsed.selectedModelId === 'string' ? parsed.selectedModelId : '',
      knowledgeEntries,
      knowledgeChunks: Array.isArray(parsed.knowledgeChunks)
        ? parsed.knowledgeChunks
        : buildKnowledgeChunks(knowledgeEntries),
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings && typeof parsed.settings === 'object'
          ? parsed.settings
          : {}),
      },
      usageEvents: Array.isArray(parsed.usageEvents) ? parsed.usageEvents : [],
    };
  } catch {
    // Handle corrupted or unreadable sessionStorage safely without crashing.
    return createDefaultSessionState();
  }
}

export function saveSessionState(
  state: SessionState,
  storage?: Storage,
): { ok: boolean; error?: string } {
  const store = getStorage(storage);
  if (!store) return { ok: false, error: 'sessionStorage is unavailable.' };

  try {
    const serialized = JSON.stringify({
      ...state,
      version: SESSION_SCHEMA_VERSION,
    });
    if (serialized.length > MAX_STORED_BYTES) {
      return {
        ok: false,
        error:
          'Session data is too large for browser sessionStorage. Remove large Knowledge Base files or old conversations.',
      };
    }
    store.setItem(SESSION_STORAGE_KEY, serialized);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'Browser sessionStorage quota exceeded. Large items remain in memory for this tab only.',
    };
  }
}

export function resetSessionState(storage?: Storage): SessionState {
  const store = getStorage(storage);
  if (store) {
    try {
      store.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore removal errors in restricted storage environments.
    }
  }
  return createDefaultSessionState();
}

export function computeSessionAnalytics(usageEvents: SessionUsageEvent[]) {
  const totalRequests = usageEvents.length;
  const chatRequests = usageEvents.filter((e) => e.requestType === 'chat').length;
  const successful = usageEvents.filter((e) => e.status === 'success').length;
  const failed = usageEvents.filter((e) => e.status === 'error').length;
  const latencies = usageEvents
    .map((e) => e.latencyMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0);
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
      : null;
  const totalTokens = usageEvents.reduce(
    (acc, e) => acc + (typeof e.totalTokens === 'number' ? e.totalTokens : 0),
    0,
  );
  return {
    totalRequests,
    chatRequests,
    successful,
    failed,
    successRate: totalRequests > 0 ? Math.round((successful / totalRequests) * 100) : null,
    avgLatencyMs,
    totalTokens,
  };
}
