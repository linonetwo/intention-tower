import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { playMetronomeEvents, setMetronomeMuted, stopMetronome } from './metronome';
afterEach(() => { setMetronomeMuted(false); vi.unstubAllGlobals(); });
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
