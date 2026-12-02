import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { playMetronomeEvents, setMetronomeMuted, stopMetronome } from './metronome';
afterEach(() => { setMetronomeMuted(false); vi.unstubAllGlobals(); });
it('uses the same player for genuine board demonstrations and Billi executions, never feeding or selection', async () => {
  vi.resetModules();
  const sounds = [], created = vi.fn();
  vi.stubGlobal('Audio', class { constructor() { created(); } pause() {} currentTime = 0; src = ''; play() { sounds.push(this.src); return Promise.resolve(); } });
  const audio = await import('./metronome');
  const { i18n } = await import('../i18n');
  await i18n.changeLanguage('en');
  const world = { level_id: 'smart-cat', characters: { 'cat-billi': { mind_graph: { nodes: { a: { schema_id: 'it:concept/press-button' }, b: { schema_id: 'it:concept/press-catnip-button' } } } } } };
  const command = (id, actor = 'trainer') => ({ CommandExecuted: { command_id: id, actor_id: actor, target_id: 'cat-billi' } });
  audio.playMetronomeEvents([command('offer-catnip'), command('reward-press'), command('demonstrate-press', 'outsider'), { ActionSelected: { character_id: 'cat-billi', instance_id: 'a' } }], world);
  expect(sounds).toEqual([]);
  audio.playMetronomeEvents([command('demonstrate-press')], world);
  audio.playMetronomeEvents([{ ActionExecuted: { character_id: 'cat-billi', instance_id: 'b' } }], world);
  audio.playMetronomeEvents([{ ActionExecuted: { character_id: 'trainer', instance_id: 'a' } }], world);
  expect(sounds).toEqual(['/audio/button-food-en.wav', '/audio/button-catnip-en.wav']);
  expect(created).toHaveBeenCalledOnce();
  audio.setMetronomeMuted(true);
  audio.playMetronomeEvents([command('demonstrate-catnip-press')], world);
  expect(sounds).toHaveLength(2);
  audio.setMetronomeMuted(false);
  await i18n.changeLanguage('zh-CN');
  audio.playMetronomeEvents([command('demonstrate-catnip-press')], world);
  expect(sounds.at(-1)).toBe('/audio/button-catnip-zh.wav');
});
it('ships identical three-pulse PCM timbres spaced at exactly 60 and 40 beats/minute', () => {
  const pulses = (name) => {
    const data = readFileSync(`public/audio/metronome-${name}.wav`);
    expect(data.toString('ascii', 8, 12)).toBe('WAVE');
    const starts = []; let quiet = true;
    for (let i = 44; i < data.length; i += 2) {
      const loud = Math.abs(data.readInt16LE(i)) > 100;
      if (loud && quiet) starts.push((i - 44) / 2);
      if (loud) quiet = false;
      if (!loud && (i - 44) / 2 > (starts[starts.length - 1] ?? 0) + 1600) quiet = true;
    }
    return starts;
  };
  expect(pulses('fast')).toHaveLength(3);
  expect(pulses('slow')).toHaveLength(3);
  expect(pulses('fast').map((x, i, a) => i ? x - a[i - 1] : 0)).toEqual([0, 16000, 16000]);
  expect(pulses('slow').map((x, i, a) => i ? x - a[i - 1] : 0)).toEqual([0, 24000, 24000]);
});
it('only plays successful cue events and mute stops presentation', () => {
  const play = vi.fn().mockResolvedValue(undefined), pause = vi.fn();
  vi.stubGlobal('Audio', class { play = play; pause = pause; currentTime = 0; src = ''; });
  playMetronomeEvents([{ CommandRejected: { actor_id: 'p', command_id: 'ring-bell', target_id: 'dog', reason: 'blocked' } }]);
  expect(play).not.toHaveBeenCalled();
  playMetronomeEvents([{ CommandExecuted: { actor_id: 'p', command_id: 'ring-slow-metronome', target_id: 'dog' } }]);
  expect(play).toHaveBeenCalledOnce();
  setMetronomeMuted(true); stopMetronome();
  expect(pause).toHaveBeenCalled();
});
