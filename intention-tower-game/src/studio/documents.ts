import type { Story } from '../story/model';

export interface EntityDoc {
  '@id': string;
  label: string;
  position?: { x: number; y: number };
  mindGraphRef?: string;
}

export interface LevelDoc {
  '@id': string;
  label: string;
  characters: EntityDoc[];
  items?: EntityDoc[];
  objectiveRules?: { objectiveId: string }[];
  defaultActorId?: string;
  defaultTargetId?: string;
  initialMode?: string;
}

export interface SceneDoc {
  platforms: { id: string; x_min: number; x_max: number; y: number }[];
}

export interface Documents extends Record<string, unknown> {
  'level.jsonld': LevelDoc;
  'commands.jsonld': { commands: { commandId: string }[] };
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
