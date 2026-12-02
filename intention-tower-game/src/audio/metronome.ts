import type { WorldEvent } from '../types/backend';

let player: HTMLAudioElement | undefined;
// Prime the same media element during a genuine gesture, before async Rust
// execution returns. A denied unlock simply leaves audio permission unchanged.
if (typeof document !== 'undefined') document.addEventListener('pointerdown', () => {
  if (typeof Audio === 'undefined' || player) return;
  player = new Audio('/audio/metronome-fast.wav');
  player.muted = true;
  const unlocking = player.play();
  player.pause();
  player.currentTime = 0;
  player.muted = false;
  void unlocking.catch(() => {});
}, { once: true });
export const metronomeMuted = () => localStorage.getItem('it-metronome-muted') === 'true';
export function stopMetronome() {
  if (player) { player.pause(); player.currentTime = 0; }
}
export function setMetronomeMuted(muted: boolean) {
  localStorage.setItem('it-metronome-muted', String(muted));
  if (muted) stopMetronome();
}
export function playMetronomeEvents(events: WorldEvent[]) {
  const executed = events.filter(event => 'CommandExecuted' in event).map(event => event.CommandExecuted.command_id);
  const command = executed.reverse().find(id => id === 'ring-bell' || id === 'ring-slow-metronome');
  if (!command || metronomeMuted() || typeof Audio === 'undefined') return;
  stopMetronome();
  player ??= new Audio();
  player.src = `/audio/metronome-${command === 'ring-bell' ? 'fast' : 'slow'}.wav`;
  // Audio is optional presentation. Browser permission rejection must never
  // reject a committed gameplay action or manufacture a successful cue.
  void player.play().catch(() => {});
}
