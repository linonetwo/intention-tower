import type { ActionEpisode } from '../types/backend';

export function courtAnswer(e: ActionEpisode | undefined) {
  return e?.physical_outcome?.type === 'Choice' && e.stimulus?.observation_schema_id === 'it:concept/court-recess' &&
    e.stimulus.emitter_id === 'king' && e.stimulus.presentation_count > 0 && e.stimulus.presented_at <= e.executed_at &&
    (e.action_schema_id === 'it:concept/rest-in-shade' || e.action_schema_id === 'it:concept/keep-ceremony');
}
