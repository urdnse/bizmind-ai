import React, { useState } from 'react';
import { BookOpen, ChevronDown, Send, ShieldCheck, Server } from 'lucide-react';
import type { DashboardRoute } from '../../types/bizmind';

interface SupportViewProps {
  onNavigate: (route: DashboardRoute) => void;
  onSendFeedback: (subject: string) => void;
}

const FAQS = [
  {
    q: 'How do custom OpenAI-compatible endpoints work?',
    a: 'Supply a display name, your gateway base URL (for example https://proxy.example.com/v1), a placeholder key, model identifier, and any required custom JSON headers. BizMind AI separates API format metadata so non-OpenAI schemas remain clearly documented.',
  },
  {
    q: 'Are real API calls made from this preview?',
    a: 'No. This frontend-only demonstration runs entirely with mock data, simulated connection checks, and local assistant responses. Never enter real production API keys.',
  },
  {
    q: 'Can I switch models without losing conversation context?',
    a: 'Yes. Inside the AI Playground, change the model selector at the top bar at any time and continue prompting within the same conversation thread.',
  },
];

export const SupportView: React.FC<SupportViewProps> = ({ onNavigate, onSendFeedback }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      setError('Please enter both a subject and message.');
      return;
    }
    onSendFeedback(subject.trim());
    setSubject('');
    setMessage('');
    setError('');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
          Help & Support
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
          Setup guides, custom endpoint documentation, and demonstration workspace support.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {[
          {
            icon: Server,
            title: 'Custom Providers Guide',
            desc: 'Configure base URLs, API formats, and optional custom JSON headers.',
            action: () => onNavigate('providers'),
            cta: 'Open Providers',
          },
          {
            icon: BookOpen,
            title: 'Knowledge Base Tips',
            desc: 'Organize company profiles, FAQs, and policies for clearer context.',
            action: () => onNavigate('knowledge'),
            cta: 'Open Knowledge',
          },
          {
            icon: ShieldCheck,
            title: 'Security & Key Masking',
            desc: 'Review redaction defaults and workspace history controls.',
            action: () => onNavigate('settings'),
            cta: 'Open Settings',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="biz-surface flex flex-col justify-between rounded-2xl p-5">
              <div>
                <Icon className="h-5 w-5 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                <h2 className="mt-3 font-display text-base font-semibold text-slate-950 dark:text-white">
                  {card.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#B4B0C2]">
                  {card.desc}
                </p>
              </div>
              <button
                type="button"
                onClick={card.action}
                className="mt-4 self-start text-xs font-semibold text-violet-600 hover:underline dark:text-violet-300"
              >
                {card.cta} →
              </button>
            </div>
          );
        })}
      </div>

      {/* FAQs */}
      <section className="biz-surface rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          Frequently Asked Questions
        </h2>
        <div className="mt-4 divide-y divide-violet-400/12">
          {FAQS.map((faq, idx) => {
            const open = openIdx === idx;
            return (
              <div key={faq.q} className="py-3.5 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => setOpenIdx(open ? null : idx)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-slate-950 dark:text-white"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {open && (
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-[#B4B0C2]">
                    {faq.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Contact Form */}
      <section className="biz-surface rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          Contact Support
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#A1A1AA]">
          Send a simulated message or feature note (no external email is transmitted).
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="sup-subject" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Subject
            </label>
            <input
              id="sup-subject"
              type="text"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setError('');
              }}
              placeholder="Question about custom API headers"
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="sup-msg" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
              Message
            </label>
            <textarea
              id="sup-msg"
              rows={4}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setError('');
              }}
              placeholder="Describe how we can help..."
              className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
            />
          </div>
          {error && <p className="text-xs text-rose-500">{error}</p>}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            Send Message
          </button>
        </form>
      </section>
    </div>
  );
};
