import { useEffect, useRef, useState } from 'react';
import ShapeWaves from './ShapeWaves';

// Keep the field interactive on browsers without a WebGPU adapter.
function CanvasWaves({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let x = -500, y = -500, last = 0, frame = 0;
    let visible = false;
    function move(event: PointerEvent) {
      const box = canvas.getBoundingClientRect();
      x = event.clientX - box.left;
      y = event.clientY - box.top;
    }
    const paint = (now: number) => {
      if (!reduced && visible) frame = requestAnimationFrame(paint);
      if (now && now - last < 40) return;
      last = now;
      const t = now / 1200;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      for (let j = 5; j < canvas.height; j += 10) {
        const offset = Math.sin(j / 65 + t);
        for (let i = 5; i < canvas.width; i += 10) {
          const distance = (x - i) ** 2 + (y - j) ** 2;
          const splash = Math.max(0, 1 - distance / 13000);
          const wave = Math.sin(i / 90 + offset + t) + Math.cos(j / 55 - i / 130 - t);
          ctx.globalAlpha = Math.min(1, 0.28 + wave * 0.11 + splash);
          if (wave > 0.7) ctx.fillRect(i - 3, j - 3, 6, 6);
          else {
            ctx.beginPath();
            if (wave < -0.5) {
              ctx.moveTo(i, j - 3);
              ctx.lineTo(i + 3, j + 3);
              ctx.lineTo(i - 3, j + 3);
            } else ctx.arc(i, j, 3, 0, 2 * Math.PI);
            ctx.fill();
          }
        }
      }
    };
    const resize = new ResizeObserver(() => {
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
      if (reduced) paint(0);
    });
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) paint(0);
    });
    resize.observe(canvas);
    observer.observe(canvas);
    if (!reduced) window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener('pointermove', move);
    };
  }, [reduced]);
  return <canvas ref={ref} className="block h-full w-full" />;
}

export default function HeroWaves() {
  const [fallback, setFallback] = useState(!('gpu' in navigator));
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return (
    <div aria-hidden className="hero-waves pointer-events-none absolute inset-0 -z-10 mix-blend-screen">
      {fallback ? <CanvasWaves reduced={reduced} /> :
        <ShapeWaves interactive={!reduced} paused={reduced} onError={() => setFallback(true)} />}
    </div>
  );
}
