import type { ActionEpisode } from '../types/backend';

/** This is an answer to a question, not a self-initiated action. */
export function campAnswer(e: ActionEpisode | undefined) {
  return e?.physical_outcome?.type === 'Choice' && e.stimulus?.observation_schema_id === 'it:concept/camp-choice' &&
    e.stimulus.emitter_id === 'chen-sheng' && e.stimulus.presentation_count > 0 && e.stimulus.presented_at <= e.executed_at &&
    (e.action_schema_id === 'it:concept/surrender' || e.action_schema_id === 'it:concept/rebel');
}
