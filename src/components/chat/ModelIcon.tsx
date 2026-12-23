import { Box, Hexagon } from 'lucide-react';
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg';
import openai from '@lobehub/icons-static-svg/icons/openai.svg';
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg';
import groq from '@lobehub/icons-static-svg/icons/groq.svg';
import openrouter from '@lobehub/icons-static-svg/icons/openrouter.svg';
import together from '@lobehub/icons-static-svg/icons/together-color.svg';
import type { ProviderType } from '../../types/bizmind';

const providers: Partial<Record<ProviderType, string>> = {
  openai, groq, openrouter, 'google-gemini': gemini, 'together-ai': together,
};

export function ModelIcon({ name, provider }: { name: string; provider?: ProviderType }) {
  const src = provider ? providers[provider]
    : /^(Fable|Opus|Sonnet) /.test(name) ? claude
    : name.startsWith('GPT ') ? openai
    : name.startsWith('Gemini ') ? gemini : undefined;
  if (!src) {
    const Icon = provider ? Box : Hexagon;
    return <Icon size={17} className="shrink-0 text-violet-300" aria-hidden />;
  }
  return <img src={src} alt="" className={`size-[17px] shrink-0 object-contain ${[openai, groq, openrouter].includes(src) ? 'brightness-0 invert' : ''}`} />;
}
