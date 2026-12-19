import type {
  AIModel,
  AIProvider,
  ApiFormat,
  Conversation,
  KnowledgeCategory,
  KnowledgeEntry,
  ModelCategory,
  ProviderType,
} from '../types/bizmind';

export interface ProviderFormInput {
  name: string;
  type: ProviderType;
  apiFormat: ApiFormat;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  organizationId?: string;
  customHeaders?: string;
}

export interface ProviderValidationErrors {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  modelId?: string;
  customHeaders?: string;
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed === 'Not configured') {
    return 'Not configured';
  }
  if (trimmed.includes('••••')) {
    return trimmed;
  }
  if (trimmed.length <= 8) {
    return '••••••••';
  }
  const prefix = trimmed.slice(0, 6);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••••••••••${suffix}`;
}

export function parseCustomHeaders(raw?: string): {
  valid: boolean;
  headers: Record<string, string>;
  error?: string;
} {
  if (!raw || !raw.trim()) {
    return { valid: true, headers: {} };
  }
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {
        valid: false,
        headers: {},
        error: 'Custom headers must be a JSON object of key-value strings.',
      };
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!k.trim() || typeof v !== 'string') {
        return {
          valid: false,
          headers: {},
          error: 'Every custom header must map a non-empty key to a string value.',
        };
      }
      headers[k.trim()] = v;
    }
    return { valid: true, headers };
  } catch {
    return {
      valid: false,
      headers: {},
      error: 'Enter valid JSON (for example: {"X-Workspace": "prod"}).',
    };
  }
}

export function validateProviderForm(
  input: ProviderFormInput,
  options: { allowBlankKey?: boolean } = {},
): ProviderValidationErrors {
  const errors: ProviderValidationErrors = {};

  if (!input.name.trim()) {
    errors.name = 'Provider display name is required.';
  } else if (input.name.trim().length < 2) {
    errors.name = 'Display name must be at least 2 characters.';
  }

  const url = input.baseUrl.trim();
  if (!url) {
    errors.baseUrl = 'API base URL / endpoint is required.';
  } else {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        errors.baseUrl = 'Endpoint URL must start with https:// or http://.';
      }
    } catch {
      errors.baseUrl = 'Enter a valid endpoint URL (e.g. https://api.openai.com/v1).';
    }
  }

  const trimmedKey = input.apiKey.trim();
  if (!trimmedKey) {
    if (!options.allowBlankKey) {
      errors.apiKey = 'API key is required.';
    }
  } else if (!trimmedKey.includes('••••') && trimmedKey.length < 6) {
    errors.apiKey = 'API key must be at least 6 characters.';
  }

  if (!input.modelId.trim()) {
    errors.modelId = 'At least one model identifier is required.';
  } else if (/\s/.test(input.modelId.trim())) {
    errors.modelId = 'Model identifier cannot contain spaces.';
  }

  const headerCheck = parseCustomHeaders(input.customHeaders);
  if (!headerCheck.valid) {
    errors.customHeaders = headerCheck.error;
  }

  return errors;
}

export function filterModels(
  models: AIModel[],
  query: string,
  providerFilter: string,
  categoryFilter: ModelCategory | 'All',
): AIModel[] {
  const q = query.trim().toLowerCase();
  return models.filter((model) => {
    if (providerFilter !== 'all' && model.providerId !== providerFilter) return false;
    if (categoryFilter !== 'All' && model.category !== categoryFilter) return false;
    if (!q) return true;
    return (
      model.name.toLowerCase().includes(q) ||
      model.modelId.toLowerCase().includes(q) ||
      model.providerName.toLowerCase().includes(q) ||
      model.category.toLowerCase().includes(q)
    );
  });
}

export function filterConversations(
  conversations: Conversation[],
  query: string,
  providerFilter: string,
): Conversation[] {
  const q = query.trim().toLowerCase();
  return conversations.filter((conv) => {
    if (providerFilter !== 'all' && conv.providerId !== providerFilter) return false;
    if (!q) return true;
    return (
      conv.title.toLowerCase().includes(q) ||
      conv.preview.toLowerCase().includes(q) ||
      conv.modelName.toLowerCase().includes(q) ||
      conv.providerName.toLowerCase().includes(q)
    );
  });
}

export function filterKnowledgeEntries(
  entries: KnowledgeEntry[],
  query: string,
  categoryFilter: KnowledgeCategory | 'All',
): KnowledgeEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (categoryFilter !== 'All' && entry.category !== categoryFilter) return false;
    if (!q) return true;
    return (
      entry.title.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q) ||
      entry.content.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q)
    );
  });
}

export function getProviderUsageDistribution(providers: AIProvider[]) {
  const palette = ['#8B5CF6', '#A78BFA', '#38BDF8', '#6366F1', '#C4B5FD', '#4C1D95'];
  const active = providers.filter((p) => p.monthlyRequests > 0);
  const total = active.reduce((acc, p) => acc + p.monthlyRequests, 0) || 1;
  return active
    .sort((a, b) => b.monthlyRequests - a.monthlyRequests)
    .map((p, idx) => ({
      name: p.name,
      requests: p.monthlyRequests,
      share: Math.round((p.monthlyRequests / total) * 100),
      color: palette[idx % palette.length],
    }));
}

export function formatConversationTitle(prompt: string): string {
  const cleaned = prompt.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'New Conversation';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  const capitalized = words.charAt(0).toUpperCase() + words.slice(1);
  return cleaned.split(' ').length > 6 ? `${capitalized}...` : capitalized;
}

export function buildSimulatedResponse(
  prompt: string,
  modelName: string,
  providerName: string,
  useKnowledgeContext: boolean,
): string {
  const lower = prompt.toLowerCase();
  const contextLine = useKnowledgeContext
    ? '\n\n*Context note: Referenced demonstration workspace knowledge notes (company profile, service catalog, and onboarding policies).* '
    : '';

  if (lower.includes('strategy')) {
    return `Here is a structured business strategy response generated in demonstration mode using **${modelName}** via **${providerName}**:

### 1. Focus Your Primary Growth Lever
Concentrate Q1–Q2 execution on your highest-retention mid-market customer segment rather than spreading sales capacity evenly across segments.

### 2. 90-Day Execution Cadence
- **Weeks 1–4**: Validate pricing clarity and shorten time-to-value during onboarding.
- **Weeks 5–8**: Standardize repeatable discovery playbooks using customer proof metrics.
- **Weeks 9–12**: Review conversion lift and decide whether to expand channel partnerships.

### 3. Executive Tracking Snapshot
\`\`\`json
{
  "objective": "Accelerate qualified pipeline velocity",
  "horizon": "90 days",
  "primaryKpi": "Pilot-to-annual conversion >= 40%",
  "owner": "Operations & Revenue Leadership"
}
\`\`\`${contextLine}`;
  }

  if (lower.includes('feedback') || lower.includes('sentiment')) {
    return `Simulated customer feedback analysis via **${modelName}** (**${providerName}**):

### Recurring Signal Breakdown
1. **Positive Drivers (64%)** — Teams appreciate bringing their own AI endpoints and switching models without migrating history.
2. **Process Friction (25%)** — Admins requested clearer custom header validation hints when connecting private gateways.
3. **Priority Requests (11%)** — Scheduled executive report exports and workspace-level default model policies.

### Recommended Response Plan
- Publish a concise 3-step custom endpoint checklist.
- Prioritize keyboard-friendly prompt drafting and saved templates in the next sprint.${contextLine}`;
  }

  if (lower.includes('marketing')) {
    return `Here is a focused 4-week marketing plan drafted by **${modelName}** (**${providerName}**):

### Campaign Positioning
Lead with tangible control: **one workspace for every AI provider, custom endpoint, and business workflow.**

### Weekly Rollout
- **Week 1**: Launch landing narrative + 90-second product demo showing custom provider setup.
- **Week 2**: Distribute case brief to existing ops leaders and invite partner teams to private demos.
- **Week 3**: Publish side-by-side endpoint setup guides for popular OpenAI-compatible gateways.
- **Week 4**: Measure qualified workspace sign-ups and follow up with onboarding workshops.${contextLine}`;
  }

  if (lower.includes('concept') || lower.includes('explain')) {
    return `Here is a clear executive explanation prepared by **${modelName}** (**${providerName}**):

### What Is an OpenAI-Compatible API Gateway?
Think of it as a **universal power adapter** for AI models. Instead of rewriting your business software every time you switch vendors, every provider speaks the same request/response contract—typically a base URL, bearer key, and model identifier.

\`\`\`text
BizMind Workspace  -->  Base URL + Model ID + Auth Header  -->  Any Compatible AI Model
\`\`\`

### Why It Matters for Business Teams
- Avoids single-vendor lock-in when pricing or speed requirements shift.
- Lets technical teams route sensitive workloads to private self-hosted endpoints.
- Keeps prompt workflows, conversation history, and governance rules unified.${contextLine}`;
  }

  if (lower.includes('operation')) {
    return `Operational improvement plan prepared by **${modelName}** (**${providerName}**):

### Immediate High-Leverage Improvements
1. **Standardize Intake & Routing**: Route fast triage tasks to low-latency models (e.g., Groq or Flash) and reserve deep reasoning models for executive planning.
2. **Centralize Reusable Knowledge**: Keep company FAQs, service descriptions, and policies structured inside the Knowledge Base so teams stop rewriting prompts from scratch.
3. **Establish Monthly Model Reviews**: Compare request volume and conversation outcomes once per month using the Analytics dashboard.${contextLine}`;
  }

  return `Demonstration response generated by **${modelName}** via **${providerName}**:

You asked: *"${prompt.trim()}"*

### Recommended Framework
- **Clarify the outcome**: Define the concrete metric, audience, and deadline before automating the workflow.
- **Pick the right model tier**: Use a fast-response model for iterative drafting and a reasoning model for cross-document analysis.
- **Iterate with context**: Attach structured company notes from your Knowledge Base to improve relevance across repeated business tasks.

Note: This is a frontend-only simulated reply; no external AI API call was executed.${contextLine}`;
}

export function getStatusLabel(status: AIProvider['status']): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'testing':
      return 'Testing';
    case 'failed':
      return 'Connection Failed';
    case 'not_configured':
      return 'Not Configured';
  }
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export interface IncomingFetchedModel {
  modelId: string;
  name?: string;
  description?: string;
  contextWindowTokens?: number | null;
  capabilities?: AIModel['capabilities'];
  inputPricePer1M?: number | null;
  outputPricePer1M?: number | null;
}

export function makePlaygroundModelKey(providerId: string, modelId: string): string {
  return `${providerId}::${modelId}`;
}

export function parsePlaygroundModelKey(
  key: string,
): { providerId: string; modelId: string } | null {
  const sep = key.indexOf('::');
  if (sep <= 0) return null;
  const providerId = key.slice(0, sep);
  const modelId = key.slice(sep + 2);
  if (!providerId || !modelId) return null;
  return { providerId, modelId };
}

export function isModelRegisteredForProvider(
  models: AIModel[],
  providerId: string,
  modelId: string,
): boolean {
  const cleanId = modelId.trim();
  if (!providerId || !cleanId) return false;
  return models.some((m) => m.providerId === providerId && m.modelId === cleanId);
}

export function addModelsToLibrary(
  existingModels: AIModel[],
  provider: Pick<AIProvider, 'id' | 'name' | 'status' | 'isCustom' | 'defaultModelId'>,
  incoming: IncomingFetchedModel[],
  makeIdFn: (prefix: string) => string = (prefix) =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
): { models: AIModel[]; added: number; skipped: number; addedModelIds: string[] } {
  const existingKeys = new Set(existingModels.map((m) => `${m.providerId}::${m.modelId}`));
  const additions: AIModel[] = [];
  const addedModelIds: string[] = [];
  let skipped = 0;

  for (const item of incoming) {
    const cleanModelId = (item.modelId || '').trim();
    if (!cleanModelId) continue;
    const key = makePlaygroundModelKey(provider.id, cleanModelId);
    if (existingKeys.has(key)) {
      skipped += 1;
      continue;
    }
    existingKeys.add(key);
    addedModelIds.push(cleanModelId);
    additions.push({
      id: makeIdFn('mod'),
      name: (item.name || '').trim() || cleanModelId,
      modelId: cleanModelId,
      providerId: provider.id,
      providerName: provider.name,
      category: provider.isCustom ? 'Custom Models' : 'General Purpose',
      contextWindow:
        typeof item.contextWindowTokens === 'number' && item.contextWindowTokens > 0
          ? `${item.contextWindowTokens.toLocaleString()} tokens`
          : 'Unverified',
      contextWindowTokens: item.contextWindowTokens ?? null,
      capabilities: item.capabilities || [],
      inputPricePer1M: item.inputPricePer1M ?? null,
      outputPricePer1M: item.outputPricePer1M ?? null,
      catalogStatus: 'discovered',
      accessStatus: 'unverified',
      source: 'api-discovery',
      availability: provider.status === 'connected' ? 'Available' : 'Limited',
      description: item.description || `Discovered from ${provider.name}.`,
      speedTier: 'Fast',
      isDefault: false,
    });
  }

  return {
    models: [...additions, ...existingModels],
    added: additions.length,
    skipped,
    addedModelIds,
  };
}
