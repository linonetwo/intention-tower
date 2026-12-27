import { useEffect, useRef, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Direction } from '../scene/useSceneMovement';

export function MicroControlPad({ steer, size = 88 }: { steer: (direction: Direction | null) => void; size?: number }) {
  const { t } = useTranslation();
  const pointer = useRef<number | null>(null);
  const knob = useRef<HTMLSpanElement>(null);
  function drag(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    const distance = Math.hypot(x, y);
    const radius = size * .26;
    const scale = radius / Math.max(radius, distance);
    knob.current!.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
    steer(distance < size * .1 ? null : Math.abs(x) >= Math.abs(y) ? x < 0 ? 'left' : 'right' : y < 0 ? 'up' : 'down');
  }
  function release(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    knob.current!.style.transform = '';
    steer(null);
  }
  useEffect(() => {
    const reset = () => {
      pointer.current = null;
      if (knob.current) knob.current.style.transform = '';
      steer(null);
    };
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      reset();
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [steer]);

  return <div data-testid="scene-joystick" data-tutorial="scene-joystick" role="group" aria-label={t('micro.pad')}
    onPointerDown={event => {
      if (pointer.current !== null || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      pointer.current = event.pointerId;
      drag(event);
    }}
    onPointerMove={drag} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    style={{ position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)', width: size, height: size, boxSizing: 'border-box',
      borderRadius: '50%', background: '#fff7dce8', border: '1px solid #b79861', touchAction: 'none',
      userSelect: 'none', display: 'grid', placeItems: 'center', color: '#755731' }}>
    <svg aria-hidden="true" viewBox="0 0 86 86" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <path fill="currentColor" d="M37 13l6-7 6 7zM37 73l6 7 6-7zM13 37l-7 6 7 6zM73 37l7 6-7 6z"/>
    </svg>
    <span ref={knob} style={{ width: size * .43, height: size * .43, borderRadius: '50%', background: '#658978',
      boxShadow: 'inset 0 2px 3px #fff8, 0 3px 5px #533a2355', pointerEvents: 'none' }} />
  </div>;
}
