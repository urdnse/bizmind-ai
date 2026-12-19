import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type {
  AIModel,
  AIProvider,
  ModelCapability,
  ModelCategory,
} from '../../types/bizmind';
import type { ModelWritePayload } from '../../services/api';

interface ModelFormModalProps {
  open: boolean;
  editingModel: AIModel | null;
  providers: AIProvider[];
  onClose: () => void;
  onSave: (payload: ModelWritePayload, editingId?: string) => Promise<void>;
}

const CATEGORIES: ModelCategory[] = [
  'General Purpose',
  'Reasoning',
  'Coding',
  'Fast Response',
  'Custom Models',
];

const CAPABILITY_OPTIONS: Array<{ value: ModelCapability; label: string }> = [
  { value: 'text_generation', label: 'Text Generation' },
  { value: 'streaming', label: 'Streaming' },
  { value: 'vision', label: 'Vision' },
  { value: 'function_calling', label: 'Function Calling' },
  { value: 'embeddings', label: 'Embeddings' },
  { value: 'image_generation', label: 'Image Generation' },
];

export const ModelFormModal: React.FC<ModelFormModalProps> = ({
  open,
  editingModel,
  providers,
  onClose,
  onSave,
}) => {
  const [providerId, setProviderId] = useState('');
  const [modelId, setModelId] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ModelCategory>('General Purpose');
  const [description, setDescription] = useState('');
  const [contextTokens, setContextTokens] = useState('');
  const [inputPrice, setInputPrice] = useState('');
  const [outputPrice, setOutputPrice] = useState('');
  const [capabilities, setCapabilities] = useState<ModelCapability[]>([]);
  const [speedTier, setSpeedTier] = useState<'Instant' | 'Fast' | 'Deep'>('Fast');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingModel) {
      setProviderId(editingModel.providerId);
      setModelId(editingModel.modelId);
      setName(editingModel.name);
      setCategory(editingModel.category);
      setDescription(editingModel.description || '');
      setContextTokens(
        editingModel.contextWindowTokens ? String(editingModel.contextWindowTokens) : '',
      );
      setInputPrice(
        editingModel.inputPricePer1M !== null && editingModel.inputPricePer1M !== undefined
          ? String(editingModel.inputPricePer1M)
          : '',
      );
      setOutputPrice(
        editingModel.outputPricePer1M !== null && editingModel.outputPricePer1M !== undefined
          ? String(editingModel.outputPricePer1M)
          : '',
      );
      setCapabilities(editingModel.capabilities || []);
      setSpeedTier(editingModel.speedTier || 'Fast');
    } else {
      setProviderId(providers[0]?.id || '');
      setModelId('');
      setName('');
      setCategory('Custom Models');
      setDescription('');
      setContextTokens('');
      setInputPrice('');
      setOutputPrice('');
      setCapabilities([]);
      setSpeedTier('Fast');
    }
  }, [open, editingModel, providers]);

  if (!open) return null;

  const toggleCapability = (cap: ModelCapability) => {
    setCapabilities((prev) =>
      prev.includes(cap) ? prev.filter((item) => item !== cap) : [...prev, cap],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!editingModel) {
      if (!providerId) {
        setError('Select a configured provider.');
        return;
      }
      if (!modelId.trim() || /\s/.test(modelId.trim())) {
        setError('Model identifier is required and cannot contain spaces.');
        return;
      }
    }
    if (!name.trim() && !modelId.trim()) {
      setError('Display name is required.');
      return;
    }

    const payload: ModelWritePayload = {
      ...(editingModel ? {} : { providerId, modelId: modelId.trim() }),
      name: name.trim() || modelId.trim(),
      category,
      description: description.trim(),
      contextWindowTokens: contextTokens.trim() ? Number(contextTokens) : null,
      inputPricePer1M: inputPrice.trim() ? Number(inputPrice) : null,
      outputPricePer1M: outputPrice.trim() ? Number(outputPrice) : null,
      capabilities,
      speedTier,
    };

    setSubmitting(true);
    try {
      await onSave(payload, editingModel?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save model.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-modal-title"
        className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-violet-400/25 bg-[var(--bg-secondary)] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="model-modal-title" className="font-display text-xl font-bold text-slate-950 dark:text-white">
              {editingModel ? 'Edit Model Metadata' : 'Register Model Manually'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9E98B3]">
              Only record capabilities, context limits, and pricing that you have verified.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-500/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {!editingModel && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Provider
              </label>
              <select
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
                required
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              >
                {providers.length === 0 ? (
                  <option value="">No configured providers</option>
                ) : (
                  providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Model Identifier
              </label>
              <input
                type="text"
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
                disabled={Boolean(editingModel)}
                placeholder="e.g. gpt-4.1-mini"
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 font-mono text-sm text-slate-950 outline-none focus:border-violet-500 disabled:opacity-60 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Display Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. GPT-4.1 Mini"
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ModelCategory)}
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Speed Tier
              </label>
              <select
                value={speedTier}
                onChange={(e) => setSpeedTier(e.target.value as 'Instant' | 'Fast' | 'Deep')}
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              >
                <option value="Instant">Instant</option>
                <option value="Fast">Fast</option>
                <option value="Deep">Deep</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Context Tokens
              </label>
              <input
                type="number"
                min={1}
                value={contextTokens}
                onChange={(e) => setContextTokens(e.target.value)}
                placeholder="Unverified"
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Input $/1M
              </label>
              <input
                type="number"
                min={0}
                step="0.0001"
                value={inputPrice}
                onChange={(e) => setInputPrice(e.target.value)}
                placeholder="Unverified"
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
                Output $/1M
              </label>
              <input
                type="number"
                min={0}
                step="0.0001"
                value={outputPrice}
                onChange={(e) => setOutputPrice(e.target.value)}
                placeholder="Unverified"
                className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
              />
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
              Verified Capabilities (optional)
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CAPABILITY_OPTIONS.map((cap) => {
                const checked = capabilities.includes(cap.value);
                return (
                  <label
                    key={cap.value}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                      checked
                        ? 'border-violet-500/60 bg-violet-600/15 text-violet-700 dark:text-violet-200'
                        : 'border-violet-400/18 text-slate-600 dark:text-[#B4B0C2]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCapability(cap.value)}
                      className="accent-violet-600"
                    />
                    {cap.label}
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#CFCBE0]">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes about intended business workloads..."
              className="w-full resize-none rounded-xl border border-violet-400/20 bg-[var(--bg-card)] px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-violet-400/14 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-violet-400/20 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-violet-500/10 dark:text-[#CFCBE0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (!editingModel && providers.length === 0)}
              className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingModel ? 'Save Changes' : 'Register Model'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
