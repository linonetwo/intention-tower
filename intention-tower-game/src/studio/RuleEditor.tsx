import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../i18n';
import './rules.css';

interface Props {
  file: string;
  value: unknown;
  onChange: (next: unknown) => void;
}

type Data = string | number | boolean | null | Fields | Data[];
interface Fields { [key: string]: Data }
type Path = (string | number)[];

const names: Record<string, string> = {
  presentationId: '场景表现模板',
  objectiveRules: '目标规则', objectives: '目标文案', failureRules: '失败规则', condition: '条件',
  conditions: '子条件', characters: '角色', items: '物品', commands: '命令', preconditions: '前提',
  effects: '效果', nodes: '初始节点', edges: '初始边', thresholds: '触发阈值', evidence: '证据',
  position: '位置', costs: '消耗', openingBalances: '初始余额', marketProducts: '市场商品',
  platforms: '平台', rooms: '房间', portals: '出入口', connectors: '连接处', platform_ids: '平台 ID',
  room_memory: '房间记忆', layered_world: '分层世界', contexts: '情境', confined_characters: '角色活动范围',
  character_rooms: '角色房间', item_rooms: '物品房间', non_blocking_characters: '不阻挡的角色',
  label: '名称', comment: '说明', type: '类型', targeting: '目标模式', hotkey: '快捷键',
  objectiveId: '目标 ID', commandId: '命令 ID', itemId: '物品 ID', characterId: '角色 ID',
  characterIds: '角色列表', targetCharacterId: '目标角色 ID', mindGraphRef: '心智图引用',
  defaultActorId: '默认操作者', defaultTargetId: '默认对象', initialMode: '初始模式',
  nodeType: '节点类型', instanceId: '节点实例 ID', schemaId: '概念 ID', edgeId: '边 ID',
  sourceInstanceId: '起点实例 ID', targetInstanceId: '终点实例 ID', sourceSchemaId: '起点概念 ID',
  targetSchemaId: '终点概念 ID', strength: '强度', value: '数值', active: '激活', weight: '权重',
  learnable: '可学习', learnType: '学习方式', polarity: '极性', decayRatePerTick: '每拍衰减',
  threshold: '阈值', delta: '变化量', op: '比较方式', modality: '感官', ttl: '持续拍数',
  '@context': '上下文', '@type': '类型', '@id': 'ID',
};

function useWords() {
  const { i18n } = useTranslation();
  return (zh: string, en: string) => i18n.language === 'en' ? en : zh;
}

function caption(key: string, w: ReturnType<typeof useWords>) {
  const text = key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  const en = text.charAt(0).toUpperCase() + text.slice(1);
  return w(typeof names[key] === 'string' ? names[key] : en, en);
}

function isGroup(value: Data): value is Fields | Data[] {
  return value !== null && typeof value === 'object';
}

function describe(value: Data) {
  if (!isGroup(value)) return typeof value === 'string' ? translateLabel(value) : String(value);
  if (Array.isArray(value)) return `[${value.length}]`;
  const id = value.commandId ?? value.objectiveId ?? value.instanceId ?? value.edgeId ?? value['@id']
    ?? value.id ?? value.ruleId ?? value.triggerId ?? value.type;
  const name = value.label ?? value.name ?? value.schemaId;
  return [typeof name === 'string' && translateLabel(name), typeof id === 'string' && id]
    .filter(Boolean).join(' · ');
}

const condition = { type: 'commandUsed', commandId: '', minCount: 1 };
const templates = new Map(Object.entries<Fields>({
  objectiveRules: { objectiveId: 'objective', label: '', condition },
  failureRules: { ruleId: 'failure', label: '', condition, onlyIfNotWon: false },
  conditions: condition,
  commands: { commandId: 'command', label: '', targeting: 'RequiresTarget', preconditions: [], effects: [] },
  preconditions: { type: 'ActorIs', characterIds: [] },
  effects: { type: 'ModifyNodeValue', schemaId: '', delta: 0, targetCharacterId: '__target' },
  characters: { '@id': 'it:entity/character', label: '', position: { x: 0, y: 300 } },
  items: { '@id': 'it:entity/item', label: '', quantity: 1, position: { x: 0, y: 300 } },
  nodes: { instanceId: 'node', schemaId: '', nodeType: 'Observation', value: 0, strength: 1, active: false },
  edges: { edgeId: 'edge', sourceInstanceId: '', targetInstanceId: '', polarity: 'Excitatory', weight: 1, learnable: false },
  thresholds: { triggerId: 'trigger', spawnSchemaId: '', spawnNodeType: 'Motivation',
    activateOnRisingAbove: 0.6, deactivateOnFallingBelow: 0.4 },
  platforms: { id: 'platform', x_min: 0, x_max: 800, y: 300 },
  rooms: { id: 'room', label: '', x_min: 0, x_max: 800, platform_ids: [], background_key: '' },
  portals: { id: 'portal', from_room: '', to_room: '', from_platform: '', to_platform: '', x: 0 },
  connectors: { id: 'connector', kind: 'ladder', from_platform: '', to_platform: '', from_x: 0, to_x: 0 },
}));

const identities = new Map(Object.entries({
  objectiveRules: 'objectiveId', failureRules: 'ruleId', commands: 'commandId', characters: '@id',
  items: '@id', nodes: 'instanceId', edges: 'edgeId', thresholds: 'triggerId',
  platforms: 'id', rooms: 'id', portals: 'id', connectors: 'id',
}));

function newItem(group: string, items: Data[], original: Data) {
  const copy = structuredClone(original);
  const key = identities.get(group);
  if (!key || !isGroup(copy) || Array.isArray(copy)) return copy;
  const base = copy[key];
  if (typeof base !== 'string') return copy;
  const ids = new Set(items.map(item => isGroup(item) && !Array.isArray(item) && item[key]));
  let n = 1;
  while (ids.has(copy[key])) copy[key] = `${base}-${n++}`;
  return copy;
}

const options = new Map(Object.entries({
  op: ['GT', 'GTE', 'EQ', 'LTE', 'LT'],
  targeting: ['RequiresTarget', 'NoTarget', 'OptionalTarget'],
  nodeType: ['Observation', 'PriorInstinct', 'Motivation', 'Action', 'Meme'],
  polarity: ['Excitatory', 'Inhibitory'],
  learnType: ['Classical', 'Operant', 'Imprinting', 'Social', 'DirectInjection', 'MemeInfection', 'InnerCut'],
  modality: ['Visual', 'Auditory', 'Olfactory', 'Gustatory', 'Tactile', 'Interoceptive', 'Chemical', 'Social'],
}));

const empty: Record<string, Data> = { text: '', number: 0, boolean: false, object: {}, list: [] };

function Types() {
  const w = useWords();
  return <>
    <option value="text">{w('文本', 'Text')}</option>
    <option value="number">{w('数字', 'Number')}</option>
    <option value="boolean">{w('开关', 'Boolean')}</option>
    <option value="object">{w('对象', 'Object')}</option>
    <option value="list">{w('列表', 'List')}</option>
  </>;
}

interface FieldProps {
  name: string;
  id: string;
  value: string | number | boolean | null;
  change: (next: Data) => void;
}

function Field({ name, id, value, change }: FieldProps) {
  const w = useWords();
  const [draft, setDraft] = useState<string>();
  const choices = options.get(name);
  const attrs = { 'data-testid': `rule-field-${id}` };
  function control() {
    if (value === null) return <select {...attrs} value="" onChange={e => change(empty[e.target.value])}>
      <option disabled value="">{w('空值', 'Null')}</option><Types />
    </select>;
    if (typeof value === 'boolean') return <input {...attrs} type="checkbox" checked={value}
      onChange={e => change(e.target.checked)} />;
    if (typeof value === 'number') return <input {...attrs} type="number" step="any"
      value={draft ?? value} onBlur={() => setDraft(undefined)} onChange={e => {
        const n = e.target.valueAsNumber;
        setDraft(Number.isFinite(n) ? undefined : e.target.value);
        if (Number.isFinite(n)) change(n);
      }} />;
    if (choices) return <select {...attrs} value={value} onChange={e => change(e.target.value)}>
      {[...new Set([...choices, value])].map(item => <option key={item} value={item}>{item}</option>)}
    </select>;
    if (value.includes('\n') || name === 'comment') return <textarea {...attrs} rows={3} value={value}
      onChange={e => change(e.target.value)} />;
    return <input {...attrs} value={value} onChange={e => change(e.target.value)} />;
  }
  return <label className="rule-field" title={name}><span>{caption(name, w)}</span>{control()}</label>;
}

function AddField({ fields, change }: { fields: Fields; change: (next: Data) => void }) {
  const w = useWords();
  const [name, setName] = useState('');
  const [type, setType] = useState('text');
  const suggestions = useId();
  const key = name.trim();
  const exists = Object.prototype.hasOwnProperty.call(fields, key);
  return <details className="rule-extra">
    <summary>{w('添加字段', 'Add field')}</summary>
    <div className="rule-row">
      <input data-testid="rule-key" list={suggestions} placeholder={w('字段名', 'Field name')}
        aria-label={w('字段名', 'Field name')} value={name} onChange={e => setName(e.target.value)} />
      <datalist id={suggestions}>
        {Object.keys(names).filter(k => !(k in fields)).map(k => <option key={k} value={k}>{caption(k, w)}</option>)}
      </datalist>
      <select data-testid="rule-kind" aria-label={w('字段类型', 'Field type')} value={type}
        onChange={e => setType(e.target.value)}><Types /></select>
      <button type="button" data-testid="rule-add-field" disabled={!key || exists} onClick={() => {
        change({ ...fields, [key]: empty[type] });
        setName('');
      }}>{exists ? w('已存在', 'Already exists') : w('添加', 'Add')}</button>
    </div>
  </details>;
}

function replace(root: Data, path: Path, next: Data): Data {
  if (!path.length) return next;
  const [key, ...rest] = path;
  if (Array.isArray(root)) return root.map((item, i) => i === key ? replace(item, rest, next) : item);
  const fields = root as Fields;
  return { ...fields, [key]: replace(fields[key], rest, next) };
}

function Details({ path, value, change, open }: {
  path: Path; value: Data; change: (next: Data) => void; open: (path: Path) => void;
}) {
  const w = useWords();
  const id = path.join('.');
  if (!isGroup(value)) return <Field name="value" id={id} value={value} change={change} />;
  if (Array.isArray(value)) return <button type="button" data-testid={`rule-open-${id}`}
    onClick={() => open(path)}>{w('打开列表', 'Open list')} ({value.length}) ›</button>;
  const entries = Object.entries(value);
  return <>
    {path.length > 0 && <div className="rule-row">
      {entries.map(([key, item]) => isGroup(item) && <button type="button" key={key}
        data-testid={`rule-open-${id}.${key}`} onClick={() => open([...path, key])}>
        {caption(key, w)} · {Array.isArray(item) ? item.length : describe(item) || Object.keys(item).length} ›
      </button>)}
    </div>}
    <div className="rule-grid">
      {entries.map(([key, item]) => !isGroup(item) && <Field key={key} name={key}
        id={path.length ? `${id}.${key}` : key} value={item}
        change={next => change({ ...value, [key]: next })} />)}
    </div>
    <AddField fields={value} change={change} />
  </>;
}

export function RuleEditor({ file, value, onChange }: Props) {
  const w = useWords();
  const root = value as Data;
  const groups = isGroup(root) && !Array.isArray(root) ? Object.keys(root).filter(key => isGroup(root[key])) : [];
  const first = ['objectiveRules', 'commands', 'nodes', 'rooms'].find(key => groups.includes(key));
  const [location, setLocation] = useState<Path>(first ? [first] : []);
  const [selected, select] = useState(0);
  const [query, search] = useState('');
  const [kind, setKind] = useState('');

  function open(path: Path, index = 0) {
    setLocation(path);
    select(index);
    search('');
    setKind('');
  }

  // Undo may remove an ancestor. Keep the nearest existing panel accessible.
  const path: Path = [];
  const crumbs: string[] = [];
  let current = root;
  for (const key of location) {
    if (!isGroup(current)) break;
    const next: Data = Array.isArray(current) ? current[Number(key)] : current[key];
    if (!isGroup(next)) break;
    path.push(key);
    crumbs.push(typeof key === 'number' ? describe(next) || `#${key + 1}` : caption(key, w));
    current = next;
  }

  const items = Array.isArray(current) ? current : undefined;
  const index = items ? Math.min(selected, items.length - 1) : 0;
  const active = items ? items[index] : current;
  const target = items ? [...path, index] : path;
  const group = path.join('.') || 'root';
  const template = templates.get(String(path[path.length - 1]));
  const rows = items?.map((item, i) => {
    const name = describe(item) || w('未命名', 'Untitled');
    const values = isGroup(item) ? Object.values(item).filter(v => typeof v === 'string') : [item];
    return { name, i, text: [name, ...values].join(' ').toLowerCase() };
  }) ?? [];
  const matches = rows.filter(r => r.text.includes(query.trim().toLowerCase()));

  function append(item: Data) {
    if (!items) return;
    const copy = newItem(String(path[path.length - 1]), items, item);
    onChange(replace(root, path, [...items, copy]));
    open(path, items.length);
  }

  const sample = items?.[0];
  const itemType = kind || (Array.isArray(sample) ? 'list' : sample == null || typeof sample === 'string' ? 'text' : typeof sample);
  return <section className="rule-editor" data-testid="rule-editor" aria-label={file}>
    <nav className="rule-row" aria-label={w('分组', 'Sections')}>
      <button type="button" data-testid="rule-group-root" aria-pressed={!path.length}
        onClick={() => open([])}>{w('基本信息', 'General')}</button>
      {groups.map(key => <button type="button" key={key} data-testid={`rule-group-${key}`}
        aria-pressed={path[0] === key} onClick={() => open([key])}>{caption(key, w)}</button>)}
    </nav>
    {path.length > 1 && <nav className="rule-row rule-crumbs" aria-label={w('编辑路径', 'Path')}>
      {crumbs.map((part, i) => {
        const isItem = typeof path[i] === 'number';
        const end = isItem ? i : i + 1;
        return <button type="button" key={i} data-testid={`rule-crumb-${i}`} disabled={i === path.length - 1}
          onClick={() => open(path.slice(0, end), Number(path[end]) || 0)}>{part}</button>;
      })}
    </nav>}
    <div className={items ? 'rule-split' : undefined}>
      {items && <aside className="rule-index">
        <div className="rule-row">
          {!template && <select data-testid="rule-item-kind" value={itemType}
            aria-label={w('新条目类型', 'New item type')} onChange={e => setKind(e.target.value)}><Types /></select>}
          <button type="button" data-testid="rule-add" onClick={() => append(template ?? empty[itemType])}>
            + {w('新增', 'Add')}
          </button>
          <small>{matches.length} / {items.length}</small>
        </div>
        <input type="search" placeholder={w('按名称或 ID 查找', 'Find by name or ID')}
          aria-label={w('查找条目', 'Find item')} data-testid="rule-search" value={query}
          onChange={e => {
            const q = e.target.value;
            search(q);
            if (q.trim()) select(rows.find(r => r.text.includes(q.trim().toLowerCase()))?.i ?? 0);
          }} />
        <div className="rule-list">
          {matches.map(({ i, name }) => <button type="button" key={i} title={name}
            data-testid={`rule-item-${group}.${i}`} aria-pressed={index === i} onClick={() => select(i)}>
            <small>{i + 1}</small> {name}
          </button>)}
        </div>
      </aside>}
      <div className="rule-detail" key={target.join('.')}>
        {items && !matches.length ? <p>{items.length ? w('没有匹配的条目', 'No matching items') :
          w('列表为空，点击新增开始编辑。', 'This list is empty. Choose Add to begin.')}</p> : <>
          {items && <div className="rule-row">
            <strong>{rows[index].name}</strong>
            <button type="button" data-testid="rule-copy" onClick={() => append(active)}>{w('拷贝', 'Duplicate')}</button>
            <button type="button" data-testid="rule-delete" onClick={() => {
              onChange(replace(root, path, items.filter((_, i) => i !== index)));
              open(path, Math.max(0, index - 1));
            }}>{w('删除', 'Delete')}</button>
          </div>}
          <Details path={target} value={active} open={open} change={next => {
            // Renaming the only match must not unmount the input mid-edit.
            if (query) search('');
            onChange(replace(root, target, next));
          }} />
        </>}
      </div>
    </div>
  </section>;
}
