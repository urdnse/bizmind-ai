import type {
  AIModel,
  AIProvider,
  ApiFormat,
  BuiltInFreeAIStatus,
  ModelCapability,
  ProviderType,
  TokenUsage,
} from '../types/bizmind';

/**
 * Typed HTTP client connecting the BizMind AI React frontend to the
 * stateless Python Flask API hosted on Vercel (/api/*).
 *
 * No user data or BYOK credentials are persisted server-side.
 * Every request sends the information needed to execute independently.
 */

export interface BackendHealthResponse {
  status: 'ok' | 'error';
  service: string;
  architecture: string;
  database: null;
  storage: string;
  environment: string;
  pythonVersion: string;
  builtInFreeAI: BuiltInFreeAIStatus;
}

export interface PublicConfigResponse {
  service: string;
  architecture: string;
  storageMode: string;
  requiresAuth: boolean;
  builtInFreeAI: BuiltInFreeAIStatus;
  supportedProviders: Array<{ type: ProviderType; category: string }>;
  supportedApiFormats: ApiFormat[];
  limits: {
    maxPayloadBytes: number;
    maxMessageChars: number;
    maxContextChars: number;
    maxContextMessages: number;
    maxKnowledgeContextChars: number;
  };
}

export interface StatelessProviderConfig {
  name?: string;
  type: ProviderType;
  apiFormat: ApiFormat;
  baseUrl: string;
  apiKey: string;
  organizationId?: string;
  customHeaders?: string;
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
  provider?: StatelessProviderConfig;
  type?: ProviderType;
  apiFormat?: ApiFormat;
  baseUrl?: string;
  apiKey?: string;
  modelId: string;
  organizationId?: string;
  customHeaders?: string;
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

export interface ModelWritePayload {
  providerId?: string;
  modelId?: string;
  name?: string;
  category?: AIModel['category'];
  description?: string;
  contextWindowTokens?: number | null;
  capabilities?: ModelCapability[];
  inputPricePer1M?: number | null;
  outputPricePer1M?: number | null;
  speedTier?: 'Instant' | 'Fast' | 'Deep';
  availability?: 'Available' | 'Limited' | 'Offline';
  isDefault?: boolean;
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
}

export interface DiscoveredModelResponse {
  ok: boolean;
  supported: boolean;
  statusCode: number | null;
  message: string;
  checkedAt: string;
  models: Array<{
    modelId: string;
    name: string;
    description: string;
    contextWindowTokens: number | null;
    capabilities: ModelCapability[];
    inputPricePer1M: number | null;
    outputPricePer1M: number | null;
  }>;
}

export interface ChatRequestPayload {
  useBuiltInFreeAI?: boolean;
  provider?: StatelessProviderConfig;
  modelId?: string;
  message?: string;
  messages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  systemInstruction?: string;
  knowledgeContext?: string;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  regenerate?: boolean;
  requestId?: string;
}

export interface ChatCompletionResponse {
  content: string;
  role: 'assistant';
  providerName: string;
  providerType: string;
  modelId: string;
  usage: TokenUsage | null;
  latencyMs: number | null;
  usedBuiltInFreeAI: boolean;
  requestId: string | null;
}

export interface ChatStreamMeta {
  providerName: string;
  providerType: string;
  modelId: string;
  modelName?: string;
  supportsStreaming: boolean;
  usedBuiltInFreeAI: boolean;
  requestId: string | null;
}

export interface ChatStreamStatus {
  phase: 'retrying' | 'responding' | string;
  message: string;
  attempt?: number;
  maxAttempts?: number;
  statusCode?: number;
  retryDelaySeconds?: number;
}

export interface ChatStreamHandlers {
  onMeta?: (meta: ChatStreamMeta) => void;
  onStatus?: (status: ChatStreamStatus) => void;
  onDelta?: (text: string) => void;
}

export interface KnowledgeSearchMatch {
  id: string;
  entryId: string;
  title: string;
  category: string;
  text: string;
  score: number;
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

const API_BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function toStatelessProviderConfig(provider: AIProvider): StatelessProviderConfig {
  return {
    name: provider.name,
    type: provider.type,
    apiFormat: provider.apiFormat,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    organizationId: provider.organizationId,
    customHeaders: provider.customHeaders,
  };
}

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
      const obj =
        isJson && payload && typeof payload === 'object'
          ? (payload as Record<string, unknown>)
          : null;
      const message =
        obj && 'error' in obj
          ? String(obj.error)
          : response.status === 502 || response.status === 504
            ? 'API service is temporarily unreachable. Please retry.'
            : `Request failed (${response.status})`;
      const fieldErrors =
        obj && obj.fieldErrors && typeof obj.fieldErrors === 'object'
          ? (obj.fieldErrors as Record<string, string>)
          : undefined;
      throw new ApiError(message, response.status, fieldErrors);
    }

    if (!isJson) {
      throw new ApiError(
        'API endpoint did not return JSON. Verify backend routing is configured.',
        response.status || 502,
      );
    }

    return payload as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Request timed out waiting for the API.', 504);
    }
    throw new ApiError(
      'Unable to reach the BizMind AI API. Check your connection or local dev server.',
      503,
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function checkBackendHealth(): Promise<BackendHealthResponse> {
  return apiRequest<BackendHealthResponse>('/api/health', { method: 'GET' }, 5000);
}

export function getPublicConfig(): Promise<PublicConfigResponse> {
  return apiRequest<PublicConfigResponse>('/api/config/public', { method: 'GET' }, 8000);
}

export function getPublicModels(): Promise<{
  models: AIModel[];
  builtInFreeAI: BuiltInFreeAIStatus;
}> {
  return apiRequest('/api/models', { method: 'GET' }, 8000);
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

export function discoverProviderModels(
  provider: StatelessProviderConfig,
): Promise<DiscoveredModelResponse> {
  return apiRequest<DiscoveredModelResponse>(
    '/api/models/discover',
    {
      method: 'POST',
      body: JSON.stringify({ provider }),
    },
    25000,
  );
}

export function searchKnowledgeApi(
  query: string,
  chunks: Array<{ id: string; entryId: string; title: string; category: string; text: string }>,
  topK = 5,
): Promise<{ query: string; matches: KnowledgeSearchMatch[] }> {
  return apiRequest(
    '/api/knowledge/search',
    {
      method: 'POST',
      body: JSON.stringify({ query, chunks, topK }),
    },
    10000,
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
            ? 'API service is temporarily unreachable. Please retry.'
            : `Request failed (${response.status})`;
      throw new ApiError(msg, response.status);
    }
    if (!isJson) {
      throw new ApiError('API endpoint did not return JSON.', response.status || 502);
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
      'Unable to reach the BizMind AI API. Check your connection or local dev server.',
      503,
    );
  } finally {
    window.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function sendChatMessage(
  payload: ChatRequestPayload,
  signal?: AbortSignal,
): Promise<ChatCompletionResponse> {
  return apiRequestWithSignal<ChatCompletionResponse>(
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
  payload: ChatRequestPayload,
  signal?: AbortSignal,
): Promise<ChatCompletionResponse> {
  return apiRequestWithSignal<ChatCompletionResponse>(
    '/api/chat/regenerate',
    {
      method: 'POST',
      body: JSON.stringify({ ...payload, stream: false, regenerate: true }),
    },
    signal,
    65000,
  );
}

export async function streamChatMessage(
  path: '/api/chat/send' | '/api/chat/stream' | '/api/chat/regenerate',
  payload: ChatRequestPayload,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<ChatCompletionResponse> {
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
      'Unable to reach the BizMind AI API. Check your connection or local dev server.',
      503,
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!response.ok) {
    let message =
      response.status === 502 || response.status === 504
        ? 'API service is temporarily unreachable. Please retry.'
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
    throw new ApiError('API did not return a valid Server-Sent Events stream.', 502);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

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
    } else if (eventName === 'status') {
      handlers.onStatus?.(parsed as unknown as ChatStreamStatus);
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
      return parsed as unknown as ChatCompletionResponse;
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
        // The first done event completes the turn, even if the server keeps HTTP open.
        const completion = processBlock(block);
        if (completion) return completion;
      }
    }
    const completion = processBlock(buffer + decoder.decode());
    if (completion) return completion;
    throw new ApiError(
      'Streaming connection closed before completion. Partial response was discarded.',
      502,
    );
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
