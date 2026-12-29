import type { TextPair } from '../story/model';
import { furnitureSizes } from '../components/scene/furniture';
import { roomAt, type ConditionDoc, type Documents } from './documents';

const localId = /^(?!@)[^\s/]+$/;
const variables = /\{\{(actor|target|item)\}\}/g;
const isRecord = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validate(files: Documents): string[] {
  const errors: string[] = [];
  const level = files['level.jsonld'];
  const definitions = files['commands.jsonld'];
  if (!Array.isArray(level?.characters) || !Array.isArray(definitions?.commands)) {
    return ['缺少关卡角色列表或命令列表'];
  }

  function ids(where: string, values: string[]) {
    const found = new Set<string>();
    if (!Array.isArray(values)) {
      errors.push(`${where}：需要 ID 列表`);
      return found;
    }
    for (const id of values) {
      if (typeof id !== 'string' || !localId.test(id)) errors.push(`${where}：无效 ID「${id ?? ''}」`);
      else if (found.has(id)) errors.push(`${where}：重复 ID「${id}」`);
      else found.add(id);
    }
    return found;
  }
  function check(where: string, kind: string, known: Set<string>, id: string) {
    if (!known.has(id)) errors.push(`${where}：${kind}「${id ?? ''}」不存在`);
  }

  const levelId = level['@id'];
  if (!/^it:level\/(?!@)[^\s/]+$/.test(levelId)) errors.push(`关卡 @id 无效：${levelId}`);
  const entities = [...level.characters, ...(level.items ?? [])];
  const entityIds = entities.map(e => typeof e['@id'] === 'string' ? e['@id'].split('/').pop()! : '');
  entities.forEach((e, i) => {
    if (e['@id'] !== `it:entity/${entityIds[i]}`) errors.push(`角色或物品 @id 无效：${e['@id']}`);
  });
  const allEntities = ids('角色或物品', entityIds);
  const actors = new Set(entityIds.slice(0, level.characters.length));
  const items = new Set(entityIds.slice(level.characters.length));
  const rooms = new Set(files['scene.json']?.rooms?.map(room => room.id));
  const commands = ids('命令', definitions.commands.map(c => c.commandId));
  const objectives = ids('目标', level.objectiveRules?.map(rule => rule.objectiveId) ?? []);
  ids('失败规则', level.failureRules?.map(rule => rule.ruleId) ?? []);
  if (files['scene.json']) ids('场景平台', files['scene.json'].platforms.map(p => p.id));
  if (!actors.size) errors.push('关卡至少需要一个角色');
  if (level.defaultActorId !== undefined) check('默认操作者', '角色', actors, level.defaultActorId);
  if (level.defaultTargetId !== undefined) check('默认对象', '角色', actors, level.defaultTargetId);
  for (const character of level.characters) {
    const ref = character.mindGraphRef;
    if (ref === undefined) continue;
    const name = typeof ref === 'string' ? ref.split('/').pop()! : '';
    const graph = files[`${name}.jsonld`] as { '@id'?: string } | undefined;
    if (!localId.test(name) || ref !== `${levelId}/${name}` || graph?.['@id'] !== ref) {
      errors.push(`角色「${character['@id']}」：mindGraphRef「${ref}」与本关心智图不匹配`);
    }
  }

  function checkCondition(where: string, rule: ConditionDoc) {
    if (!rule) {
      errors.push(`${where}：缺少条件`);
      return;
    }
    if (rule.type === 'commandUsed') check(where, '命令', commands, rule.commandId ?? '');
    const wildcard = rule.characterId === '__any'
      && ['nodeValue', 'nodePresent', 'nodeSuppression', 'edgeWeight', 'conditioningTrials'].includes(rule.type);
    if (rule.characterId != null && !wildcard) check(where, '角色', actors, rule.characterId);
    for (const id of [rule.emitterId, rule.stimulus?.emitterId, rule.socialExclusion?.targetCharacterId]) {
      if (id != null) check(where, '角色', actors, id);
    }
    for (const cue of rule.considerations ?? []) check(where, '角色', actors, cue.emitterId);
    for (const id of [rule.itemId, rule.afterItemId, rule.observedItemId]) {
      if (id != null) check(where, '物品', items, id);
    }
    if (rule.targetEntity != null) check(where, '实体', allEntities, rule.targetEntity.replace(/^it:entity\//, ''));
    if (rule.roomId != null) check(where, '房间', rooms, rule.roomId);
    if (rule.condition) checkCondition(where, rule.condition);
    for (const child of rule.conditions ?? []) checkCondition(where, child);
  }
  for (const rule of level.objectiveRules ?? []) checkCondition(`目标「${rule.objectiveId}」`, rule.condition);
  for (const rule of level.failureRules ?? []) checkCondition(`失败规则「${rule.ruleId}」`, rule.condition);

  const itemTypes = new Set<string>();
  const scene = files['scene.json'];
  for (const item of level.items ?? []) {
    if (item.furniture !== undefined || item['@type'] === 'it:Furniture') {
      if (typeof item.furniture !== 'string' || !Object.keys(furnitureSizes).includes(item.furniture)) {
        errors.push(`物品「${item.label}」：无效家具类型`);
      }
      if (!item.position || !Number.isFinite(item.position.x) || !Number.isFinite(item.position.y)) {
        errors.push(`物品「${item.label}」：家具需要有效坐标`);
      } else if (scene?.rooms?.length && !roomAt(scene, item.position)) {
        errors.push(`物品「${item.label}」：家具坐标不在房间内`);
      }
    }
    if (item['@type'] === 'it:Furniture') {
      items.delete(item['@id'].split('/').pop()!);
      continue;
    }
    const type = item['@type'];
    if (type) itemTypes.add(Array.isArray(type) ? type.join(', ') : type);
    if (item['it:abstractType']) itemTypes.add(item['it:abstractType']);
  }
  for (const command of definitions.commands) {
    const where = `命令「${command.commandId}」`;
    if (command.itemId !== undefined) check(where, '物品', items, command.itemId.split('/').pop()!);
    for (const pre of command.preconditions ?? []) {
      const at = `${where} 前提 ${pre.type}`;
      if (pre.type === 'ObjectiveComplete') check(at, '目标', objectives, pre.objectiveId ?? '');
      if (pre.type === 'EnvHasItem') check(at, '物品类型', itemTypes, pre.itemSchemaId ?? '');
      if (pre.type === 'ActorIs' || pre.type === 'TargetIs') {
        if (!pre.characterIds?.length) errors.push(`${at}：角色列表不能为空`);
        for (const id of pre.characterIds ?? []) check(at, '角色', actors, id);
      }
    }
  }

  const story = files['story.json'];
  if (story === undefined) return errors;
  if (story?.version !== 1 || !Array.isArray(story.entries) || !isRecord(story.nodes)
      || !isRecord(story.commands) || !isRecord(story.endings)) {
    return [...errors, 'story.json：需要版本 1 的入口、节点、命令和结局'];
  }

  function text(where: string, pair: TextPair) {
    const names = new Set<string>();
    for (const lang of ['zh-CN', 'en'] as const) {
      const value = pair?.[lang];
      if (typeof value !== 'string' || !value.trim()) {
        errors.push(`${where}：缺少${lang === 'en' ? '英文' : '中文'}文本`);
      } else if (/[{}]/.test(value.replace(variables, ''))) {
        errors.push(`${where}（${lang}）：占位符只支持 {{actor}}、{{target}}、{{item}}`);
      } else {
        names.add([...new Set(value.match(variables))].sort().join());
      }
    }
    if (names.size > 1) errors.push(`${where}：中英文占位符不一致`);
  }

  const nodes = ids('节点', Object.keys(story.nodes));
  const reachable = new Set<string>();
  function root(where: string, id: string) {
    check(where, '节点', nodes, id);
    if (nodes.has(id)) reachable.add(id);
  }
  const pairs = new Map<string, number>();
  story.entries.forEach((entry, i) => {
    const where = `入口 ${i + 1}`;
    if (!isRecord(entry?.after)) {
      errors.push(`${where}：缺少目标到节点的映射 after`);
      return;
    }
    const from = ids(`${where} 操作者`, entry.actors);
    const to = ids(`${where} 对象`, entry.targets);
    if (!from.size || !to.size) errors.push(`${where}：操作者和对象不能为空`);
    for (const id of [...from, ...to]) check(where, '角色', actors, id);
    for (const actor of from) for (const target of to) {
      const pair = `${actor}/${target}`;
      const previous = pairs.get(pair);
      if (previous !== undefined) errors.push(`${where} 与入口 ${previous} 冲突：${actor} → ${target}`);
      else pairs.set(pair, i + 1);
    }
    root(where, entry.start);
    for (const [objective, node] of Object.entries(entry.after)) {
      check(where, '目标', objectives, objective);
      root(`${where} 完成「${objective}」后`, node);
    }
  });
  for (const [id, command] of Object.entries(story.commands)) {
    const where = `剧情命令「${id}」`;
    check('剧情', '命令', commands, id);
    if (!isRecord(command)) {
      errors.push(`${where}：需要命令配置对象`);
      continue;
    }
    if (command.label !== undefined) text(where, command.label);
    if (command.reply !== undefined) root(`${where} 回复`, command.reply);
  }
  if (story.endings.won !== undefined) text('胜利结局', story.endings.won);
  if (story.endings.lost !== undefined) text('失败结局', story.endings.lost);

  for (const [id, passage] of Object.entries(story.nodes)) {
    const where = `节点「${id}」`;
    if (!Array.isArray(passage?.choices)) {
      errors.push(`${where}：缺少选项列表 choices`);
      continue;
    }
    text(where, passage.line);
    if (passage.speaker !== undefined && !['@actor', '@target', '@class'].includes(passage.speaker)) {
      check(`${where} 说话人`, '角色', actors, passage.speaker);
    }
    for (const command of ids(`${where} 命令`, passage.commands ?? [])) {
      check(where, '命令', commands, command);
    }
    passage.choices.forEach((choice, index) => {
      const option = `${where} 选项 ${index + 1}`;
      if (!isRecord(choice)) {
        errors.push(`${option}：需要选项对象`);
        return;
      }
      text(option, choice.label);
      if (choice.when !== undefined) check(option, '目标', objectives, choice.when);
      if (choice.to !== '@start' && choice.to !== '@end') check(option, '节点', nodes, choice.to);
    });
  }

  // Set iteration visits newly discovered nodes once, even for cyclic dialogue.
  for (const id of reachable) {
    const choices = story.nodes[id]?.choices;
    if (Array.isArray(choices)) for (const choice of choices) {
      if (nodes.has(choice?.to)) reachable.add(choice.to);
    }
  }
  for (const id of nodes) {
    if (!reachable.has(id)) errors.push(`节点「${id}」不可达`);
  }
  return errors;
}
