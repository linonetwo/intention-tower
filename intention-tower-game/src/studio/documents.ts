import type { Story } from '../story/model';
import type { CharacterAppearance } from '../store/useModAssets';

export interface EntityDoc {
  '@id': string;
  '@type'?: string | string[];
  'it:abstractType'?: string;
  label: string;
  position?: { x: number; y: number };
  mindGraphRef?: string;
  appearance?: CharacterAppearance;
}

// Only the static references used by the studio, not the full Rust predicates.
export interface ConditionDoc {
  type: string;
  condition?: ConditionDoc;
  conditions?: ConditionDoc[];
  commandId?: string;
  characterId?: string;
  emitterId?: string;
  considerations?: { emitterId: string }[];
  stimulus?: { emitterId?: string };
  socialExclusion?: { targetCharacterId?: string };
  itemId?: string;
  afterItemId?: string;
  observedItemId?: string;
  targetEntity?: string;
  roomId?: string;
}

interface CommandDoc {
  commandId: string;
  itemId?: string;
  preconditions?: { type: string; objectiveId?: string; characterIds?: string[]; itemSchemaId?: string }[];
}

export interface LevelDoc {
  '@id': string;
  label: string;
  comment: string;
  objectives: string[];
  presentationId?: string;
  characters: EntityDoc[];
  items?: EntityDoc[];
  objectiveRules?: { objectiveId: string; condition: ConditionDoc }[];
  failureRules?: { ruleId: string; condition: ConditionDoc }[];
  defaultActorId?: string;
  defaultTargetId?: string;
  initialMode?: string;
}

export interface SceneDoc {
  platforms: { id: string; x_min: number; x_max: number; y: number }[];
  rooms?: { id: string }[];
}

export interface Documents extends Record<string, unknown> {
  'level.jsonld': LevelDoc;
  'commands.jsonld': { commands: CommandDoc[] };
  'scene.json'?: SceneDoc;
  'story.json'?: Story;
}

export function references(files: Documents) {
  const level = files['level.jsonld'];
  return {
    actors: level.characters.map(c => c['@id'].split('/').pop()!),
    commands: files['commands.jsonld'].commands.map(c => c.commandId),
    objectives: level.objectiveRules?.map(rule => rule.objectiveId) ?? [],
  };
}
