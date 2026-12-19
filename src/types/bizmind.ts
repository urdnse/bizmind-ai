export type AppMode = 'landing' | 'dashboard';

export type DashboardRoute =
  | 'overview'
  | 'playground'
  | 'conversations'
  | 'knowledge'
  | 'providers'
  | 'models'
  | 'analytics'
  | 'settings'
  | 'support';

export type ConnectionStatus = 'connected' | 'testing' | 'failed' | 'not_configured';

export type ProviderType =
  | 'google-gemini'
  | 'openai'
  | 'groq'
  | 'openrouter'
  | 'together-ai'
  | 'custom-openai';

export type ApiFormat = 'openai-compatible' | 'gemini-native' | 'anthropic-compatible' | 'custom-rest';

export type ModelCategory =
  | 'General Purpose'
  | 'Reasoning'
  | 'Coding'
  | 'Fast Response'
  | 'Custom Models';

export interface AIProvider {
  id: string;
  name: string;
  type: ProviderType;
  category: string;
  apiFormat: ApiFormat;
  baseUrl: string;
  apiKey: string;
  hasApiKey?: boolean;
  defaultModelId: string;
  configuredModels: string[];
  organizationId?: string;
  customHeaders?: string;
  status: ConnectionStatus;
  lastTested: string;
  lastUsed: string;
  latencyLabel: string;
  monthlyRequests: number;
  isCustom?: boolean;
  isDefault?: boolean;
  notes?: string;
}

export type ModelCapability =
  | 'text_generation'
  | 'streaming'
  | 'vision'
  | 'function_calling'
  | 'embeddings'
  | 'image_generation';

export type ModelAccessStatus = 'verified' | 'unverified' | 'denied' | 'not_found';

export interface AIModel {
  id: string;
  name: string;
  modelId: string;
  providerId: string;
  providerName: string;
  category: ModelCategory;
  contextWindow: string;
  contextWindowTokens?: number | null;
  capabilities?: ModelCapability[];
  inputPricePer1M?: number | null;
  outputPricePer1M?: number | null;
  catalogStatus?: string;
  accessStatus?: ModelAccessStatus;
  source?: string;
  availability: 'Available' | 'Limited' | 'Offline';
  description: string;
  speedTier: 'Instant' | 'Fast' | 'Deep';
  isDefault?: boolean;
  lastSyncedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  providerId?: string | null;
  providerName?: string;
  modelId?: string | null;
  modelName?: string;
  attachments?: string[];
  usage?: TokenUsage | null;
  latencyMs?: number | null;
  status?: string;
}

export interface Conversation {
  id: string;
  title: string;
  providerId: string;
  providerName: string;
  modelId: string;
  modelName: string;
  createdAt?: string;
  updatedAt: string;
  messageCount: number;
  preview: string;
  sentimentLabel?: string | null;
  messages: ChatMessage[];
}

export type KnowledgeCategory =
  | 'Company Profile'
  | 'Services & Products'
  | 'FAQs'
  | 'Policies'
  | 'Contact Information';

export interface KnowledgeEntry {
  id: string;
  title: string;
  category: KnowledgeCategory;
  summary: string;
  content: string;
  updatedAt: string;
  sourceType: 'Document' | 'Structured Note' | 'Uploaded File';
  fileSize?: string;
}

export interface KnowledgeChunk {
  id: string;
  entryId: string;
  title: string;
  category: KnowledgeCategory;
  text: string;
}

export interface SessionUsageEvent {
  id: string;
  providerId: string;
  providerName: string;
  modelId: string;
  requestType: 'chat' | 'test' | 'discover';
  status: 'success' | 'error';
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  timestamp: string;
}

export interface BuiltInFreeAIStatus {
  available: boolean;
  provider: string | null;
  model: string | null;
  apiFormat: string | null;
}

export interface ToastNotice {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'error' | 'info';
}

export interface AppSettings {
  theme: 'dark' | 'light';
  workspaceName: string;
  userName: string;
  userRole: string;
  userEmail: string;
  defaultProviderId: string;
  defaultModelId: string;
  streamResponses: boolean;
  includeKnowledgeContext: boolean;
  showCodeLineNumbers: boolean;
  temperature: number;
  responseLength: 'Concise' | 'Balanced' | 'Detailed';
  saveChatHistory: boolean;
  maskKeysInExports: boolean;
  autoTestOnSave: boolean;
}
