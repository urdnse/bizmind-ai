import React from 'react';

interface BrandMarkProps {
  compact?: boolean;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ compact = false, className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <span
        className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 via-violet-600 to-indigo-700 text-white shadow-[0_0_24px_rgba(124,58,237,0.45)]"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.1">
          <path d="M12 3.5 20 8v8l-8 4.5L4 16V8l8-4.5Z" strokeLinejoin="round" />
          <path d="M12 8.2v7.6M8.3 10.2l7.4 3.6" strokeLinecap="round" opacity="0.92" />
        </svg>
      </span>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-950 dark:text-white">
          BizMind <span className="font-semibold text-violet-600 dark:text-violet-300">AI</span>
        </span>
      )}
    </span>
  );
};
