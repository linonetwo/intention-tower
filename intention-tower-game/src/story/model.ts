export type TextPair = { 'zh-CN': string; en: string };

export interface Entry {
  actors: string[];
  targets: string[];
  start: string;
  after: Record<string, string>;
}

export interface Choice {
  label: TextPair;
  /** @start re-evaluates the current objective; @end dismisses the card. */
  to: string;
  when?: string;
}

export interface Passage {
  line: TextPair;
  /** Default: the person being addressed. @class is the collective speaker. */
  speaker?: string;
  choices: Choice[];
  /** When specified, restrict this passage to these otherwise legal commands. */
  commands?: string[];
}

export interface Story {
  version: 1;
  entries: Entry[];
  nodes: Record<string, Passage>;
  commands: Record<string, { label?: TextPair; reply?: string }>;
  endings: { won?: TextPair; lost?: TextPair };
}

export function emptyStory(): Story {
  return { version: 1, entries: [], nodes: {}, commands: {}, endings: {} };
}

export function startNode(story: Story, actor: string, target: string, completed: string[]) {
  const entry = story.entries.find(e => e.actors.includes(actor) && e.targets.includes(target));
  if (!entry) return;
  return completed.reduce((node, id) => entry.after[id] ?? node, entry.start);
}
