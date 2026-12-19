import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { AIModel, AIProvider, AppSettings } from '../../types/bizmind';

interface SettingsViewProps {
  settings: AppSettings;
  providers: AIProvider[];
  models: AIModel[];
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveToast: () => void;
  onResetSession?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  providers,
  models,
  onUpdateSettings,
  onSaveToast,
  onResetSession,
}) => {
  const providerModels = models.filter((m) => m.providerId === settings.defaultProviderId);
  const selectableModels = providerModels.length > 0 ? providerModels : models;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            Manage appearance, workspace defaults, chat preferences, and privacy options.
          </p>
        </div>

        <button
          type="button"
          onClick={onSaveToast}
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap shrink-0"
        >
          Save Preferences
        </button>
      </div>

      {/* General Preferences */}
      <section className="biz-surface rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            General Preferences
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            Profile and organization identity displayed across the workspace
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-workspace" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Workspace Name
            </label>
            <input
              id="set-workspace"
              type="text"
              value={settings.workspaceName}
              onChange={(e) => onUpdateSettings({ workspaceName: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="set-name" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Display Name
            </label>
            <input
              id="set-name"
              type="text"
              value={settings.userName}
              onChange={(e) => onUpdateSettings({ userName: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="set-role" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Role
            </label>
            <input
              id="set-role"
              type="text"
              value={settings.userRole}
              onChange={(e) => onUpdateSettings({ userRole: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="set-email" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Email
            </label>
            <input
              id="set-email"
              type="email"
              value={settings.userEmail}
              onChange={(e) => onUpdateSettings({ userEmail: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </div>
        </div>
      </section>

      {/* Appearance */}
      <section className="biz-surface rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          Appearance
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
          Choose between BizMind AI&apos;s obsidian dark interface and crisp light workspace
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'dark' })}
            className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-colors ${
              settings.theme === 'dark'
                ? 'border-violet-500 bg-violet-600/15'
                : 'border-violet-400/18 hover:border-violet-400/35'
            }`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0D091A] text-violet-300 border border-violet-400/25">
              <Moon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-950 dark:text-white">Dark Theme</div>
              <div className="text-xs text-slate-500 dark:text-[#9E98B3]">Signature deep violet workspace</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'light' })}
            className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-colors ${
              settings.theme === 'light'
                ? 'border-violet-500 bg-violet-600/10'
                : 'border-violet-400/18 hover:border-violet-400/35'
            }`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-violet-700 border border-violet-300">
              <Sun className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-950 dark:text-white">Light Theme</div>
              <div className="text-xs text-slate-500 dark:text-[#9E98B3]">High-contrast daylight workspace</div>
            </div>
          </button>
        </div>
      </section>

      {/* Default AI Provider & Model */}
      <section className="biz-surface rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            Default AI Provider & Model
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            Used automatically whenever you start a new AI Playground conversation
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-provider" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Default AI Provider
            </label>
            <select
              id="set-provider"
              value={settings.defaultProviderId}
              onChange={(e) => {
                const nextProv = e.target.value;
                const firstModel = models.find((m) => m.providerId === nextProv);
                onUpdateSettings({
                  defaultProviderId: nextProv,
                  defaultModelId: firstModel ? firstModel.modelId : settings.defaultModelId,
                });
              }}
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="set-model" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Default Model
            </label>
            <select
              id="set-model"
              value={settings.defaultModelId}
              onChange={(e) => onUpdateSettings({ defaultModelId: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 font-mono text-xs text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            >
              {selectableModels.map((m) => (
                <option key={m.id} value={m.modelId}>
                  {m.name} ({m.modelId})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Chat Preferences */}
      <section className="biz-surface rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            Chat Preferences
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            Customize simulated response formatting and workspace context usage
          </p>
        </div>

        <div className="divide-y divide-violet-400/12">
          {[
            {
              key: 'includeKnowledgeContext' as const,
              title: 'Reference Knowledge Base Context',
              desc: 'Include structured company notes when simulating assistant responses.',
              value: settings.includeKnowledgeContext,
            },
            {
              key: 'showCodeLineNumbers' as const,
              title: 'Show Code Block Line Numbers',
              desc: 'Display line indices inside code snippets in the AI Playground.',
              value: settings.showCodeLineNumbers,
            },
            {
              key: 'autoTestOnSave' as const,
              title: 'Prompt Connection Checks',
              desc: 'Encourage testing custom provider endpoints before saving updates.',
              value: settings.autoTestOnSave,
            },
          ].map((toggle) => (
            <div key={toggle.key} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div>
                <div className="text-sm font-medium text-slate-950 dark:text-white">{toggle.title}</div>
                <div className="text-xs text-slate-500 dark:text-[#9E98B3]">{toggle.desc}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={toggle.value}
                aria-label={toggle.title}
                onClick={() => onUpdateSettings({ [toggle.key]: !toggle.value })}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  toggle.value ? 'bg-violet-600' : 'bg-slate-300 dark:bg-[#261B42]'
                }`}
              >
                <span
                  className={`block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform ${
                    toggle.value ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>

        <div className="grid gap-4 border-t border-violet-400/12 pt-5 sm:grid-cols-2">
          <div>
            <label htmlFor="set-length" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Response Style
            </label>
            <select
              id="set-length"
              value={settings.responseLength}
              onChange={(e) =>
                onUpdateSettings({
                  responseLength: e.target.value as AppSettings['responseLength'],
                })
              }
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none dark:text-white"
            >
              <option value="Concise">Concise</option>
              <option value="Balanced">Balanced</option>
              <option value="Detailed">Detailed</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-temp" className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              <span>Creativity (Temperature)</span>
              <span className="font-mono text-violet-600 dark:text-violet-300 tabular-nums">
                {settings.temperature.toFixed(1)}
              </span>
            </label>
            <input
              id="set-temp"
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={settings.temperature}
              onChange={(e) => onUpdateSettings({ temperature: parseFloat(e.target.value) })}
              className="mt-3.5 w-full accent-violet-600"
            />
          </div>
        </div>
      </section>

      {/* Privacy & Security */}
      <section className="biz-surface rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          Privacy & Security
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
          API credentials remain masked across detail views and never leave your browser session
        </p>

        <div className="mt-5 divide-y divide-violet-400/12">
          {[
            {
              key: 'saveChatHistory' as const,
              title: 'Keep Conversation History in Session',
              desc: 'Display recent conversations inside the Playground sidebar and history table.',
              value: settings.saveChatHistory,
            },
            {
              key: 'maskKeysInExports' as const,
              title: 'Redact API Keys in Summaries',
              desc: 'Ensure configured tokens always render masked outside the password input toggle.',
              value: settings.maskKeysInExports,
            },
          ].map((toggle) => (
            <div key={toggle.key} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div>
                <div className="text-sm font-medium text-slate-950 dark:text-white">{toggle.title}</div>
                <div className="text-xs text-slate-500 dark:text-[#9E98B3]">{toggle.desc}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={toggle.value}
                aria-label={toggle.title}
                onClick={() => onUpdateSettings({ [toggle.key]: !toggle.value })}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  toggle.value ? 'bg-violet-600' : 'bg-slate-300 dark:bg-[#261B42]'
                }`}
              >
                <span
                  className={`block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform ${
                    toggle.value ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Browser Session Storage & Reset */}
      <section className="biz-surface rounded-2xl p-6 space-y-4">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
              Temporary Browser Session
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
              All conversations, BYOK provider configurations, API keys, models, and temporary
              Knowledge Base items are stored only in this browser tab&apos;s sessionStorage —
              never on the server or in a database. Note: sessionStorage is accessible to
              same-origin JavaScript, and browser session-restore features may preserve it across restarts.
            </p>
          </div>
          {onResetSession && (
            <button
              type="button"
              onClick={onResetSession}
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-300 whitespace-nowrap shrink-0"
            >
              Reset Session Data
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
