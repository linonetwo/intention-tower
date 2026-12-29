import type { WorldEvent, WorldState } from '../types/backend';
import { i18n } from '../i18n';
import { presentationId } from '../data/levels/allLevels';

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
export function playMetronomeEvents(events: WorldEvent[], world?: WorldState) {
  let board: 'food' | 'catnip' | undefined;
  if (world && presentationId(world.level_id) === 'smart-cat') for (const event of events) {
    if ('CommandExecuted' in event) {
      const command = event.CommandExecuted;
      if (command.actor_id !== 'trainer' || command.target_id !== 'cat-billi') continue;
      if (command.command_id === 'demonstrate-press') board = 'food';
      if (command.command_id === 'demonstrate-catnip-press') board = 'catnip';
    } else if ('ActionExecuted' in event && event.ActionExecuted.character_id === 'cat-billi') {
      const schema = world.characters['cat-billi']?.mind_graph.nodes[event.ActionExecuted.instance_id]?.schema_id;
      if (schema === 'it:concept/press-button') board = 'food';
      if (schema === 'it:concept/press-catnip-button') board = 'catnip';
    }
  }
  const executed = events.filter(event => 'CommandExecuted' in event).map(event => event.CommandExecuted.command_id);
  const command = executed.reverse().find(id => id === 'ring-bell' || id === 'ring-slow-metronome' || id === 'probe-both');
  if ((!command && !board) || metronomeMuted() || typeof Audio === 'undefined') return;
  stopMetronome();
  player ??= new Audio();
  const language = i18n.language.startsWith('zh') ? 'zh' : 'en';
  player.src = board ? `/audio/button-${board}-${language}.wav` : `/audio/metronome-${command === 'ring-slow-metronome' ? 'slow' : 'fast'}.wav`;
  // Audio is optional presentation. Browser permission rejection must never
  // reject a committed gameplay action or manufacture a successful cue.
  void player.play().catch(() => {});
}
