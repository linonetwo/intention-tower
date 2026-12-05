import type { CharacterPosture, WorldEvent, WorldState } from '../types/backend';
import { campAnswer } from './campChoice';
import { courtAnswer } from './courtChoice';

export type MotionClip = 'idle' | 'walk' | 'sit-down' | 'stand-up' | 'stairs' | 'climb' | 'observe' | 'interact' | 'read' | 'write' | 'patch' | 'game' | 'speak' | 'offer' | 'eat' | 'drink' | 'vomit' | 'work' | 'celebrate' | 'recoil' | 'hand-to-heart' | 'camp-decline' | 'shade-rest';
export interface MotionPoint { x: number; y: number }
export interface SceneMotion {
  sequence: number;
  clip: MotionClip;
  startedAt: number;
  durationMs: number;
  from: MotionPoint;
  via?: MotionPoint;
  destinationTravel?: { arrival?: 'hand-to-heart' | 'shade-rest' | 'speak' | 'read' | 'interact' | 'write' | 'patch' | 'eat' | 'recoil' };
  arrivalFacing?: 'left' | 'right';
  to: MotionPoint;
  fromPosture: CharacterPosture;
  toPosture: CharacterPosture;
  facing: 'left' | 'right';
}
export interface AcceptWorldOptions {
  traversal?: { characterId: string; kind: 'stairs' | 'ladder'; from: MotionPoint; via: MotionPoint; to: MotionPoint };
}

// These are semantic IDs from all shipped command definitions, never display labels.
const commandClips: Record<string, MotionClip> = {};
function commands(clip: MotionClip, ids: string) {
  for (const id of ids.split(' ')) commandClips[id] = clip;
}
commands('observe', 'remember-this-place investigate-area read-necronomicon investigate-victim examine-reality compare-layers observe-binding reflect-on-meaning observe-conflict show-real-world observe-real-danger');
commands('interact', 'ring-bell ring-slow-metronome place-billboard set-price craft-ad-meme close-book enter-vr exit-vr earn-virtual-reward hack-bci request-orbital-fire show-decoy cut-game-connection restrict-gaming show-button demonstrate-press demonstrate-catnip-press introduce-uniform');
commands('work', 'craft-product set-up-shop build-factory defend-station craft-normal-meme craft-magic-meme help-with-work');
commands('offer', 'feed feed-after-press offer-catnip reward-catnip-press offer-water offer-dry-food');
commands('drink', 'take-memory-drug');
commands('eat', 'satisfy-real-need');
commands('speak', 'ask-bystander announce-situation inspire-hope plant-prophecy rally-troops deliver-bad-news deliver-good-news encourage-intrinsic add-pressure cast-magic-ad enhance-brand persuade-luddite humiliate offer-respect threaten-life praise-loyalty make-sound inject-distrust preach reinforce-faith challenge-belief show-evidence trigger-memory-fragment shake-illusion call-name build-real-meaning inject-meme spread-via-carrier deconstruct-narrative accept-new-narrative request-sit request-stand teach-gesture enforce-discipline give-weak-approval give-approval voice-dissent inject-game-meme boost-virtual-reward attempt-rational-persuasion');
commands('interact', 'pheromone-attack attack-body');
commands('offer', 'present-story-token');
commands('interact', 'cast-game-meme erase-board-piece');
commands('observe', 'resist-madness');
commands('speak', 'ask-camp-choice discuss-uncertain-future');
commands('read', 'read-delay-notice');
commands('speak', 'ask-court-recess release-from-duty');
commands('offer', 'offer-place-of-honour');
commands('speak', 'trace-poster-source invite-at-shelter');
commands('offer', 'offer-camp-stew offer-spare-patch');
commands('speak', 'ask-guild-question try-lamp');
commands('interact', 'fit-worn-plate fit-restored-plate');
commands('observe', 'reduce-resources restore-resources reinforce-protocol activate-mind-stamp seize-bonds approach-gosling go-to-wilderness');
// move-away animates only its authoritative movement, never a second inferred action.
const actionClips: Record<string, MotionClip> = {};
function actions(clip: MotionClip, ids: string) {
  for (const id of ids.split(' ')) actionClips[`it:concept/${id}`] = clip;
}
// Salivation is interest, not ingestion. Following, layer transitions and posture
// actions only acquire physical motion from the authoritative snapshot below.
actions('observe', 'investigate remember-location study normal-thought stay-in-illusion salivate follow-target enter-deeper escape-virtual sit-on-command stand-on-command');
actions('read', 'real-study');
actions('observe', 'guard-post');
actions('game', 'play-game');
actions('work', 'work work-for-group cultivator-combat combat-action struggle-action plasma-defense');
actions('interact', 'buy buy-magic-product magic-action press-button press-catnip-button compete-for-resource');
actions('speak', 'rebel surrender submit defy cooperate betray obey exclude-outsider');
actions('recoil', 'give-up break-free suicide-attempt vomit refuse-water');
actions('eat', 'eat eat-dry-food');
actions('drink', 'drink');

const durations: Partial<Record<MotionClip, number>> = { 'sit-down': 350, 'stand-up': 350, observe: 700, interact: 650, read: 1150, write: 1150, patch: 1150, game: 950, speak: 800, offer: 800, eat: 900, drink: 900, vomit: 1400, work: 1000, celebrate: 650, recoil: 500, 'hand-to-heart': 1350, 'camp-decline': 1200, 'shade-rest': 1250 };

/** Pure presentation reduction: snapshots remain authoritative; only this response's events execute. */
export function deriveSceneMotions(before: WorldState | null, after: WorldState, events: WorldEvent[], previous: Record<string, SceneMotion>, now: number, options: AcceptWorldOptions = {}): Record<string, SceneMotion> {
  if (!before || before.level_id !== after.level_id) return {};
  const result: Record<string, SceneMotion> = {};
  const actorLocalLayers = Boolean(before.scene?.layered_world || after.scene?.layered_world || Object.keys(before.layered_world ?? {}).length || Object.keys(after.layered_world ?? {}).length);
  const changedLayer = (id: string) => actorLocalLayers
    ? before.layered_world?.[id]?.context_id !== after.layered_world?.[id]?.context_id
    : before.in_virtual_context !== after.in_virtual_context || before.virtual_context_stack.join('/') !== after.virtual_context_stack.join('/');
  for (const [id, motion] of Object.entries(previous)) if (after.characters[id] && !changedLayer(id)) result[id] = motion;
  // Priorities apply only to this response, never to an already playing motion.
  const batchPriorities: Record<string, number> = {};
  const emit = (id: string, clip: MotionClip, targetId?: string | null, priority = clip === 'eat' || clip === 'drink' || clip === 'recoil' ? 3 : 2) => {
    const old = before.characters[id], current = after.characters[id];
    if (!old || !current || changedLayer(id) || (batchPriorities[id] ?? 0) > priority) return;
    batchPriorities[id] = priority;
    const from = old.position, to = current.position;
    const target = targetId ? after.characters[targetId]?.position : undefined;
    const delta = target ? target.x - to.x : to.x - from.x;
    const prior = result[id];
    result[id] = { sequence: (previous[id]?.sequence ?? 0) + 1, clip, startedAt: now, durationMs: durations[clip] ?? Math.max(180, Math.hypot(to.x - from.x, to.y - from.y) * 4), from: { ...from }, to: { ...to }, fromPosture: before.character_postures?.[id] ?? 'standing', toPosture: after.character_postures?.[id] ?? 'standing', facing: delta < 0 ? 'left' : delta > 0 ? 'right' : prior?.facing ?? 'right' };
  };
  for (const event of events) {
    if ('GroupGestureKept' in event) {
      emit(event.GroupGestureKept.character_id, 'hand-to-heart', null, 4);
    } else if ('GroupDismissed' in event) {
      emit(event.GroupDismissed.actor_id, 'speak');
    } else if ('CommandExecuted' in event) {
      const { actor_id, command_id, target_id } = event.CommandExecuted;
      const clip = commandClips[command_id];
      if (clip) emit(actor_id, clip, target_id);
      const food = command_id === 'feed' || command_id === 'feed-after-press';
      const catnip = command_id === 'offer-catnip' || command_id === 'reward-catnip-press';
      if (target_id && (food || catnip)) {
        const oldNodes = before.characters[target_id]?.mind_graph.nodes ?? {};
        const nodes = after.characters[target_id]?.mind_graph.nodes ?? {};
        const need = food ? 'it:concept/hunger' : 'it:concept/curiosity';
        if (Object.values(nodes).some(node => node.schema_id === need && oldNodes[node.instance_id] && node.value < oldNodes[node.instance_id].value)) emit(target_id, food ? 'eat' : 'observe', actor_id);
      }
    } else if ('ActionExecuted' in event) {
      const { character_id, instance_id } = event.ActionExecuted;
      const node = after.characters[character_id]?.mind_graph.nodes[instance_id] ?? before.characters[character_id]?.mind_graph.nodes[instance_id];
      const episode = after.characters[character_id]?.mind_graph.action_episodes?.find(candidate => candidate.action_id === instance_id && candidate.executed_at === event.ActionExecuted.executed_at);
      const outcome = episode?.physical_outcome;
      if (after.wayside && episode?.choice_arrival) {
        const w = after.wayside, at = episode.executed_at;
        if (outcome?.type === 'Choice' && w.source?.tick === at && episode.action_schema_id === 'it:concept/read-poster-source') emit(character_id,'read',null,4);
        if (outcome?.type === 'Choice' && ((w.example?.tick === at && w.example.helper_id === character_id) || (w.repair?.tick === at && w.repair.actor_id === character_id))) emit(character_id,'patch',null,4);
        if (outcome?.type === 'OfferedItem' && outcome.item_id === w.config.meal_id) {
          if (outcome.decision === 'Decline') emit(character_id,'recoil',null,4);
          else if (outcome.quantity_after < outcome.quantity_before) emit(character_id,'eat',null,4);
        }
        continue;
      }
      if (after.level_id === 'consumerism-magic' && (node?.schema_id === 'it:concept/buy-magic-product' || node?.schema_id === 'it:concept/use-ink')) {
        if (outcome?.type === 'UsedProduct' && outcome.item_id === 'magic-product' && episode?.choice_arrival?.item_id === 'meme-workbench') {
          emit(character_id, 'write', null, 4);
          const desk = after.items[episode.choice_arrival.item_id];
          if (desk && result[character_id]) result[character_id].facing = desk.position.x < episode.choice_arrival.x ? 'left' : 'right';
        }
        if (outcome?.type === 'PurchaseProduct' && outcome.item_id === 'magic-product' && episode?.choice_arrival?.item_id === outcome.item_id) emit(character_id, 'interact', null, 4);
        continue;
      }
      if (after.level_id === 'ideology' && episode?.stimulus?.emitter_id === 'ideologue' && outcome?.type === 'Choice' && episode.choice_arrival) {
        const { item_id } = episode.choice_arrival;
        if (episode.action_schema_id === 'it:concept/repeat-lineage-rule' && item_id === 'guild-lectern') emit(character_id, 'speak', 'ideologue', 4);
        if (episode.action_schema_id === 'it:concept/check-notebook' && item_id === 'raw-notebook') emit(character_id, 'read', null, 4);
        if (episode.action_schema_id === 'it:concept/test-lamp' && item_id === 'lamp-bench' && episode.lamp_trial_id != null) emit(character_id, 'interact', null, 4);
        continue;
      }
      if (after.level_id === 'face-saving' && character_id === 'minister' && courtAnswer(episode)) {
        emit(character_id, episode?.action_schema_id === 'it:concept/keep-ceremony' ? 'hand-to-heart' : 'shade-rest', 'king', 4);
        continue;
      }
      if (after.level_id === 'chen-sheng-uprising' && (node?.schema_id === 'it:concept/surrender' || node?.schema_id === 'it:concept/rebel')) {
        if (campAnswer(episode))
          emit(character_id, node.schema_id === 'it:concept/surrender' ? 'hand-to-heart' : 'camp-decline', 'chen-sheng', 4);
        continue;
      }
      if (outcome?.type === 'Regurgitated') {
        emit(character_id, 'vomit', null, 4);
        continue;
      }
      if (node?.action?.physical_effect?.type === 'OfferedItem') {
        if (outcome?.type === 'OfferedItem') {
          if (outcome.decision === 'Decline') emit(character_id, 'recoil');
          else if (outcome.quantity_after < outcome.quantity_before && outcome.need_after < outcome.need_before) {
            const clip = node.schema_id === 'it:concept/self-drink' ? 'drink' : actionClips[node.schema_id];
            if (clip) emit(character_id, clip);
          }
        }
        continue;
      }
      const clip = node && actionClips[node.schema_id];
      if (clip) emit(character_id, clip);
    } else if ('NodeActivated' in event) {
      const { character_id, instance_id } = event.NodeActivated;
      const node = after.characters[character_id]?.mind_graph.nodes[instance_id];
      // Innate actions execute at activation, unlike voluntary ActionExecuted.
      // Observation activation is perception, not a second physical action.
      if (node?.node_type === 'Action' && node.action?.innate && node.active && node.action.physical_effect?.type !== 'OfferedItem') {
        const clip = actionClips[node.schema_id];
        if (clip) emit(character_id, clip);
      }
    } else if ('LayeredWorldChanged' in event && event.LayeredWorldChanged.kind === 'rewarded') {
      emit(event.LayeredWorldChanged.actor_id, 'celebrate', null, 1);
    } else if ('LearningUpdated' in event && event.LearningUpdated.reward > 0) {
      emit(event.LearningUpdated.character_id, 'celebrate', null, 1);
    } else if ('NodeValueChanged' in event) {
      const change = event.NodeValueChanged;
      const node = after.characters[change.character_id]?.mind_graph.nodes[change.instance_id];
      if (node && change.new_value > change.old_value && ['it:concept/pain-from-reality', 'it:concept/fear-of-water', 'it:concept/pain'].includes(node.schema_id)) emit(change.character_id, 'recoil');
    }
  }
  for (const [id, current] of Object.entries(after.characters)) {
    const old = before.characters[id];
    if (!old || changedLayer(id)) continue;
    const moved = current.position.x !== old.position.x || current.position.y !== old.position.y;
    const traversal = options.traversal?.characterId === id ? options.traversal : undefined;
    if (moved) {
      // Non-connector vertical jumps are teleports, not inferred climbing.
      if (traversal) {
        emit(id, traversal.kind === 'stairs' ? 'stairs' : 'climb', null, 5);
        result[id].from = traversal.from;
        result[id].via = traversal.via;
        result[id].to = traversal.to;
        result[id].durationMs = Math.max(180, (Math.hypot(traversal.via.x - traversal.from.x, traversal.via.y - traversal.from.y) + Math.hypot(traversal.to.x - traversal.via.x, traversal.to.y - traversal.via.y)) * 4);
      }
      else if (current.position.y === old.position.y) {
        const court = after.level_id === 'face-saving' && id === 'minister';
        const answer = batchPriorities[id] === 4 ? result[id]?.clip : undefined;
        const paperFacing = answer === 'write' ? result[id]?.facing : undefined;
        emit(id, 'walk', null, 5);
        if (court) result[id].destinationTravel = { arrival: answer === 'hand-to-heart' || answer === 'shade-rest' ? answer : undefined };
        else if (after.wayside) result[id].destinationTravel = { arrival: answer === 'patch' || answer === 'read' || answer === 'eat' || answer === 'recoil' ? answer : undefined };
        else if (after.level_id === 'consumerism-magic' && id.startsWith('citizen-')) {
          result[id].destinationTravel = { arrival: answer === 'write' || answer === 'interact' ? answer : undefined };
          result[id].arrivalFacing = paperFacing;
        }
        else if (after.level_id === 'ideology' && (answer === 'speak' || answer === 'interact' || answer === 'read')) result[id].destinationTravel = { arrival: answer };
      }
      else delete result[id];
    } else if ((before.character_postures?.[id] ?? 'standing') !== (after.character_postures?.[id] ?? 'standing')) emit(id, after.character_postures?.[id] === 'sitting' ? 'sit-down' : 'stand-up', null, 4);
  }
  return result;
}
