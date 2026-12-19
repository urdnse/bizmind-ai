import type {
  AIModel,
  AIProvider,
  ApiFormat,
  ChatMessage,
  Conversation,
  ModelCapability,
  ModelCategory,
  ProviderType,
  TokenUsage,
} from '../types/bizmind';

/**
 * Typed HTTP client connecting the BizMind AI React frontend to the
 * Python Flask backend (/backend). Requests use relative /api/* paths
 * so Vite's dev proxy or a reverse proxy handles routing seamlessly.
 */

export interface BackendHealthResponse {
  status: 'ok' | 'error';
  service: string;
  phase: string;
  environment: string;
  pythonVersion: string;
  encryptionConfigured: boolean;
}

export interface DatabaseHealthResponse {
  status: 'ok' | 'error';
  database: string;
  counts?: {
    providers: number;
    models: number;
    conversations: number;
    messages: number;
    knowledgeEntries: number;
    usageEvents: number;
  };
}

export interface ProviderPayload {
  name: string;
  type: ProviderType;
  category?: string;
  apiFormat: ApiFormat;
  baseUrl: string;
  apiKey?: string;
  clearApiKey?: boolean;
  defaultModelId: string;
  configuredModels?: string[];
  organizationId?: string;
  customHeaders?: string;
  notes?: string;
  isCustom?: boolean;
  isDefault?: boolean;
}

export interface ProviderTestPayload {
  providerId?: string;
  type?: ProviderType;
  apiFormat?: ApiFormat;
  baseUrl?: string;
  apiKey?: string;
  modelId?: string;
  organizationId?: string;
  customHeaders?: string;
}

export interface ProviderTestResponse {
  connected: boolean;
  status: 'connected' | 'failed';
  statusCode: number | null;
  latencyMs: number | null;
  latencyLabel: string;
  message: string;
  modelFound: boolean | null;
  checkedAt: string;
  protocol: string;
  provider?: AIProvider;
}

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 20000,
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const payload = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      const obj = isJson && payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
      const message =
        obj && 'error' in obj
          ? String(obj.error)
          : response.status === 502 || response.status === 504
            ? 'Backend service is unreachable. Start the Python Flask server on port 5000 and retry.'
            : `Request failed (${response.status})`;
      const fieldErrors =
        obj && obj.fieldErrors && typeof obj.fieldErrors === 'object'
          ? (obj.fieldErrors as Record<string, string>)
          : undefined;
      throw new ApiError(message, response.status, fieldErrors);
    }

    if (!isJson) {
      throw new ApiError(
        'Backend API did not return JSON. Start the Python Flask server on http://127.0.0.1:5000 and retry.',
        response.status || 502,
      );
    }

    return payload as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Request timed out while waiting for the backend server.', 504);
    }
    throw new ApiError(
      'Unable to reach the Python Flask backend. Ensure it is running on http://127.0.0.1:5000.',
      503,
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function checkBackendHealth(): Promise<BackendHealthResponse> {
  return apiRequest<BackendHealthResponse>('/api/health', { method: 'GET' }, 5000);
}

export function checkDatabaseHealth(): Promise<DatabaseHealthResponse> {
  return apiRequest<DatabaseHealthResponse>('/api/health/db', { method: 'GET' }, 5000);
}

export function listProviders(): Promise<{ providers: AIProvider[] }> {
  return apiRequest<{ providers: AIProvider[] }>('/api/providers', { method: 'GET' }, 10000);
}

export function getProvider(id: string): Promise<{ provider: AIProvider }> {
  return apiRequest<{ provider: AIProvider }>(`/api/providers/${encodeURIComponent(id)}`, {
    method: 'GET',
  });
}

export function createProvider(payload: ProviderPayload): Promise<{ provider: AIProvider }> {
  return apiRequest<{ provider: AIProvider }>('/api/providers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateProvider(
  id: string,
  payload: ProviderPayload,
): Promise<{ provider: AIProvider }> {
  return apiRequest<{ provider: AIProvider }>(`/api/providers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteProvider(
  id: string,
): Promise<{ deleted: boolean; id: string; name: string }> {
  return apiRequest<{ deleted: boolean; id: string; name: string }>(
    `/api/providers/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export function testProviderConnection(
  payload: ProviderTestPayload,
): Promise<ProviderTestResponse> {
  return apiRequest<ProviderTestResponse>(
    '/api/providers/test',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    25000,
  );
}

export function setDefaultProvider(id: string): Promise<{ provider: AIProvider }> {
  return apiRequest<{ provider: AIProvider }>(
    `/api/providers/${encodeURIComponent(id)}/default`,
    { method: 'PATCH' },
  );
}

// --- Phase 3: Conversations & Real AI Chat ---

export interface ChatSendPayload {
  conversationId?: string | null;
  providerId: string;
  modelId: string;
  message?: string;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  regenerate?: boolean;
}

export interface ChatSendResponse {
  conversation: Conversation;
  userMessage: ChatMessage | null;
  assistantMessage: ChatMessage;
  usage: TokenUsage | null;
  latencyMs: number | null;
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
}

export interface ChatStreamMeta {
  conversationId: string | null;
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
  supportsStreaming: boolean;
  isRegenerate: boolean;
}

export interface ChatStreamHandlers {
  onMeta?: (meta: ChatStreamMeta) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: {
    conversation: Conversation;
    userMessage: ChatMessage | null;
    assistantMessage: ChatMessage;
    usage: TokenUsage | null;
    latencyMs: number | null;
  }) => void;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ConversationListParams {
  q?: string;
  providerId?: string;
  modelId?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: 'newest' | 'oldest';
  page?: number;
  pageSize?: number;
}

export interface ConversationListResponse {
  conversations: Conversation[];
  pagination?: PaginationMeta;
  sort?: 'newest' | 'oldest';
  availableModels?: string[];
}

export function listConversations(
  params?: ConversationListParams,
): Promise<ConversationListResponse> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.providerId && params.providerId !== 'all') qs.set('providerId', params.providerId);
  if (params?.modelId && params.modelId !== 'all') qs.set('modelId', params.modelId);
  if (params?.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params?.dateTo) qs.set('dateTo', params.dateTo);
  if (params?.sort) qs.set('sort', params.sort);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<ConversationListResponse>(`/api/conversations${suffix}`, { method: 'GET' }, 10000);
}

// --- Phase 4.1: Model Library ---

export interface ModelListParams {
  q?: string;
  providerId?: string;
  category?: ModelCategory | 'All';
  availability?: string;
  page?: number;
  pageSize?: number;
}

export interface ModelListResponse {
  models: AIModel[];
  pagination?: PaginationMeta;
}

export interface ModelWritePayload {
  providerId?: string;
  modelId?: string;
  name?: string;
  category?: ModelCategory;
  description?: string;
  contextWindowTokens?: number | null;
  capabilities?: ModelCapability[];
  inputPricePer1M?: number | null;
  outputPricePer1M?: number | null;
  speedTier?: 'Instant' | 'Fast' | 'Deep';
  availability?: 'Available' | 'Limited' | 'Offline';
  isDefault?: boolean;
}

export interface ModelSyncProviderResult {
  providerId: string;
  providerName: string;
  ok: boolean;
  supported: boolean;
  statusCode?: number | null;
  added: number;
  updated: number;
  totalDiscovered?: number;
  message: string;
  syncedAt?: string;
}

export interface ModelSyncResponse {
  results: ModelSyncProviderResult[];
  summary: {
    providersChecked: number;
    totalAdded: number;
    totalUpdated: number;
  };
}

export function listModels(params?: ModelListParams): Promise<ModelListResponse> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.providerId && params.providerId !== 'all') qs.set('providerId', params.providerId);
  if (params?.category && params.category !== 'All') qs.set('category', params.category);
  if (params?.availability && params.availability !== 'all') {
    qs.set('availability', params.availability);
  }
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<ModelListResponse>(`/api/models${suffix}`, { method: 'GET' }, 10000);
}

export function getModel(id: string): Promise<{ model: AIModel }> {
  return apiRequest<{ model: AIModel }>(`/api/models/${encodeURIComponent(id)}`, { method: 'GET' });
}

export function listProviderModels(providerId: string): Promise<{ providerId: string; models: AIModel[] }> {
  return apiRequest<{ providerId: string; models: AIModel[] }>(
    `/api/providers/${encodeURIComponent(providerId)}/models`,
    { method: 'GET' },
  );
}

export function createModel(payload: ModelWritePayload): Promise<{ model: AIModel }> {
  return apiRequest<{ model: AIModel }>('/api/models', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateModel(id: string, payload: ModelWritePayload): Promise<{ model: AIModel }> {
  return apiRequest<{ model: AIModel }>(`/api/models/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteModel(id: string): Promise<{ deleted: boolean; id: string; name: string }> {
  return apiRequest<{ deleted: boolean; id: string; name: string }>(
    `/api/models/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export function syncModels(providerId?: string): Promise<ModelSyncResponse> {
  return apiRequest<ModelSyncResponse>(
    '/api/models/sync',
    {
      method: 'POST',
      body: JSON.stringify(providerId ? { providerId } : {}),
    },
    30000,
  );
}

export function createConversation(payload: {
  title?: string;
  providerId?: string;
  modelId?: string;
}): Promise<{ conversation: Conversation }> {
  return apiRequest<{ conversation: Conversation }>('/api/conversations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getConversation(id: string): Promise<{ conversation: Conversation }> {
  return apiRequest<{ conversation: Conversation }>(
    `/api/conversations/${encodeURIComponent(id)}`,
    { method: 'GET' },
    10000,
  );
}

export function renameConversation(
  id: string,
  title: string,
): Promise<{ conversation: Conversation }> {
  return apiRequest<{ conversation: Conversation }>(
    `/api/conversations/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    },
  );
}

export function deleteConversation(
  id: string,
): Promise<{ deleted: boolean; id: string; title: string }> {
  return apiRequest<{ deleted: boolean; id: string; title: string }>(
    `/api/conversations/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export function sendChatMessage(
  payload: ChatSendPayload,
  signal?: AbortSignal,
): Promise<ChatSendResponse> {
  return apiRequestWithSignal<ChatSendResponse>(
    '/api/chat/send',
    {
      method: 'POST',
      body: JSON.stringify({ ...payload, stream: false }),
    },
    signal,
    65000,
  );
}

export function regenerateChatMessage(
  payload: Omit<ChatSendPayload, 'message' | 'regenerate'>,
  signal?: AbortSignal,
): Promise<ChatSendResponse> {
  return apiRequestWithSignal<ChatSendResponse>(
    '/api/chat/regenerate',
    {
      method: 'POST',
      body: JSON.stringify({ ...payload, stream: false }),
    },
    signal,
    65000,
  );
}

async function apiRequestWithSignal<T>(
  path: string,
  options: RequestInit,
  externalSignal?: AbortSignal,
  timeoutMs = 65000,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timeoutId);
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const body = isJson ? await response.json() : await response.text();
    if (!response.ok) {
      const obj =
        isJson && body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
      const msg =
        obj && 'error' in obj
          ? String(obj.error)
          : response.status === 502 || response.status === 504
            ? 'Backend service is unreachable. Start the Python Flask server on port 5000 and retry.'
            : `Request failed (${response.status})`;
      throw new ApiError(msg, response.status);
    }
    if (!isJson) {
      throw new ApiError(
        'Backend API did not return JSON. Start the Python Flask server on http://127.0.0.1:5000 and retry.',
        response.status || 502,
      );
    }
    return body as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new ApiError('Request timed out waiting for the AI provider response.', 504);
      }
      throw err;
    }
    throw new ApiError(
      'Unable to reach the Python Flask backend. Ensure it is running on http://127.0.0.1:5000.',
      503,
    );
  } finally {
    window.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function streamChatMessage(
  path: '/api/chat/send' | '/api/chat/stream' | '/api/chat/regenerate',
  payload: ChatSendPayload,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ ...payload, stream: true }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      'Unable to reach the Python Flask backend. Ensure it is running on http://127.0.0.1:5000.',
      503,
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!response.ok) {
    let message =
      response.status === 502 || response.status === 504
        ? 'Backend service is unreachable. Start the Python Flask server on port 5000 and retry.'
        : `Request failed (${response.status})`;
    if (contentType.includes('application/json')) {
      try {
        const errBody = (await response.json()) as Record<string, unknown>;
        if (errBody && typeof errBody.error === 'string' && errBody.error.trim()) {
          message = errBody.error;
        }
      } catch {
        // Keep generic message.
      }
    }
    throw new ApiError(message, response.status);
  }

  if (!contentType.includes('text/event-stream') || !response.body) {
    throw new ApiError(
      'Backend did not return a live stream. Start the Python Flask server on http://127.0.0.1:5000 and retry.',
      502,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let receivedDone = false;

  const processBlock = (rawBlock: string) => {
    const normalized = rawBlock.replace(/\r\n/g, '\n').trim();
    if (!normalized) return;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of normalized.split('\n')) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
    } catch {
      throw new ApiError('Received malformed stream event from backend.', 502);
    }

    if (eventName === 'meta') {
      handlers.onMeta?.(parsed as unknown as ChatStreamMeta);
    } else if (eventName === 'delta') {
      const text = typeof parsed.text === 'string' ? parsed.text : '';
      if (text) handlers.onDelta?.(text);
    } else if (eventName === 'error') {
      const msg =
        typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error
          : 'Provider stream was interrupted.';
      const status = typeof parsed.statusCode === 'number' ? parsed.statusCode : 502;
      throw new ApiError(msg, status);
    } else if (eventName === 'done') {
      receivedDone = true;
      handlers.onDone?.(
        parsed as unknown as {
          conversation: Conversation;
          userMessage: ChatMessage | null;
          assistantMessage: ChatMessage;
          usage: TokenUsage | null;
          latencyMs: number | null;
        },
      );
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const normalized = buffer.replace(/\r\n/g, '\n');
      const blocks = normalized.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        processBlock(block);
      }
    }
    if (buffer.trim()) {
      processBlock(buffer);
    }
    if (!receivedDone) {
      throw new ApiError(
        'Streaming connection closed before completion. Partial response was discarded.',
        502,
      );
    }
  } finally {
    reader.releaseLock();
  }
}
