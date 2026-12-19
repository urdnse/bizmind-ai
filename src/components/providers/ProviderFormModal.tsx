import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AIModel,
  AIProvider,
  ApiFormat,
  ConnectionStatus,
  ProviderType,
} from '../../types/bizmind';
import { PROVIDER_PRESETS } from '../../data/mockData';
import {
  ApiError,
  type DiscoveredModelResponse,
  type ProviderPayload,
  discoverProviderModels,
  testProviderConnection,
} from '../../services/api';
import {
  type IncomingFetchedModel,
  type ProviderValidationErrors,
  isModelRegisteredForProvider,
  validateProviderForm,
} from '../../utils/bizmind';

interface ProviderFormModalProps {
  open: boolean;
  editingProvider: AIProvider | null;
  registeredModels?: AIModel[];
  onAddModels?: (providerId: string, models: IncomingFetchedModel[]) => { added: number; skipped: number };
  onClose: () => void;
  onSave: (payload: ProviderPayload, editingId?: string) => Promise<void>;
  autoTestOnSave?: boolean;
}

const PROVIDER_TYPES: ProviderType[] = [
  'custom-openai',
  'google-gemini',
  'openai',
  'groq',
  'openrouter',
  'together-ai',
];

export const ProviderFormModal: React.FC<ProviderFormModalProps> = ({
  open,
  editingProvider,
  registeredModels = [],
  onAddModels,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState<ProviderType>('custom-openai');
  const [apiFormat, setApiFormat] = useState<ApiFormat>('openai-compatible');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [clearApiKey, setClearApiKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [modelId, setModelId] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [customHeaders, setCustomHeaders] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<ProviderValidationErrors>({});
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [testState, setTestState] = useState<ConnectionStatus>('not_configured');
  const [testMessage, setTestMessage] = useState('');
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModelResponse['models']>([]);
  const [fetchState, setFetchState] = useState<'idle' | 'loading' | 'success' | 'empty' | 'error'>('idle');
  const [fetchMessage, setFetchMessage] = useState('');
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [queuedModels, setQueuedModels] = useState<string[]>([]);

  const hasSavedKey = Boolean(editingProvider?.hasApiKey);

  useEffect(() => {
    if (!open) return;
    if (editingProvider) {
      setName(editingProvider.name);
      setType(editingProvider.type);
      setApiFormat(editingProvider.apiFormat);
      setBaseUrl(editingProvider.baseUrl);
      // Never populate or round-trip masked or stored credentials into the input.
      setApiKey('');
      setClearApiKey(false);
      setModelId(editingProvider.defaultModelId);
      setOrganizationId(editingProvider.organizationId || '');
      setCustomHeaders(editingProvider.customHeaders || '');
      setNotes(editingProvider.notes || '');
      setTestState(editingProvider.status);
      setTestMessage(
        editingProvider.status === 'connected'
          ? 'Last live backend check succeeded.'
          : editingProvider.status === 'failed'
            ? 'Previous connection check failed. Review fields and re-test.'
            : '',
      );
    } else {
      const preset = PROVIDER_PRESETS['custom-openai'];
      setName('');
      setType('custom-openai');
      setApiFormat(preset.apiFormat);
      setBaseUrl('');
      setApiKey('');
      setClearApiKey(false);
      setModelId('');
      setOrganizationId('');
      setCustomHeaders('');
      setNotes('');
      setTestState('not_configured');
      setTestMessage('');
    }
    setShowKey(false);
    setErrors({});
    setSaveError('');
    setIsSaving(false);
    setDiscoveredModels([]);
    setFetchState('idle');
    setFetchMessage('');
    setModelPickerOpen(false);
    setModelSearch('');
    setQueuedModels([]);
  }, [open, editingProvider]);

  const filteredDiscoveredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return discoveredModels;
    return discoveredModels.filter(
      (m) =>
        m.modelId.toLowerCase().includes(q) ||
        (m.name && m.name.toLowerCase().includes(q)),
    );
  }, [discoveredModels, modelSearch]);

  if (!open) return null;

  const handleTypeChange = (nextType: ProviderType) => {
    setType(nextType);
    const preset = PROVIDER_PRESETS[nextType];
    setApiFormat(preset.apiFormat);
    if (!editingProvider) {
      if (!name.trim() || Object.values(PROVIDER_PRESETS).some((p) => p.label === name)) {
        setName(nextType === 'custom-openai' ? '' : preset.label);
      }
      setBaseUrl(preset.baseUrl);
      setModelId(preset.sampleModel);
    }
    setErrors({});
    setSaveError('');
    setTestState('not_configured');
    setTestMessage('');
  };

  const runValidation = () => {
    const nextErrors = validateProviderForm(
      {
        name,
        type,
        apiFormat,
        baseUrl,
        apiKey: clearApiKey ? '' : apiKey,
        modelId,
        organizationId,
        customHeaders,
      },
      { allowBlankKey: Boolean(editingProvider && (hasSavedKey || clearApiKey)) },
    );
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const applyServerFieldErrors = (err: unknown) => {
    if (err instanceof ApiError && err.fieldErrors) {
      const next: ProviderValidationErrors = {};
      if (err.fieldErrors.name) next.name = err.fieldErrors.name;
      if (err.fieldErrors.baseUrl) next.baseUrl = err.fieldErrors.baseUrl;
      if (err.fieldErrors.apiKey) next.apiKey = err.fieldErrors.apiKey;
      if (err.fieldErrors.modelId) next.modelId = err.fieldErrors.modelId;
      if (err.fieldErrors.customHeaders) next.customHeaders = err.fieldErrors.customHeaders;
      if (Object.keys(next).length > 0) setErrors(next);
    }
  };

  const isModelAdded = (targetModelId: string): boolean => {
    const clean = targetModelId.trim();
    if (!clean) return false;
    if (editingProvider) {
      return (
        isModelRegisteredForProvider(registeredModels, editingProvider.id, clean) ||
        editingProvider.configuredModels.includes(clean) ||
        queuedModels.includes(clean)
      );
    }
    return queuedModels.includes(clean);
  };

  const handleAddSingleModel = (model: DiscoveredModelResponse['models'][number]) => {
    const cleanId = model.modelId.trim();
    if (!cleanId || isModelAdded(cleanId)) return;

    if (editingProvider && onAddModels) {
      const outcome = onAddModels(editingProvider.id, [model]);
      if (outcome.added > 0) {
        setFetchMessage(`Added "${cleanId}" to Model Library.`);
      } else {
        setFetchMessage(`"${cleanId}" is already added.`);
      }
      setFetchState('success');
      return;
    }

    // New provider not saved yet: queue it so Save imports all queued models under the new provider ID.
    setQueuedModels((prev) => (prev.includes(cleanId) ? prev : [...prev, cleanId]));
    setFetchState('success');
    setFetchMessage(`Queued "${cleanId}" — click Save Provider to add it to Model Library.`);
  };

  const handleAddAllModels = () => {
    if (discoveredModels.length === 0) return;

    if (editingProvider && onAddModels) {
      const outcome = onAddModels(editingProvider.id, discoveredModels);
      setFetchState('success');
      if (outcome.added === 0) {
        setFetchMessage(`All ${outcome.skipped} fetched model(s) are already in Model Library.`);
      } else {
        setFetchMessage(
          `Added ${outcome.added} new model${outcome.added === 1 ? '' : 's'}${outcome.skipped > 0 ? ` (${outcome.skipped} already added)` : ''}.`,
        );
      }
      return;
    }

    const existing = new Set(queuedModels);
    let added = 0;
    let skipped = 0;
    const nextQueued = [...queuedModels];
    for (const m of discoveredModels) {
      const cleanId = m.modelId.trim();
      if (!cleanId) continue;
      if (existing.has(cleanId)) {
        skipped += 1;
        continue;
      }
      existing.add(cleanId);
      nextQueued.push(cleanId);
      added += 1;
    }
    setQueuedModels(nextQueued);
    setFetchState('success');
    if (added === 0) {
      setFetchMessage(`All ${skipped} fetched model(s) are already queued.`);
    } else {
      setFetchMessage(
        `Queued ${added} model${added === 1 ? '' : 's'}${skipped > 0 ? ` (${skipped} already queued)` : ''} — click Save Provider to import into Model Library.`,
      );
    }
  };

  const handleFetchModels = async () => {
    if (fetchState === 'loading') return;

    const cleanUrl = baseUrl.trim();
    const cleanKey = clearApiKey ? '' : apiKey.trim() || editingProvider?.apiKey || '';
    const nextErrors: ProviderValidationErrors = {};

    if (!cleanUrl) {
      nextErrors.baseUrl = 'Enter an API Base URL before fetching models.';
    } else {
      try {
        const parsed = new URL(cleanUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          nextErrors.baseUrl = 'Endpoint URL must start with https:// or http://.';
        }
      } catch {
        nextErrors.baseUrl = 'Enter a valid endpoint URL (e.g. https://api.openai.com/v1).';
      }
    }

    if (!cleanKey) {
      nextErrors.apiKey = 'Enter an API key before fetching models.';
    }

    if (customHeaders.trim()) {
      try {
        const parsedHeaders = JSON.parse(customHeaders);
        if (!parsedHeaders || typeof parsedHeaders !== 'object' || Array.isArray(parsedHeaders)) {
          nextErrors.customHeaders = 'Custom headers must be a JSON object.';
        }
      } catch {
        nextErrors.customHeaders = 'Custom headers must be valid JSON.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...nextErrors }));
      setFetchState('error');
      setFetchMessage(
        nextErrors.baseUrl || nextErrors.apiKey || nextErrors.customHeaders || 'Fix validation errors before fetching models.',
      );
      return;
    }

    setFetchState('loading');
    setFetchMessage('Fetching available models from provider...');
    setModelSearch('');

    try {
      const outcome = await discoverProviderModels({
        name: name.trim() || type,
        type,
        apiFormat,
        baseUrl: cleanUrl,
        apiKey: cleanKey,
        organizationId: organizationId.trim() || undefined,
        customHeaders: customHeaders.trim() || undefined,
      });

      if (!outcome.ok) {
        setDiscoveredModels([]);
        setModelPickerOpen(false);
        setFetchState('error');
        setFetchMessage(outcome.message || 'Unable to fetch models from this provider.');
        return;
      }

      const items = Array.isArray(outcome.models) ? outcome.models : [];
      setDiscoveredModels(items);

      if (items.length === 0) {
        setModelPickerOpen(false);
        setFetchState('empty');
        setFetchMessage('No models found. Enter a model ID manually below.');
        return;
      }

      setFetchState('success');
      setFetchMessage(`Fetched ${items.length} model${items.length === 1 ? '' : 's'}.`);
      setModelPickerOpen(true);

      // Preserve any existing modelId selection; never overwrite unexpectedly.
      const trimmedCurrent = modelId.trim();
      if (trimmedCurrent && items.some((m) => m.modelId === trimmedCurrent)) {
        setFetchMessage(
          `Fetched ${items.length} model${items.length === 1 ? '' : 's'}. Current selection preserved.`,
        );
      }
    } catch (err) {
      setDiscoveredModels([]);
      setModelPickerOpen(false);
      setFetchState('error');
      const rawMessage =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to fetch models from provider.';
      // Extra client-side guard to avoid ever displaying the entered API key.
      const safeMessage =
        cleanKey && cleanKey.length >= 4 ? rawMessage.split(cleanKey).join('[REDACTED]') : rawMessage;
      setFetchMessage(safeMessage);
    }
  };

  const handleTestConnection = async () => {
    setSaveError('');
    if (!runValidation()) {
      setTestState('failed');
      setTestMessage('Resolve the highlighted fields before testing this connection.');
      return;
    }

    setTestState('testing');
    setTestMessage('Verifying endpoint, credentials, and model via backend...');

    try {
      const cleanKey = apiKey.trim();
      const effectiveKey = clearApiKey ? undefined : cleanKey || editingProvider?.apiKey || undefined;
      const result = await testProviderConnection({
        type,
        apiFormat,
        baseUrl: baseUrl.trim(),
        apiKey: effectiveKey,
        modelId: modelId.trim(),
        organizationId: organizationId.trim() || undefined,
        customHeaders: customHeaders.trim() || undefined,
      });

      if (result.connected) {
        setTestState('connected');
        const latencyPart = result.latencyMs !== null ? ` · ${result.latencyMs} ms` : '';
        setTestMessage(`${result.message}${latencyPart}`);
      } else {
        setTestState('failed');
        setTestMessage(result.message || 'Connection verification failed.');
      }
    } catch (err) {
      applyServerFieldErrors(err);
      setTestState('failed');
      setTestMessage(
        err instanceof Error
          ? err.message
          : 'Unable to reach the backend to test this connection.',
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    if (!runValidation()) {
      return;
    }

    const preset = PROVIDER_PRESETS[type];
    const cleanModel = modelId.trim();
    const existingModels = editingProvider?.configuredModels || [];
    const nextModels = Array.from(
      new Set([cleanModel, ...existingModels, ...queuedModels].filter(Boolean)),
    );
    const cleanKey = apiKey.trim();

    const payload: ProviderPayload = {
      name: name.trim(),
      type,
      category: preset.category,
      apiFormat,
      baseUrl: baseUrl.trim(),
      ...(clearApiKey
        ? { clearApiKey: true }
        : cleanKey
          ? { apiKey: cleanKey }
          : {}),
      defaultModelId: cleanModel,
      configuredModels: nextModels,
      organizationId: organizationId.trim() || undefined,
      customHeaders: customHeaders.trim() || undefined,
      isCustom: type === 'custom-openai' || editingProvider?.isCustom,
      notes: notes.trim() || preset.description,
    };

    setIsSaving(true);
    try {
      await onSave(payload, editingProvider?.id);
      onClose();
    } catch (err) {
      applyServerFieldErrors(err);
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Failed to save provider configuration to the backend.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const preset = PROVIDER_PRESETS[type];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-modal-title"
    >
      <div className="biz-surface max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="provider-modal-title" className="font-display text-xl font-bold text-slate-950 dark:text-white">
              {editingProvider ? `Edit ${editingProvider.name}` : 'Add Custom AI Provider'}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-[#B4B0C2]">
              BYOK API keys are stored only in this browser tab&apos;s sessionStorage and sent per request over HTTPS. They are never saved on the server. Note: sessionStorage is accessible to same-origin JavaScript.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close provider configuration modal"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-violet-500/10 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prov-name" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                Provider Display Name
              </label>
              <input
                id="prov-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="e.g. Acme Private LLM Gateway"
                className={`mt-1.5 w-full rounded-xl border bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none transition-colors placeholder:text-slate-400 focus:border-violet-500 dark:text-white ${
                  errors.name ? 'border-rose-500' : 'border-violet-400/20'
                }`}
              />
              {errors.name && <p className="mt-1 text-xs text-rose-500">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="prov-type" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                Provider Type
              </label>
              <select
                id="prov-type"
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as ProviderType)}
                className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              >
                {PROVIDER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {PROVIDER_PRESETS[t].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="prov-url" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                API Base URL / Endpoint
              </label>
              <input
                id="prov-url"
                type="url"
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setErrors((prev) => ({ ...prev, baseUrl: undefined }));
                }}
                placeholder={preset.baseUrl}
                className={`mt-1.5 w-full rounded-xl border bg-[var(--bg-secondary)] px-3.5 py-2.5 font-mono text-xs text-slate-950 outline-none transition-colors placeholder:text-slate-400 focus:border-violet-500 dark:text-white ${
                  errors.baseUrl ? 'border-rose-500' : 'border-violet-400/20'
                }`}
              />
              {errors.baseUrl && <p className="mt-1 text-xs text-rose-500">{errors.baseUrl}</p>}
            </div>

            <div>
              <label htmlFor="prov-format" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                API Format
              </label>
              <select
                id="prov-format"
                value={apiFormat}
                onChange={(e) => setApiFormat(e.target.value as ApiFormat)}
                className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              >
                <option value="openai-compatible">OpenAI-Compatible</option>
                <option value="gemini-native">Gemini Native</option>
                <option value="anthropic-compatible">Anthropic-Compatible</option>
                <option value="custom-rest">Custom REST Schema</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prov-key" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                API Key
              </label>
              <div className="relative mt-1.5">
                <input
                  id="prov-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  disabled={clearApiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setErrors((prev) => ({ ...prev, apiKey: undefined }));
                  }}
                  placeholder={
                    editingProvider && hasSavedKey
                      ? 'Leave blank to keep current session key'
                      : preset.keyPlaceholder
                  }
                  autoComplete="off"
                  className={`w-full rounded-xl border bg-[var(--bg-secondary)] py-2.5 pl-3.5 pr-11 font-mono text-xs text-slate-950 outline-none transition-colors placeholder:text-slate-400 focus:border-violet-500 disabled:opacity-50 dark:text-white ${
                    errors.apiKey ? 'border-rose-500' : 'border-violet-400/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-violet-500/10 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {editingProvider && hasSavedKey && (
                <label className="mt-2 inline-flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                  <input
                    type="checkbox"
                    checked={clearApiKey}
                    onChange={(e) => {
                      setClearApiKey(e.target.checked);
                      if (e.target.checked) setApiKey('');
                    }}
                    className="rounded border-violet-400/30"
                  />
                  Remove saved API key on save
                </label>
              )}
              {errors.apiKey && <p className="mt-1 text-xs text-rose-500">{errors.apiKey}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="prov-model" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                  Model Identifier
                </label>
                <button
                  type="button"
                  onClick={() => void handleFetchModels()}
                  disabled={fetchState === 'loading'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-600/15 px-2.5 py-1 text-[11px] font-semibold text-violet-700 transition-colors hover:bg-violet-600/25 disabled:cursor-not-allowed disabled:opacity-60 dark:text-violet-200 dark:hover:bg-violet-500/25"
                >
                  {fetchState === 'loading' ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  )}
                  {fetchState === 'loading' ? 'Fetching Models...' : 'Fetch Models'}
                </button>
              </div>
              <div className="relative mt-1.5">
                <input
                  id="prov-model"
                  type="text"
                  value={modelId}
                  onChange={(e) => {
                    setModelId(e.target.value);
                    setErrors((prev) => ({ ...prev, modelId: undefined }));
                  }}
                  placeholder={preset.sampleModel}
                  className={`w-full rounded-xl border bg-[var(--bg-secondary)] px-3.5 py-2.5 font-mono text-xs text-slate-950 outline-none transition-colors placeholder:text-slate-400 focus:border-violet-500 dark:text-white ${
                    discoveredModels.length > 0 ? 'pr-9' : ''
                  } ${errors.modelId ? 'border-rose-500' : 'border-violet-400/20'}`}
                />
                {discoveredModels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setModelPickerOpen((o) => !o)}
                    aria-label="Toggle fetched models dropdown"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-violet-500/10 hover:text-violet-600 dark:text-slate-400 dark:hover:text-violet-300"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${modelPickerOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                )}

                {modelPickerOpen && discoveredModels.length > 0 && (
                  <div className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-violet-400/25 bg-[var(--bg-card)] shadow-2xl">
                    <div className="flex items-center justify-between gap-2 border-b border-violet-400/15 px-3 py-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <input
                          type="text"
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          placeholder="Search fetched models..."
                          aria-label="Search fetched models"
                          className="w-full bg-transparent text-xs text-slate-950 outline-none placeholder:text-slate-400 dark:text-white"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddAllModels}
                        className="shrink-0 rounded-md border border-violet-500/35 bg-violet-600/15 px-2 py-1 text-[10px] font-semibold text-violet-700 transition-colors hover:bg-violet-600/25 dark:text-violet-200 dark:hover:bg-violet-500/25"
                      >
                        Add All Models
                      </button>
                    </div>
                    <ul
                      role="listbox"
                      aria-label="Fetched provider models"
                      className="max-h-52 overflow-y-auto py-1"
                    >
                      {filteredDiscoveredModels.length === 0 ? (
                        <li className="px-3 py-2.5 text-center text-xs text-slate-500 dark:text-[#9E98B3]">
                          No models match &ldquo;{modelSearch}&rdquo;.
                        </li>
                      ) : (
                        filteredDiscoveredModels.map((m) => {
                          const isSelected = modelId.trim() === m.modelId;
                          const added = isModelAdded(m.modelId);
                          const hasDistinctName =
                            Boolean(m.name) && m.name.trim() !== m.modelId;
                          return (
                            <li
                              key={m.modelId}
                              role="option"
                              aria-selected={isSelected}
                              className={`flex items-center justify-between gap-2 px-3 py-1.5 transition-colors hover:bg-violet-500/10 ${
                                isSelected ? 'bg-violet-600/15' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setModelId(m.modelId);
                                  setErrors((prev) => ({ ...prev, modelId: undefined }));
                                  setModelPickerOpen(false);
                                }}
                                className={`min-w-0 flex-1 text-left ${
                                  isSelected
                                    ? 'text-violet-700 dark:text-violet-200'
                                    : 'text-slate-800 dark:text-[#E5E2F0]'
                                }`}
                              >
                                <div className="truncate font-mono text-xs font-medium">
                                  {m.modelId}
                                </div>
                                {hasDistinctName && (
                                  <div className="truncate text-[11px] text-slate-500 dark:text-[#9E98B3]">
                                    {m.name}
                                  </div>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={added}
                                onClick={() => handleAddSingleModel(m)}
                                aria-label={added ? `${m.modelId} added` : `Add ${m.modelId} to Model Library`}
                                title={added ? 'Added to Model Library' : 'Add to Model Library'}
                                className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                                  added
                                    ? 'cursor-default border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'border-violet-500/35 bg-violet-600/15 text-violet-700 hover:bg-violet-600/25 dark:text-violet-200 dark:hover:bg-violet-500/25'
                                }`}
                              >
                                {added ? (
                                  <>
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                    Added
                                  </>
                                ) : (
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                )}
                              </button>
                            </li>
                          );
                        })
                      )}
                    </ul>
                  </div>
                )}
              </div>
              {fetchState !== 'idle' && fetchMessage && (
                <p
                  className={`mt-1 text-[11px] ${
                    fetchState === 'success'
                      ? 'text-emerald-600 dark:text-emerald-300'
                      : fetchState === 'error'
                        ? 'text-rose-500'
                        : 'text-slate-500 dark:text-[#9E98B3]'
                  }`}
                >
                  {fetchMessage}
                </p>
              )}
              {errors.modelId && <p className="mt-1 text-xs text-rose-500">{errors.modelId}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prov-org" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                Organization ID <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="prov-org"
                type="text"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                placeholder="org-example-workspace"
                className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 font-mono text-xs text-slate-950 outline-none placeholder:text-slate-400 focus:border-violet-500 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="prov-notes" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                Internal Note <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="prov-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Fallback gateway for ops reporting"
                className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none placeholder:text-slate-400 focus:border-violet-500 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prov-headers" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Custom Headers JSON <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="prov-headers"
              rows={2}
              value={customHeaders}
              onChange={(e) => {
                setCustomHeaders(e.target.value);
                setErrors((prev) => ({ ...prev, customHeaders: undefined }));
              }}
              placeholder='{"X-Workspace-Tier": "enterprise", "X-Region": "us-east"}'
              className={`mt-1.5 w-full rounded-xl border bg-[var(--bg-secondary)] px-3.5 py-2.5 font-mono text-xs text-slate-950 outline-none placeholder:text-slate-400 focus:border-violet-500 dark:text-white ${
                errors.customHeaders ? 'border-rose-500' : 'border-violet-400/20'
              }`}
            />
            {errors.customHeaders && (
              <p className="mt-1 text-xs text-rose-500">{errors.customHeaders}</p>
            )}
          </div>

          {/* Connection status banner */}
          {testState !== 'not_configured' && (
            <div
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs ${
                testState === 'connected'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                  : testState === 'testing'
                    ? 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-200'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              }`}
            >
              {testState === 'connected' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : testState === 'testing' ? (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <div>
                <div className="font-semibold">
                  {testState === 'connected'
                    ? 'Connected'
                    : testState === 'testing'
                      ? 'Testing connection...'
                      : 'Connection Failed'}
                </div>
                {testMessage && <p className="mt-0.5 opacity-90">{testMessage}</p>}
              </div>
            </div>
          )}

          {saveError && (
            <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-semibold">Could not save provider</div>
                <p className="mt-0.5 opacity-90">{saveError}</p>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-violet-400/14 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testState === 'testing' || isSaving}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-400/30 px-4 py-2.5 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-500/10 disabled:opacity-60 dark:text-violet-200 whitespace-nowrap shrink-0"
            >
              {testState === 'testing' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Test Connection
            </button>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="rounded-xl border border-violet-400/20 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-violet-500/10 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Save Provider
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
