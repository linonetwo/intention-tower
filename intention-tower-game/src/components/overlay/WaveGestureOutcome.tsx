import { useTranslation } from 'react-i18next';
import type { WorldState } from '../../types/backend';
import { translateLabel } from '../../i18n';
import { resolveCharacterSprite, useModAssets } from '../../store/useModAssets';
import { CharacterRig } from '../scene/CharacterRig';
import { sampleCharacterPose } from '../scene/characterRig';

/** A still of the recorded action, not a replay or a claim about the current posture. */
export function WaveGestureOutcome({ world }: { world: WorldState }) {
  const { t } = useTranslation();
  const manifest = useModAssets(s => s.manifest);
  const revision = useModAssets(s => s.revision);
  const selectedOutfits = useModAssets(s => s.selectedOutfits);
  const at = world.dismissed_groups?.['the-wave'];
  if (at == null) return null;
  const performers = Object.values(world.characters).flatMap(actor => {
    const episode = actor.mind_graph.action_episodes?.find(e => e.autonomous && !e.stimulus &&
      e.executed_at > at && e.physical_outcome?.type === 'KeptGroupGesture' &&
      e.physical_outcome.group_id === 'the-wave' && e.physical_outcome.dismissed_at === at);
    return episode ? [{ actor, tick: episode.executed_at }] : [];
  });
  if (!performers.length) return null;
  return <section aria-label={t('wave.afterDismissal', { tick: at })}>
    <strong>{t('wave.afterDismissal', { tick: at })}</strong>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '8px 0' }}>
      {performers.map(({ actor, tick }) => {
        const doll = resolveCharacterSprite(manifest, actor.id, selectedOutfits[actor.id])?.paperDoll;
        return <figure data-testid={`wave-kept-member-${actor.id}`} key={actor.id} style={{ flex: '1 1 112px', margin: 0, padding: 6, borderRadius: 10, background: '#f4eddc', textAlign: 'center' }}>
          {doll && <div aria-hidden="true" style={{ position: 'relative', height: 86, width: 98, margin: 'auto' }}>
            <CharacterRig doll={doll} characterId={`wave-result-${actor.id}`} height={86} revision={revision} pose={sampleCharacterPose('hand-to-heart', .5, 0)} clip="hand-to-heart" reducedMotion facing="right" />
          </div>}
          <figcaption data-testid="outcome-body-receipt" style={{ fontSize: 13, color: '#355b43' }}>{t('wave.keptAt', { name: translateLabel(actor.label), tick })}</figcaption>
        </figure>;
      })}
    </div>
  </section>;
}
