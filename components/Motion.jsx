'use client';
// Entrance and count-up animations for every page. All of it is skipped when the
// visitor's device asks for reduced motion. The effects themselves are in app/dashboard.css.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const stillMotion = () =>
  typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const TARGETS = [
  '.freshbar', '.filterbar', '.datanote', '.kpi', '.stat', '.bi-box', '.panel',
  '.table-tools', '.segmented', '.report-links > a',
].join(',');

// Reveals each card the first time it scrolls into view.
export default function Motion() {
  useBrowserLayoutEffect(() => {
    if (stillMotion() || !window.IntersectionObserver) return;
    const seen = new WeakSet(),
      timers = new Set();
    const viewer = new IntersectionObserver((entries) => {
      entries
        .filter((e) => e.isIntersecting)
        .forEach(({ target }, i) => {
          const delay = Math.min(i, 9) * 60;
          viewer.unobserve(target);
          target.style.setProperty('--delay', delay + 'ms');
          target.dataset.reveal = 'in';
          target.dispatchEvent(new CustomEvent('kf:reveal', { detail: delay }));
          const timer = setTimeout(() => {
            target.dataset.reveal = 'done';
            timers.delete(timer);
          }, delay + 2200);
          timers.add(timer);
        });
    });
    const scan = () => {
      for (const el of document.querySelectorAll(TARGETS)) {
        if (seen.has(el)) continue;
        seen.add(el);
        el.dataset.reveal = 'wait';
        viewer.observe(el);
      }
    };
    scan();
    const changes = new MutationObserver((records) => {
      if (records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1))) scan();
    });
    changes.observe(document.body, { childList: true, subtree: true });
    return () => {
      changes.disconnect();
      viewer.disconnect();
      timers.forEach(clearTimeout);
      document.querySelectorAll('[data-reveal]').forEach((el) => delete el.dataset.reveal);
    };
  }, []);
  return null;
}

// Counts from the previous figure to the new one, always ending on the exact value.
export function useCountUp(target) {
  const numeric = typeof target === 'number' && Number.isFinite(target);
  const [shown, setShown] = useState(target);
  const current = useRef(0);
  useBrowserLayoutEffect(() => {
    let frame, began;
    const finish = () => {
      current.current = numeric ? target : 0;
      setShown(target);
    };
    if (!numeric || stillMotion() || document.hidden) return finish();
    const start = current.current,
      digits = Number.isInteger(target) ? 0 : 2;
    const step = (now) => {
      began ??= now;
      const p = Math.min(1, (now - began) / 900);
      if (p === 1) return finish();
      current.current = Number((start + (target - start) * (1 - (1 - p) ** 3)).toFixed(digits));
      setShown(current.current);
      frame = requestAnimationFrame(step);
    };
    setShown(start);
    frame = requestAnimationFrame(step);
    // Never leave a part-counted figure on screen if the browser pauses animation frames.
    const guard = setTimeout(() => {
      cancelAnimationFrame(frame);
      finish();
    }, 1300);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(guard);
    };
  }, [target]);
  return numeric ? shown : target;
}

export function Count({ value, format }) {
  return format(useCountUp(value));
}
