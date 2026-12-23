import React, { useState } from 'react';
import HeroOne from '@/components/ui/hero-01';
import { ArrowRight, Layers, MessageSquareText, BookOpen } from 'lucide-react';
import { BrandMark } from '../common/BrandMark';
import { ProviderBadge } from '../common/ProviderBadge';
import type { DashboardRoute } from '../../types/bizmind';
interface LandingPageProps {
  onEnterDashboard: (route?: DashboardRoute) => void;
}

const TRUSTED_PROVIDERS = [
  { name: 'Google Gemini', type: 'google-gemini' as const },
  { name: 'OpenAI', type: 'openai' as const },
  { name: 'Groq', type: 'groq' as const },
  { name: 'OpenRouter', type: 'openrouter' as const },
  { name: 'Custom API', type: 'custom-openai' as const },
];

const PREVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'providers', label: 'AI Providers' },
  { id: 'playground', label: 'AI Playground' },
] as const;

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterDashboard }) => {
  const [previewTab, setPreviewTab] = useState<'overview' | 'providers' | 'playground'>('overview');
  const start = () => onEnterDashboard('playground');

  return (
    <div id="home" className="min-h-screen bg-black text-white">
      <HeroOne onStart={start} />
      <main>
        <section id="preview" aria-label="Workspace preview" className="px-4 pb-12 pt-4">
          <div className="mx-auto max-w-5xl">
          {/* Interactive Workspace Preview Frame */}
          <div className="biz-card-rim relative z-10 overflow-hidden rounded-3xl border border-violet-300/20 bg-neutral-950 shadow-[0_32px_90px_rgba(4,2,12,0.85)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-400/15 bg-neutral-950 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <BrandMark compact />
                <span className="text-sm font-medium text-white">BizMind Workspace</span>
                <span className="text-xs text-[#8E89A0]">· Preview</span>
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-neutral-900 p-1">
                {PREVIEW_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`rounded-lg px-2 sm:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      previewTab === t.id
                        ? 'bg-white text-black shadow-sm'
                        : 'text-[#B4B0C2] hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-12">
              {previewTab === 'overview' && (
                <>
                  <div className="space-y-4 lg:col-span-8">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <div className="text-xs text-[#A1A1AA]">Sample activity</div>
                        <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                          41,690 <span className="text-sm font-normal text-violet-300">requests this month</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEnterDashboard('analytics')}
                        className="text-xs font-medium text-violet-300 hover:text-white whitespace-nowrap shrink-0"
                      >
                        Open Analytics →
                      </button>
                    </div>

                    <div className="flex h-44 items-end justify-between gap-2.5 rounded-2xl border border-violet-400/15 bg-neutral-900/90 p-5">
                      {[36, 48, 42, 68, 59, 92, 64, 52, 74, 80].map((val, idx) => (
                        <div key={idx} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                          <div
                            style={{ height: `${val}%` }}
                            className={`w-full max-w-[34px] rounded-t-lg transition-all duration-300 ${
                              idx === 5
                                ? 'bg-gradient-to-b from-violet-300 via-violet-500 to-indigo-900 shadow-[0_0_24px_rgba(139,92,246,0.5)]'
                                : 'bg-gradient-to-b from-violet-400/35 to-violet-950/60'
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-4 lg:col-span-4">
                    <div className="rounded-2xl border border-violet-400/15 bg-neutral-900/90 p-5">
                      <div className="text-xs text-[#A1A1AA]">Connected Providers</div>
                      <div className="mt-1 font-display text-3xl font-bold text-white tabular-nums">3 Active</div>
                      <div className="mt-4 space-y-2.5">
                        {[
                          { name: 'Google Gemini', models: '2 models', type: 'google-gemini' as const },
                          { name: 'OpenAI', models: '3 models', type: 'openai' as const },
                          { name: 'Groq', models: '2 models', type: 'groq' as const },
                        ].map((p) => (
                          <div key={p.name} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2.5">
                              <ProviderBadge type={p.type} size="sm" />
                              <span className="font-medium text-white">{p.name}</span>
                            </div>
                            <span className="text-[#A1A1AA] tabular-nums">{p.models}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onEnterDashboard('providers')}
                      className="flex w-full items-center justify-between rounded-xl border border-violet-400/25 bg-violet-600/15 px-4 py-3 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-600/25"
                    >
                      Configure custom endpoint
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}

              {previewTab === 'providers' && (
                <div className="grid gap-4 sm:grid-cols-2 lg:col-span-12 lg:grid-cols-3">
                  {[
                    { name: 'Google Gemini', format: 'Gemini Native', status: 'Connected', models: 'gemini-2.5-pro, flash', type: 'google-gemini' as const },
                    { name: 'OpenRouter', format: 'OpenAI-Compatible', status: 'Connected', models: 'claude-3.7-sonnet, deepseek-r1', type: 'openrouter' as const },
                    { name: 'Northstar Private Gateway', format: 'Custom Endpoint', status: 'Needs Check', models: 'northstar-ops-70b', type: 'custom-openai' as const },
                  ].map((p) => (
                    <div key={p.name} className="rounded-2xl border border-violet-400/15 bg-neutral-900/90 p-5">
                      <div className="flex items-center justify-between">
                        <ProviderBadge type={p.type} />
                        <span className="text-xs font-medium text-violet-300">{p.status}</span>
                      </div>
                      <h3 className="mt-4 font-display text-base font-semibold text-white">{p.name}</h3>
                      <p className="mt-1 text-xs text-[#A1A1AA]">{p.format}</p>
                      <p className="mt-3 truncate font-mono text-[11px] text-violet-200/80">{p.models}</p>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-3 items-center justify-between rounded-2xl border border-dashed border-violet-400/30 bg-violet-500/[0.04] px-5 py-4 sm:col-span-2 lg:col-span-3">
                    <span className="text-sm text-[#CFCBE0]">
                      Connect a custom API.
                    </span>
                    <button
                      type="button"
                      onClick={() => onEnterDashboard('providers')}
                      className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
                    >
                      Manage Providers
                    </button>
                  </div>
                </div>
              )}

              {previewTab === 'playground' && (
                <div className="space-y-4 lg:col-span-12">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                    <span><strong className="text-white">BizMind Ultra</strong></span>
                    <button
                      type="button"
                      onClick={() => onEnterDashboard('playground')}
                      className="font-medium text-violet-300 hover:text-white"
                    >
                      Open Full Playground →
                    </button>
                  </div>
                  <div className="ml-auto max-w-xl rounded-2xl bg-violet-600/25 px-4 py-3 text-sm text-white">
                    How can we reach logistics teams?
                  </div>
                  <div className="max-w-2xl rounded-2xl border border-violet-400/15 bg-neutral-900 px-5 py-4 text-sm leading-relaxed text-[#CFCBE0]">
                    <div className="mb-1.5 font-medium text-white">BizMind AI · Strategy Outline</div>
                    Offer a six-week pilot. Track how much time each team saves on invoices.
                  </div>
                </div>
              )}
            </div>
              </div>
          </div>
        </section>

        <section id="providers" className="mx-auto max-w-5xl px-5 py-10">
          <h2 className="text-center text-2xl font-semibold">Bring your own provider</h2>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {TRUSTED_PROVIDERS.map(p => (
              <button key={p.type} onClick={() => onEnterDashboard('providers')}
                className="flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm hover:bg-white/10">
                <ProviderBadge type={p.type} size="sm" />{p.name}
              </button>
            ))}
          </div>
        </section>
        <section id="features" className="mx-auto max-w-5xl px-5 py-12">
          <h2 className="text-3xl font-semibold tracking-tight">Inside BizMind</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {([
              [MessageSquareText, 'Playground', 'Chat with BizMind Ultra or your own model.', 'playground'],
              [Layers, 'Model library', 'Switch models without losing the thread.', 'models'],
              [BookOpen, 'Knowledge base', 'Ask questions about your documents.', 'knowledge'],
            ] as const).map(([Icon, title, text, route]) => (
              <button key={route} onClick={() => onEnterDashboard(route)}
                className="rounded-2xl border border-white/10 bg-neutral-950 p-6 text-left hover:border-white/40">
                <div className="flex justify-between"><Icon /><ArrowRight size={18} /></div>
                <h3 className="mt-8 text-lg font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-neutral-400">{text}</p>
              </button>
            ))}
          </div>
        </section>
        <section id="about" className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-6 border-t border-white/15 px-5 py-16">
          <div>
            <h2 className="text-sm text-neutral-400">About BizMind AI</h2>
            <p className="mt-3 text-2xl font-semibold">Developed by Deepanshu Yadav</p>
            <p className="mt-1 text-neutral-400">Founder of BringX Digital Agency</p>
          </div>
          <button onClick={start} className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-black">Get Started</button>
        </section>
      </main>
    </div>
  );
};
