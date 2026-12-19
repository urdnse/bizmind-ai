import React from 'react';
import type { ProviderType } from '../../types/bizmind';

interface ProviderBadgeProps {
  type: ProviderType;
  size?: 'sm' | 'md' | 'lg';
}

const STYLES: Record<ProviderType, { bg: string; fg: string; ring: string; label: string }> = {
  'google-gemini': {
    bg: 'bg-violet-500/15',
    fg: 'text-violet-600 dark:text-violet-300',
    ring: 'border-violet-400/25',
    label: 'G',
  },
  openai: {
    bg: 'bg-sky-500/15',
    fg: 'text-sky-600 dark:text-sky-300',
    ring: 'border-sky-400/25',
    label: 'OA',
  },
  groq: {
    bg: 'bg-indigo-500/15',
    fg: 'text-indigo-600 dark:text-indigo-300',
    ring: 'border-indigo-400/25',
    label: 'GQ',
  },
  openrouter: {
    bg: 'bg-fuchsia-500/15',
    fg: 'text-fuchsia-600 dark:text-fuchsia-300',
    ring: 'border-fuchsia-400/25',
    label: 'OR',
  },
  'together-ai': {
    bg: 'bg-purple-500/15',
    fg: 'text-purple-600 dark:text-purple-300',
    ring: 'border-purple-400/25',
    label: 'TG',
  },
  'custom-openai': {
    bg: 'bg-cyan-500/15',
    fg: 'text-cyan-600 dark:text-cyan-300',
    ring: 'border-cyan-400/25',
    label: 'API',
  },
};

export const ProviderBadge: React.FC<ProviderBadgeProps> = ({ type, size = 'md' }) => {
  const s = STYLES[type] || STYLES['custom-openai'];
  const dim =
    size === 'sm' ? 'h-8 w-8 text-[11px] rounded-lg' : size === 'lg' ? 'h-11 w-11 text-xs rounded-xl' : 'h-9 w-9 text-[11px] rounded-lg';

  return (
    <span
      className={`inline-flex items-center justify-center border font-mono font-medium shrink-0 ${dim} ${s.bg} ${s.fg} ${s.ring}`}
      aria-hidden="true"
    >
      {type === 'google-gemini' ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
          <path d="M12 2.5C12.9 7.8 16.2 11.1 21.5 12C16.2 12.9 12.9 16.2 12 21.5C11.1 16.2 7.8 12.9 2.5 12C7.8 11.1 11.1 7.8 12 2.5Z" />
        </svg>
      ) : type === 'openai' ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="7.2" />
          <path d="M12 4.8v14.4M5.8 8.4l12.4 7.2M18.2 8.4 5.8 15.6" strokeOpacity="0.65" />
        </svg>
      ) : type === 'custom-openai' ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M4 12h4l2.5-6 3 12L16 12h4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        s.label
      )}
    </span>
  );
};
