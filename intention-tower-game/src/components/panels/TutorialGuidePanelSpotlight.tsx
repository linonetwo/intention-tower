import { useLayoutEffect, useRef, type RefObject } from 'react';

export function TutorialSpotlight({ target, guide }: {
  target: string;
  guide: RefObject<HTMLDivElement | null>;
}) {
  const hole = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const mask = hole.current!;
    const card = guide.current!;
    let frame: number;
    let previous = '';
    let lastControl: Element | null = null;
    const selector = `[data-tutorial="${target}"], [data-testid="${target}"]`;
    // Sprites move via transforms even when neither their size nor the DOM changes.
    const track = () => {
      frame = requestAnimationFrame(track);
      let control = document.querySelector(selector);
      if (target === 'actor-control' && !control) {
        // The compact dock only mounts the character toggle while its menu is open.
        control = document.querySelector('[data-tutorial="actor-toggle"]') ?? document.querySelector('[data-testid="dock-more"]');
      }
      const scroller = control?.closest('[data-testid="dialogue-scroll-content"]');
      const bounds = scroller?.getBoundingClientRect();
      if (control !== lastControl && control && scroller && bounds) {
        const button = control.getBoundingClientRect();
        if (button.top < bounds.top) scroller.scrollTop += button.top - bounds.top;
        else if (button.bottom > bounds.bottom) scroller.scrollTop += button.bottom - bounds.bottom;
      }
      lastControl = control;
      const rect = control?.getBoundingClientRect();
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (!rect || !rect.width || !rect.height || rect.bottom <= (bounds?.top ?? 0) || rect.top >= (bounds?.bottom ?? h) || rect.right <= 0 || rect.left >= w) {
        if (!mask.hidden) {
          mask.hidden = true;
          card.style.removeProperty('top');
          previous = '';
        }
        return;
      }
      const left = Math.round(rect.left) - 5;
      const top = Math.round(rect.top) - 5;
      const width = Math.round(rect.width) + 10;
      const height = Math.round(rect.height) + 10;
      const cardRect = card.getBoundingClientRect();
      const key = [left, top, width, height, cardRect.width, cardRect.height, w, h].join(':');
      if (key === previous) return;
      previous = key;
      mask.hidden = false;
      Object.assign(mask.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      const base = h < 540 ? 65 : 74;
      const overlaps = left < cardRect.right && left + width > cardRect.left && top < base + cardRect.height + 8 && top + height > base;
      const below = top + height + 10;
      card.style.top = `${overlaps ? Math.min(below, h - cardRect.height - 6) : base}px`;
    };
    track();
    return () => {
      cancelAnimationFrame(frame);
      card.style.removeProperty('top');
    };
  }, [target, guide]);

  return <div ref={hole} hidden aria-hidden="true" data-testid="tutorial-spotlight" data-target={target}
    style={{ position: 'fixed', zIndex: 25, pointerEvents: 'none', borderRadius: 16,
      boxShadow: '0 0 0 3px #ffcd61, 0 0 0 150vmax rgba(42,31,20,.32)' }} />;
}
