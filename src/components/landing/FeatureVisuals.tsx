import React from 'react';

export const UniversalHubVisual: React.FC = () => (
  <svg viewBox="0 0 320 130" className="h-32 w-full" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.45" />
        <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle cx="160" cy="65" r="56" fill="url(#hubGlow)" />
    <path d="M56 38H116L134 56M56 92H116L134 74M264 38H204L186 56M264 92H204L186 74" stroke="rgba(196,181,253,0.32)" strokeWidth="1.2" />
    <circle cx="56" cy="38" r="7" fill="#1B1230" stroke="#A78BFA" strokeOpacity="0.6" />
    <circle cx="56" cy="92" r="7" fill="#1B1230" stroke="#38BDF8" strokeOpacity="0.6" />
    <circle cx="264" cy="38" r="7" fill="#1B1230" stroke="#A78BFA" strokeOpacity="0.6" />
    <circle cx="264" cy="92" r="7" fill="#1B1230" stroke="#C4B5FD" strokeOpacity="0.6" />
    <rect x="134" y="39" width="52" height="52" rx="14" fill="#1B1230" stroke="rgba(196,181,253,0.55)" strokeWidth="1.4" />
    <path d="M160 52 172 59v14l-12 7-12-7V59l12-7Z" fill="rgba(139,92,246,0.28)" stroke="#C4B5FD" strokeWidth="1.4" />
  </svg>
);

export const CustomEndpointVisual: React.FC = () => (
  <div className="flex h-32 w-full flex-col justify-center gap-2.5 px-2 font-mono text-[11px]" aria-hidden="true">
    <div className="flex items-center justify-between rounded-lg border border-violet-400/20 bg-[#0B0717]/80 px-3 py-2">
      <span className="text-violet-300/80">POST</span>
      <span className="truncate text-violet-100/85">/v1/chat/completions</span>
      <span className="text-sky-300">200</span>
    </div>
    <div className="flex items-center justify-between rounded-lg border border-violet-400/15 bg-[#0B0717]/55 px-3 py-2">
      <span className="text-violet-300/65">AUTH</span>
      <span className="text-violet-200/75">Bearer ••••••••••f4d2</span>
      <span className="text-violet-300/70">Masked</span>
    </div>
    <div className="flex items-center justify-between rounded-lg border border-violet-400/15 bg-[#0B0717]/40 px-3 py-1.5 text-[10px] text-violet-300/60">
      <span>FORMAT</span>
      <span>OpenAI-Compatible · Custom Headers</span>
    </div>
  </div>
);

export const MultiModelVisual: React.FC = () => (
  <div className="flex h-32 w-full items-center justify-center gap-3 px-1" aria-hidden="true">
    {[
      { name: 'Gemini 2.5 Pro', tier: 'Reasoning', active: true, h: 'h-20' },
      { name: 'GPT-4.1', tier: 'General', active: false, h: 'h-16' },
      { name: 'Llama 3.3 70B', tier: 'Instant', active: false, h: 'h-16' },
    ].map((item) => (
      <div
        key={item.name}
        className={`flex ${item.h} flex-1 flex-col justify-between rounded-xl border p-2.5 transition-transform duration-300 ${
          item.active
            ? 'border-violet-400/50 bg-violet-600/20 shadow-[0_0_24px_rgba(124,58,237,0.28)]'
            : 'border-violet-400/15 bg-[#0D091A]/75'
        }`}
      >
        <span className="h-1.5 w-8 rounded-full bg-violet-300/60" />
        <div>
          <div className="truncate text-[11px] font-semibold text-white">{item.name}</div>
          <div className="text-[10px] text-violet-200/65">{item.tier}</div>
        </div>
      </div>
    ))}
  </div>
);

export const WaveformVisual: React.FC = () => {
  const heights = [18, 28, 16, 38, 54, 30, 44, 24, 62, 42, 74, 52, 34, 60, 26, 46, 22, 34, 16];
  return (
    <div className="flex h-32 w-full items-center justify-center gap-1.5 px-2" aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          style={{ height: `${h}%` }}
          className={`w-1.5 rounded-full transition-opacity ${
            i === 10
              ? 'bg-gradient-to-t from-violet-600 via-violet-300 to-sky-300 shadow-[0_0_16px_rgba(167,139,250,0.8)]'
              : i >= 7 && i <= 13
                ? 'bg-gradient-to-t from-violet-700/70 to-violet-300/80'
                : 'bg-violet-400/25'
          }`}
        />
      ))}
    </div>
  );
};

export const KnowledgeVisual: React.FC = () => (
  <svg viewBox="0 0 320 130" className="h-32 w-full" fill="none" aria-hidden="true">
    <path
      d="M24 98 C 68 96, 86 64, 128 70 C 170 76, 184 36, 228 42 C 258 46, 276 28, 300 26"
      stroke="rgba(167,139,250,0.75)"
      strokeWidth="2"
      fill="none"
    />
    <path
      d="M24 98 C 68 96, 86 64, 128 70 C 170 76, 184 36, 228 42 C 258 46, 276 28, 300 26 L 300 116 L 24 116 Z"
      fill="rgba(124,58,237,0.12)"
    />
    <circle cx="128" cy="70" r="4.5" fill="#C4B5FD" />
    <circle cx="228" cy="42" r="5" fill="#38BDF8" />
    <circle cx="228" cy="42" r="11" stroke="rgba(56,189,248,0.35)" />
  </svg>
);

export const AnalyticsBarsVisual: React.FC = () => {
  const bars = [38, 52, 44, 62, 56, 88, 66, 48];
  return (
    <div className="flex h-32 w-full items-end justify-between gap-2 px-3 pb-2" aria-hidden="true">
      {bars.map((val, i) => (
        <div key={i} className="flex h-full flex-1 items-end">
          <div
            style={{ height: `${val}%` }}
            className={`w-full rounded-t-lg ${
              i === 5
                ? 'bg-gradient-to-b from-violet-300 via-violet-500 to-violet-900 shadow-[0_0_24px_rgba(139,92,246,0.55)]'
                : 'bg-gradient-to-b from-violet-400/30 to-violet-950/60'
            }`}
          />
        </div>
      ))}
    </div>
  );
};
