import React, { useState } from 'react';
import HeroOne from '@/components/ui/hero-01';
import {
  ArrowRight,
  Check,
  KeyRound,
  Layers,
  MessageSquareText,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BrandMark } from '../common/BrandMark';
import { ProviderBadge } from '../common/ProviderBadge';
import type { DashboardRoute } from '../../types/bizmind';
import {
  AnalyticsBarsVisual,
  CustomEndpointVisual,
  KnowledgeVisual,
  MultiModelVisual,
  UniversalHubVisual,
  WaveformVisual,
} from './FeatureVisuals';

interface LandingPageProps {
  onEnterDashboard: (route?: DashboardRoute) => void;
}

const TRUSTED_PROVIDERS = [
  { name: 'Google Gemini', note: 'Multimodal API', type: 'google-gemini' as const },
  { name: 'OpenAI', note: 'Chat Completions', type: 'openai' as const },
  { name: 'Groq', note: 'Low-Latency', type: 'groq' as const },
  { name: 'OpenRouter', note: 'Unified Gateway', type: 'openrouter' as const },
  { name: 'Custom API', note: 'Self-Hosted', type: 'custom-openai' as const },
];

const PREVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'providers', label: 'AI Providers' },
  { id: 'playground', label: 'AI Playground' },
] as const;

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterDashboard }) => {
  const [previewTab, setPreviewTab] = useState<'overview' | 'providers' | 'playground'>('overview');
  const [signInOpen, setSignInOpen] = useState(false);
  const [infoModal, setInfoModal] = useState<{ title: string; body: string } | null>(null);
  const [emailInput, setEmailInput] = useState('elena.vance@northstar-demo.com');

  const handleDemoSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    setSignInOpen(false);
    onEnterDashboard('overview');
  };

  return (
    <div id="home" className="min-h-screen bg-[#080611] text-[#F8FAFC]">
      <HeroOne onStart={() => onEnterDashboard('playground')} onSignIn={() => setSignInOpen(true)} />
      <main>
        <section id="preview" aria-label="Workspace preview" className="px-4 py-16">
          <div className="mx-auto max-w-5xl">
          {/* Interactive Workspace Preview Frame */}
          <div className="biz-card-rim relative z-10 overflow-hidden rounded-3xl border border-violet-300/20 bg-[#100A1F]/90 shadow-[0_32px_90px_rgba(4,2,12,0.85)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-400/15 bg-[#0D091A]/90 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <BrandMark compact />
                <span className="text-sm font-medium text-white">BizMind Workspace</span>
                <span className="text-xs text-[#8E89A0]">· Demonstration View</span>
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-[#1B1230] p-1">
                {PREVIEW_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      previewTab === t.id
                        ? 'bg-violet-600 text-white shadow-sm'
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
                    <div className="flex items-end justify-between">
                      <div>
                        <div className="text-xs text-[#A1A1AA]">Workspace Request Activity · Demo Data</div>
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

                    <div className="flex h-44 items-end justify-between gap-2.5 rounded-2xl border border-violet-400/15 bg-[#130D24]/90 p-5">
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
                    <div className="rounded-2xl border border-violet-400/15 bg-[#130D24]/90 p-5">
                      <div className="text-xs text-[#A1A1AA]">Connected Providers</div>
                      <div className="mt-1 font-display text-3xl font-bold text-white tabular-nums">4 Active</div>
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
                    <div key={p.name} className="rounded-2xl border border-violet-400/15 bg-[#130D24]/90 p-5">
                      <div className="flex items-center justify-between">
                        <ProviderBadge type={p.type} />
                        <span className="text-xs font-medium text-violet-300">{p.status}</span>
                      </div>
                      <h3 className="mt-4 font-display text-base font-semibold text-white">{p.name}</h3>
                      <p className="mt-1 text-xs text-[#A1A1AA]">{p.format}</p>
                      <p className="mt-3 truncate font-mono text-[11px] text-violet-200/80">{p.models}</p>
                    </div>
                  ))}
                  <div className="flex items-center justify-between rounded-2xl border border-dashed border-violet-400/30 bg-violet-500/[0.04] px-5 py-4 sm:col-span-2 lg:col-span-3">
                    <span className="text-sm text-[#CFCBE0]">
                      Bring any OpenAI-compatible API key, base URL, and custom headers.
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
                    <span>Selected model: <strong className="text-white">Gemini 2.5 Pro</strong> · Google Gemini</span>
                    <button
                      type="button"
                      onClick={() => onEnterDashboard('playground')}
                      className="font-medium text-violet-300 hover:text-white"
                    >
                      Open Full Playground →
                    </button>
                  </div>
                  <div className="ml-auto max-w-xl rounded-2xl bg-violet-600/25 px-4 py-3 text-sm text-white">
                    Help me develop a business strategy for moving upmarket into mid-size logistics teams.
                  </div>
                  <div className="max-w-2xl rounded-2xl border border-violet-400/15 bg-[#130D24] px-5 py-4 text-sm leading-relaxed text-[#CFCBE0]">
                    <div className="mb-1.5 font-medium text-white">BizMind AI · Strategy Outline</div>
                    Start with one measurable entry wedge—automated exception triage and invoice reconciliation—then run three 6-week pilot cohorts before rolling out annual multi-seat pricing tiers.
                  </div>
                </div>
              )}
            </div>
              </div>
          </div>
        </section>

        {/* Provider Ecosystem Strip */}
        <section id="providers" className="border-y border-violet-400/12 bg-[#0D091A]/75 py-12">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <p className="text-center text-xs font-medium tracking-wide text-[#A1A1AA]">
              Designed to connect with leading AI providers and custom endpoints · No official partnership implied
            </p>
            <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {TRUSTED_PROVIDERS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => onEnterDashboard('providers')}
                  className="flex items-center justify-center gap-2.5 rounded-xl border border-violet-400/10 bg-white/[0.015] px-4 py-3.5 text-left transition-colors hover:border-violet-400/30 hover:bg-violet-500/[0.06]"
                >
                  <ProviderBadge type={p.type} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-semibold text-white">{p.name}</div>
                    <div className="truncate text-[11px] text-[#8E89A0]">{p.note}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Asymmetric Features Bento Section */}
        <section id="features" className="relative py-24 sm:py-28">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-violet-300">Platform Capabilities</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl" style={{ textWrap: 'balance' }}>
                Everything required to run multi-provider business intelligence.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#B4B0C2]">
                Separate your prompts, company context, and team workflows from any single AI vendor.
                Swap providers, validate endpoints, and track conversations from one interface.
              </p>
            </div>

            <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {/* Row 1 */}
              <div className="biz-card-rim group rounded-2xl border border-violet-400/16 bg-[#130D24] p-6 transition-transform duration-200 hover:-translate-y-1">
                <UniversalHubVisual />
                <h3 className="mt-5 font-display text-lg font-semibold text-white">Universal AI Integration</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#B4B0C2]">
                  Connect Gemini, OpenAI, Groq, OpenRouter, Together AI, or private proxies behind a single control plane.
                </p>
              </div>

              <div className="biz-card-rim group rounded-2xl border border-violet-400/16 bg-[#130D24] p-6 transition-transform duration-200 hover:-translate-y-1">
                <CustomEndpointVisual />
                <h3 className="mt-5 font-display text-lg font-semibold text-white">Custom API Endpoints</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#B4B0C2]">
                  Configure base URLs, bearer credentials, organization IDs, API formats, and validated custom JSON headers.
                </p>
              </div>

              <div className="biz-card-rim group rounded-2xl border border-violet-400/16 bg-[#130D24] p-6 transition-transform duration-200 hover:-translate-y-1 md:col-span-2 lg:col-span-1">
                <MultiModelVisual />
                <h3 className="mt-5 font-display text-lg font-semibold text-white">Multi-Model Management</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#B4B0C2]">
                  Organize reasoning, coding, fast-response, and custom models with search, filters, and workspace defaults.
                </p>
              </div>

              {/* Row 2 - asymmetric wide + medium + medium */}
              <div className="biz-card-rim group rounded-2xl border border-violet-400/16 bg-[#130D24] p-6 transition-transform duration-200 hover:-translate-y-1 lg:col-span-2">
                <div className="grid items-center gap-6 md:grid-cols-2">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-white">Intelligent Conversations</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#B4B0C2]">
                      Work inside a structured AI Playground featuring history switching, formatted code blocks,
                      regenerated responses, copy actions, and instant model changes mid-workflow.
                    </p>
                    <button
                      type="button"
                      onClick={() => onEnterDashboard('playground')}
                      className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-violet-300 transition-colors hover:text-white"
                    >
                      Try AI Playground
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <WaveformVisual />
                </div>
              </div>

              <div className="biz-card-rim group rounded-2xl border border-violet-400/16 bg-[#130D24] p-6 transition-transform duration-200 hover:-translate-y-1">
                <KnowledgeVisual />
                <h3 className="mt-4 font-display text-lg font-semibold text-white">Business Knowledge Assistant</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#B4B0C2]">
                  Keep company profiles, service catalogs, FAQs, and policies ready as structured workspace context.
                </p>
              </div>

              <div className="biz-card-rim group rounded-2xl border border-violet-400/16 bg-[#130D24] p-6 transition-transform duration-200 hover:-translate-y-1 lg:col-span-3">
                <div className="grid items-center gap-8 md:grid-cols-12">
                  <div className="md:col-span-5">
                    <h3 className="font-display text-xl font-semibold text-white">Conversation Analytics</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#B4B0C2]">
                      Review request activity, provider share, daily conversation trends, and customer sentiment
                      summaries clearly separated as workspace insights.
                    </p>
                    <button
                      type="button"
                      onClick={() => onEnterDashboard('analytics')}
                      className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-violet-300 transition-colors hover:text-white"
                    >
                      View Analytics Dashboard
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="md:col-span-7">
                    <AnalyticsBarsVisual />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="relative overflow-hidden border-y border-violet-400/12 bg-[#0D091A]/70 py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <div className="text-center">
              <p className="text-sm font-medium text-violet-300">How It Works</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Three clear steps to your unified AI workspace.
              </h2>
            </div>

            <div className="relative mt-14 grid gap-6 md:grid-cols-3">
              {/* Connecting hairline on desktop */}
              <div
                className="pointer-events-none absolute left-16 right-16 top-11 hidden h-px bg-gradient-to-r from-violet-500/10 via-violet-400/45 to-violet-500/10 md:block"
                aria-hidden="true"
              />

              {[
                {
                  num: '01',
                  title: 'Connect your AI provider.',
                  desc: 'Add a preset provider or register any custom OpenAI-compatible endpoint with masked API key fields and connection testing.',
                  icon: KeyRound,
                },
                {
                  num: '02',
                  title: 'Choose your preferred model.',
                  desc: 'Browse available reasoning, coding, and fast-response models across providers and set workspace defaults.',
                  icon: Layers,
                },
                {
                  num: '03',
                  title: 'Start intelligent conversations.',
                  desc: 'Draft strategies, review customer feedback, and query your business knowledge notes inside the AI Playground.',
                  icon: MessageSquareText,
                },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.num}
                    className="relative rounded-2xl border border-violet-400/16 bg-[#130D24] p-7"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-600/15 text-violet-200">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="font-mono text-2xl font-medium text-violet-300/60 tabular-nums">
                        {step.num}
                      </span>
                    </div>
                    <h3 className="mt-6 font-display text-lg font-semibold text-white">{step.title}</h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#B4B0C2]">{step.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Solutions & About (Editorial Split inspired by AgentAI & Digital Designer) */}
        <section id="solutions" className="py-24 sm:py-28">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p className="text-sm font-medium text-violet-300">Solutions</p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl" style={{ textWrap: 'balance' }}>
                  Built for teams that refuse vendor lock-in.
                </h2>
                <p className="mt-4 text-base leading-relaxed text-[#B4B0C2]">
                  Route fast operational triage to low-latency models while keeping deep executive planning
                  and private policy workflows on your preferred gateways.
                </p>

                <button
                  type="button"
                  onClick={() => onEnterDashboard('providers')}
                  className="mt-8 inline-flex items-center gap-2 rounded-xl border border-violet-400/30 bg-violet-600/12 px-5 py-2.5 text-sm font-semibold text-violet-100 transition-colors hover:bg-violet-600/22"
                >
                  Inspect Custom Provider Setup
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
                {[
                  {
                    icon: SlidersHorizontal,
                    title: 'Operations & Leadership',
                    desc: 'Standardize strategy briefs, meeting syntheses, and quarterly plans with reusable company knowledge cards.',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Security-Minded IT Teams',
                    desc: 'Keep credentials masked across UI surfaces, document endpoint formats clearly, and isolate org headers.',
                  },
                ].map((sol) => {
                  const Icon = sol.icon;
                  return (
                    <div key={sol.title} className="rounded-2xl border border-violet-400/16 bg-[#130D24] p-7">
                      <Icon className="h-5 w-5 text-violet-300" aria-hidden="true" />
                      <h3 className="mt-4 font-display text-lg font-semibold text-white">{sol.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#B4B0C2]">{sol.desc}</p>
                    </div>
                  );
                })}

                <div
                  id="about"
                  className="rounded-2xl border border-violet-400/16 bg-gradient-to-br from-[#1B1230] to-[#130D24] p-7 sm:col-span-2"
                >
                  <p className="text-xs font-medium text-violet-300">About BizMind AI</p>
                  <h3 className="mt-2 font-display text-2xl font-semibold leading-snug text-white">
                    "Good business AI feels transparent—your models, your endpoints, your rules."
                  </h3>
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#B4B0C2]">
                    This interactive frontend preview demonstrates the complete BizMind AI workspace experience
                    using deterministic demonstration data. No real API keys are requested or transmitted.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#CFCBE0]">
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" /> Multi-format endpoint config
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" /> Masked credential views
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" /> Full dark & light themes
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Final CTA with Curved Purple Horizon */}
        <section className="relative overflow-hidden py-24 sm:py-32">
          <div
            className="pointer-events-none absolute left-1/2 bottom-0 h-[420px] w-[980px] -translate-x-1/2 rounded-full border-t border-violet-300/30 opacity-75"
            style={{
              background: 'radial-gradient(50% 60% at 50% 100%, rgba(124,58,237,0.34), rgba(8,6,17,0) 75%)',
            }}
            aria-hidden="true"
          />
          <div className="relative mx-auto max-w-3xl px-5 text-center sm:px-6">
            <h2 className="font-display text-[clamp(2.1rem,4.5vw,3.5rem)] font-bold tracking-tight text-white">
              Your AI ecosystem starts here.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base text-[#B4B0C2]">
              Step into the interactive BizMind AI workspace to test custom providers, explore the model
              library, and run conversations in the Playground.
            </p>
            <div className="mt-8">
              <button
                type="button"
                onClick={() => onEnterDashboard('overview')}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-7 py-3.5 text-sm font-semibold text-white shadow-[0_0_36px_rgba(124,58,237,0.5)] transition-transform duration-150 hover:-translate-y-0.5 hover:from-violet-500 hover:to-indigo-500"
              >
                Explore BizMind AI
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-violet-400/14 bg-[#080611] py-14">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <BrandMark />
              <p className="max-w-xs text-sm leading-relaxed text-[#A1A1AA]">
                Your Business. Your AI. Your Intelligence. Unified workspace for managing AI providers,
                models, knowledge, and business conversations.
              </p>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-white">Product</h3>
              <ul className="mt-3 space-y-2 text-sm text-[#A1A1AA]">
                <li><button type="button" onClick={() => onEnterDashboard('overview')} className="hover:text-white">Overview Dashboard</button></li>
                <li><button type="button" onClick={() => onEnterDashboard('playground')} className="hover:text-white">AI Playground</button></li>
                <li><button type="button" onClick={() => onEnterDashboard('providers')} className="hover:text-white">AI Providers</button></li>
                <li><button type="button" onClick={() => onEnterDashboard('models')} className="hover:text-white">Model Library</button></li>
              </ul>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-white">Resources</h3>
              <ul className="mt-3 space-y-2 text-sm text-[#A1A1AA]">
                <li>
                  <button
                    type="button"
                    onClick={() => onEnterDashboard('support')}
                    className="hover:text-white"
                  >
                    Documentation
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      setInfoModal({
                        title: 'Privacy Overview',
                        body: 'BizMind AI runs strictly as a frontend demonstration workspace. No personal data, chat transcripts, or API keys are transmitted to external servers.',
                      })
                    }
                    className="hover:text-white"
                  >
                    Privacy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      setInfoModal({
                        title: 'Terms of Demonstration Use',
                        body: 'This preview uses mock metrics and simulated assistant responses. Do not paste production API keys or confidential business records.',
                      })
                    }
                    className="hover:text-white"
                  >
                    Terms
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-white">Contact</h3>
              <ul className="mt-3 space-y-2 text-sm text-[#A1A1AA]">
                <li>hello@bizmind-demo.app</li>
                <li>Mon–Fri · 08:00–20:00 UTC</li>
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      setInfoModal({
                        title: 'Contact BizMind AI',
                        body: 'For enterprise architecture inquiries or custom endpoint questions, reach out at hello@bizmind-demo.app or open Help & Support inside the dashboard.',
                      })
                    }
                    className="text-violet-300 hover:text-white"
                  >
                    Send an inquiry →
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-violet-400/12 pt-6 text-xs text-[#8E89A0] sm:flex-row sm:items-center">
            <span>© 2026 BizMind AI. All rights reserved.</span>
            <span>Interactive frontend preview using demonstration data.</span>
          </div>
        </div>
      </footer>

      {/* Sign In Demo Modal */}
      {signInOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signin-title"
        >
          <div className="biz-card-rim w-full max-w-md rounded-2xl border border-violet-400/25 bg-[#130D24] p-7 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 id="signin-title" className="font-display text-xl font-bold text-white">
                  Sign in to BizMind AI
                </h2>
                <p className="mt-1 text-sm text-[#B4B0C2]">
                  Enter the demonstration workspace with no real credentials required.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSignInOpen(false)}
                aria-label="Close sign in dialog"
                className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-violet-500/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleDemoSignIn} className="mt-6 space-y-4">
              <div>
                <label htmlFor="demo-email" className="block text-xs font-medium text-[#CFCBE0]">
                  Workspace Email
                </label>
                <input
                  id="demo-email"
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[#0D091A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-violet-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500"
              >
                Continue to Workspace
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Info Modal for Footer links */}
      {infoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-info-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-violet-400/25 bg-[#130D24] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <h2 id="footer-info-title" className="font-display text-lg font-semibold text-white">
                {infoModal.title}
              </h2>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                aria-label="Close dialog"
                className="rounded-lg p-1 text-[#A1A1AA] hover:bg-violet-500/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#CFCBE0]">{infoModal.body}</p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
