import { lazy, Suspense } from 'react';
import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { HeroButton } from './header';

const HeroWaves = lazy(() => import('./HeroWaves'));

export type AvatarList = { image: string };

const fallbackPortraits = [
  '1494790108377-be9c29b29330', '1500648767791-00dcc994a43e',
  '1534528741775-53994a69daeb', '1506794778202-cad84cf45f1d',
];

export default function HeroSection({ avatarList, onStart }: {
  avatarList: AvatarList[];
  onStart?: () => void;
}) {
  const reveal = (delay: number) => ({
    initial: { opacity: 0, y: 32 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 1, delay, ease: 'easeInOut' as const },
  });

  return (
    <section className="relative px-4 pt-6 pb-6 md:pt-20 md:pb-10">
      <div aria-hidden className="absolute inset-x-0 top-24 -z-10 h-full [mask-image:linear-gradient(black_55%,transparent_80%)] rounded-full bg-linear-to-r from-sky-100 via-white to-amber-100 blur-3xl dark:from-slate-800 dark:via-black dark:to-stone-700" />
      {onStart && (
        <Suspense fallback={null}>
          <HeroWaves />
        </Suspense>
      )}
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-8">
        <div className="flex flex-col items-center gap-4 text-center sm:gap-6">
          <motion.h1 {...reveal(0)} className="text-5xl leading-14 font-medium tracking-tight text-balance md:text-7xl md:leading-20 lg:text-8xl lg:leading-24">
            {onStart ? <>Your AI models in <em className="block">one workspace</em></> :
              <>Building bold brands with <em>thoughtful design</em></>}
          </motion.h1>
          <motion.p {...reveal(0.1)} className="max-w-2xl text-base text-pretty text-neutral-600 dark:text-neutral-400">
            {onStart ? 'Chat with BizMind Ultra or connect your own models.' :
              "At shadcn space, we help small startups tackle the world's biggest challenges with tailored solutions, guiding you from strategy to success in a competitive market."}
          </motion.p>
        </div>
        <motion.div {...reveal(0.2)} className="flex flex-col items-center justify-center gap-8 md:flex-row">
          <HeroButton large label="Get Started" onClick={onStart} />
          <div className="flex items-center gap-5 sm:gap-7">
            <ul className="flex" aria-hidden>
              {avatarList.map(({ image }, index) => (
                <li key={image} className="-mr-2 transition-transform hover:-translate-y-1">
                  <img src={image} alt="" width={40} height={40} className="size-10 rounded-full border-2 border-white object-cover"
                    onError={event => {
                      if (event.currentTarget.src === image) {
                        event.currentTarget.src = `https://images.unsplash.com/photo-${fallbackPortraits[index % 4]}?w=96&h=96&fit=crop&crop=faces`;
                      }
                    }} />
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-1">
              <div aria-hidden className="flex gap-1 text-amber-400">
                {Array.from({ length: 5 }, (_, i) => <Star key={i} size={16} fill="currentColor" />)}
              </div>
              <p className="text-xs text-neutral-600 sm:text-sm dark:text-neutral-400">
                {onStart ? 'Free to try' : 'Trusted by 1000+ clients'}
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
