import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { BrandMark } from '@/components/common/BrandMark';
import { cn } from '@/lib/utils';

export type NavigationSection = { title: string; href: string; isActive?: boolean };

export function HeroButton({ label, onClick, large = false }: {
  label: string;
  onClick?: () => void;
  large?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} className={cn(
      'group relative flex w-fit cursor-pointer items-center overflow-hidden rounded-full bg-neutral-950 text-sm font-medium text-white transition-all duration-500 dark:bg-white dark:text-black',
      large ? 'h-12 ps-6 pe-14 hover:ps-14 hover:pe-6' : 'h-10 ps-4 pe-12 hover:ps-12 hover:pe-4'
    )}>
      {label}
      <span className={cn('absolute right-1 grid place-items-center rounded-full bg-white text-black transition-all duration-500 group-hover:rotate-45 dark:bg-black dark:text-white',
        large ? 'size-10 group-hover:right-[calc(100%-44px)]' : 'size-8 group-hover:right-[calc(100%-36px)]')}>
        <ArrowUpRight size={16} />
      </span>
    </button>
  );
}

export default function Header({ navigationData, onStart }: {
  navigationData: NavigationSection[];
  onStart?: () => void;
}) {
  const [sticky, setSticky] = useState(false);
  const [active, setActive] = useState('#home');
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const onScroll = () => {
      setSticky(window.scrollY >= 50);
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      const current = [...navigationData].reverse().find(({ href }) => {
        const section = document.getElementById(href.slice(1));
        return section && (atEnd || section.getBoundingClientRect().top <= 100);
      });
      setActive(current?.href ?? '#home');
    };
    const desktop = window.matchMedia('(min-width: 64rem)');
    const close = () => menu.current?.close();
    onScroll();
    window.addEventListener('scroll', onScroll);
    desktop.addEventListener('change', close);
    return () => {
      window.removeEventListener('scroll', onScroll);
      desktop.removeEventListener('change', close);
    };
  }, [navigationData]);

  const links = navigationData.map(item => (
    <a key={item.title} href={item.href} aria-current={active === item.href ? 'location' : undefined} onClick={() => menu.current?.close()}
      className={cn('rounded-full py-2 text-2xl font-medium text-neutral-600 hover:text-black lg:px-4 lg:text-sm lg:hover:bg-white dark:text-neutral-400 dark:hover:text-white lg:dark:hover:bg-black',
        (item.href === '#' ? item.isActive : active === item.href) && 'text-black lg:bg-white dark:text-white lg:dark:bg-black')}>
      {item.title}
    </a>
  ));
  const action = <HeroButton label="Get Started" onClick={() => {
    menu.current?.close();
    onStart?.();
  }} />;

  return (
    <motion.header initial={{ opacity: 0, y: -32 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: 'easeInOut' }}
      className="fixed inset-x-0 top-0 z-40 flex h-20 items-center justify-center px-4">
      <div className={cn('flex w-full max-w-6xl items-center justify-between gap-4 transition-all duration-500',
        sticky && 'rounded-full border border-neutral-500/20 bg-white/70 p-2.5 shadow-xl backdrop-blur-lg dark:bg-black/95')}>
        <a href="#home"><BrandMark /></a>
        <nav className="hidden rounded-full bg-neutral-100 p-0.5 lg:flex dark:bg-neutral-900">{links}</nav>
        <div className="hidden lg:block">{action}</div>
        <button type="button" aria-label="Open menu" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}
          className="rounded-full border border-neutral-500/30 p-2 lg:hidden"><Menu size={20} /></button>
      </div>
      <dialog ref={menu} aria-label="Navigation" className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-96 max-w-full bg-white p-6 text-black backdrop:bg-black/50 dark:bg-neutral-950 dark:text-white">
        <div className="flex items-center justify-between">
          <BrandMark />
          <button type="button" aria-label="Close menu" onClick={() => menu.current?.close()} className="rounded-full border border-neutral-500/30 p-2"><X size={18} /></button>
        </div>
        <nav className="my-8 flex flex-col items-start gap-3">{links}</nav>
        {action}
      </dialog>
    </motion.header>
  );
}
