import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Choice, Entry, Passage, Story, TextPair } from '../story/model';
import './story.css';

interface Props {
  story: Story;
  actors: string[];
  commands: string[];
  objectives: string[];
  onChange: (next: Story) => void;
}

const blank: TextPair = { 'zh-CN': '', en: '' };
const hasText = (pair: TextPair) => pair['zh-CN'] || pair.en;

function useWords() {
  const { i18n } = useTranslation();
  return (zh: string, en: string) => i18n.language === 'en' ? en : zh;
}

function PairFields({ id, text = blank, rows = 2, change }: {
  id: string; text?: TextPair; rows?: number; change: (value: TextPair) => void;
}) {
  return <div className="st-pair">
    {(['zh-CN', 'en'] as const).map(lang => <label key={lang}>
      <span>{lang === 'en' ? 'EN' : '中文'}</span>
      <textarea data-testid={`${id}-${lang}`} lang={lang} rows={rows} value={text[lang]}
        onChange={event => change({ ...text, [lang]: event.target.value })} />
    </label>)}
  </div>;
}

function Checks({ id, options, value, change }: {
  id: string; options: string[]; value: string[]; change: (next: string[]) => void;
}) {
  return <div className="st-checks">
    {[...new Set([...options, ...value])].map(key => <label key={key}>
      <input type="checkbox" data-testid={`${id}-${key}`} checked={value.includes(key)}
        onChange={event => change(event.target.checked ? [...value, key] : value.filter(v => v !== key))} />
      {key}
    </label>)}
  </div>;
}

function options(ids: string[]) {
  return ids.map(id => <option key={id} value={id}>{id}</option>);
}

const cardWidth = 174;
const cardHeight = 106;
const stepX = cardWidth + 42;
const stepY = cardHeight + 24;
const commandHeight = 32;
type Point = { x: number; y: number };

function layout(story: Story) {
  const ids = Object.keys(story.nodes);
  const starts = new Set(story.entries.map(entry => entry.start));
  const after = new Map<string, string[]>();
  for (const entry of story.entries) {
    for (const [objective, id] of Object.entries(entry.after)) {
      after.set(id, [...new Set([...(after.get(id) ?? []), objective])]);
    }
  }
  const replies = new Map<string, string[]>();
  for (const [command, { reply }] of Object.entries(story.commands)) {
    if (reply) replies.set(reply, [...(replies.get(reply) ?? []), command]);
  }
  const links = ids.flatMap(from => [...new Set(story.nodes[from].choices.map(c => c.to))]
    .filter(to => ids.includes(to)).map(to => ({ from, to })));
  const columns: string[][] = [];
  const pending = new Set(ids);
  // Keep deeper branches in the final column, including cycles.
  let layer = ids.filter(id => starts.has(id) || after.has(id));
  while (layer.length && columns.length < 2) {
    columns.push(layer);
    layer.forEach(id => pending.delete(id));
    const next = links.filter(link => layer.includes(link.from)).map(link => link.to);
    layer = [...new Set(next.filter(id => pending.has(id)))];
  }
  if (pending.size) columns.push([...pending]);
  const sourceHeight = (id: string) => replies.has(id) ? replies.get(id)!.length * commandHeight + 20 : 0;
  const heights = columns.map(column => column.reduce((sum, id) => sum + stepY + sourceHeight(id), 0));
  const height = Math.max(...heights) + 12;
  const points = new Map<string, Point>();
  columns.forEach((column, i) => {
    let y = 18 + Math.min(stepY, (height - 12 - heights[i]) / 2);
    for (const id of column) {
      y += sourceHeight(id);
      points.set(id, { x: 21 + i * stepX, y });
      y += stepY;
    }
  });
  return { starts, after, replies, links, points, width: columns.length * stepX, height };
}

function arrow(a: Point, b: Point) {
  const x = a.x + cardWidth;
  const y = a.y + cardHeight / 2;
  const end = b.y + cardHeight / 2;
  if (a.x < b.x) return `M${x},${y} C${x + 32},${y} ${b.x - 32},${end} ${b.x - 3},${end}`;
  if (a === b) return `M${x},${y - 14} c26,0 26,28 3,28`;
  if (a.x === b.x) return `M${x},${y} C${x + 23},${y} ${x + 23},${end} ${x + 3},${end}`;
  const rail = a.y - 12;
  return `M${a.x},${y} h-14 V${rail} H${b.x + cardWidth + 14} V${end} h-11`;
}

function PassageMap({ story, selected, select, command, editCommand }: {
  story: Story; selected: string; select: (id: string) => void;
  command?: string; editCommand: (id: string) => void;
}) {
  const w = useWords();
  const marker = useId();
  const board = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const pane = board.current;
    const card = active.current;
    if (!pane || !card) return;
    if (card.offsetTop < pane.scrollTop || card.offsetTop + card.offsetHeight > pane.scrollTop + pane.clientHeight) {
      pane.scrollTop = card.offsetTop - 16;
    }
    if (card.offsetLeft < pane.scrollLeft || card.offsetLeft + card.offsetWidth > pane.scrollLeft + pane.clientWidth) {
      pane.scrollLeft = card.offsetLeft - 16;
    }
  }, [selected, command]);
  const { starts, after, replies, links, points, width, height } = layout(story);
  return <div className="st-board" ref={board} data-testid="story-graph">
    <div className="st-map" style={{ width, height }}>
      <svg width={width} height={height} aria-hidden="true">
        <defs>
          {['normal', 'active'].map(kind => <marker key={kind} id={`${marker}-${kind}`} orient="auto"
            markerWidth="6" markerHeight="6" refX="5" refY="3">
            <path className={`st-tip-${kind}`} d="M0 0L6 3L0 6Z" />
          </marker>)}
        </defs>
        {links.map(({ from, to }, index) => {
          const kind = from === selected || to === selected ? 'active' : 'normal';
          return <path key={index} className={`st-link-${kind}`} fill="none"
            d={arrow(points.get(from)!, points.get(to)!)} markerEnd={`url(#${marker}-${kind})`} />;
        })}
        {[...points].map(([id, point]) => replies.has(id) &&
          <path key={id} className="st-trigger" data-testid={`story-trigger-${id}`}
            d={`M${point.x + cardWidth / 2},${point.y - 20} v17`} markerEnd={`url(#${marker}-normal)`} />)}
      </svg>
      {[...points].flatMap(([id, point]) => (replies.get(id) ?? []).map((key, i, list) =>
        <button type="button" className="st-command" data-testid={`story-command-source-${key}`}
          key={key} aria-pressed={key === command} title={key} onClick={() => editCommand(key)}
          ref={key === command ? active : null}
          style={{ left: point.x, top: point.y - 20 - commandHeight * (list.length - i), width: cardWidth,
            height: commandHeight }}>
          <span>{w('命令', 'Cmd')}</span>{key}
        </button>))}
      {[...points].map(([id, point]) => {
        const { line, choices } = story.nodes[id];
        const kind = starts.has(id) ? 'entry' : after.has(id) ? 'after' : replies.has(id) ? 'reply' : 'passage';
        const label = { entry: w('入口', 'Start'), after: w('目标后', 'After'), reply: w('回复', 'Reply'), passage: w('段落', 'Passage') };
        const preview = w(line['zh-CN'], line.en) || hasText(line) || w('未填写台词', 'No dialogue yet');
        return <button type="button" className="st-node" key={id} data-testid={`story-node-${id}`}
          data-kind={kind} aria-pressed={!command && selected === id} ref={!command && selected === id ? active : null}
          title={[id, ...after.get(id) ?? [], preview].join('\n')} onClick={() => select(id)}
          style={{ left: point.x, top: point.y, width: cardWidth, height: cardHeight }}>
          <span className="st-meta">
            <span>{label[kind]}{after.has(id) && ` · ${after.get(id)!.join(', ')}`}</span>
            {choices.length > 0 && <span>{choices.length} ↗</span>}
          </span>
          <strong>{id}</strong>
          <span className="st-preview">{preview}</span>
        </button>;
      })}
    </div>
  </div>;
}

function nextEntry(actors: string[], entries: Entry[], start: string): Entry {
  for (const actor of actors) {
    const target = actors.find(id => (actor !== id || actors.length === 1)
      && !entries.some(e => e.actors.includes(actor) && e.targets.includes(id)));
    if (target) return { actors: [actor], targets: [target], start, after: {} };
  }
  return { actors: actors.slice(0, 1), targets: [], start, after: {} };
}

function Entries({ story, actors, objectives, onChange }: Props) {
  const w = useWords();
  const { entries } = story;
  const nodes = Object.keys(story.nodes);
  const [current, setCurrent] = useState(0);
  const entry = entries[current];
  function update(patch: Partial<Entry>) {
    onChange({ ...story, entries: entries.map((e, i) => i === current ? { ...e, ...patch } : e) });
  }
  function add() {
    setCurrent(entries.length);
    onChange({ ...story, entries: [...entries, nextEntry(actors, entries, nodes[0])] });
  }
  function remove() {
    setCurrent(Math.max(0, current - 1));
    onChange({ ...story, entries: entries.filter((_, i) => i !== current) });
  }
  return <>
    <div className="st-row">
      {entry && <select aria-label={w('入口', 'Entry')} data-testid="story-entry" value={current}
        onChange={e => setCurrent(Number(e.target.value))}>
        {entries.map((e, i) => <option key={i} value={i}>
          {i + 1}. {e.actors.join(', ')} → {e.targets.join(', ')}
        </option>)}
      </select>}
      <button type="button" data-testid="story-add-entry" onClick={add} disabled={!nodes.length}>
        + {w('入口', 'Entry')}
      </button>
    </div>
    {entry && <>
      <h4>{w('操作者', 'Actors')}</h4>
      <Checks id="story-entry-actor" options={actors} value={entry.actors} change={value => update({ actors: value })} />
      <h4>{w('交谈对象', 'Targets')}</h4>
      <Checks id="story-entry-target" options={actors} value={entry.targets} change={value => update({ targets: value })} />
      <label className="st-field">{w('起始段落', 'Start passage')}
        <select data-testid="story-entry-start" value={entry.start} onChange={e => update({ start: e.target.value })}>
          {options(nodes)}
        </select>
      </label>
      <details open>
        <summary>{w('完成目标后切换入口', 'Start after objective')}</summary>
        {[...new Set([...objectives, ...Object.keys(entry.after)])].map(id => <label className="st-field" key={id}>
          {id}
          <select data-testid={`story-entry-after-${id}`} value={entry.after[id] ?? ''} onChange={e => {
            const after = { ...entry.after };
            if (e.target.value) after[id] = e.target.value;
            else delete after[id];
            update({ after });
          }}>
            <option value="">{w('保持不变', 'No change')}</option>
            {options(nodes)}
          </select>
        </label>)}
      </details>
      <button className="st-remove" type="button" data-testid="story-remove-entry" onClick={remove}>
        {w('删除入口', 'Remove entry')}
      </button>
    </>}
  </>;
}

function Commands({ commands, story, onChange, current, setCurrent }: Props & {
  current: string; setCurrent: (id: string) => void;
}) {
  const w = useWords();
  const ids = [...new Set([...commands, ...Object.keys(story.commands)])];
  if (!ids.length) return <p>{w('本关无命令。', 'No commands in this level.')}</p>;
  const id = ids.includes(current) ? current : ids[0];
  const { label, reply } = story.commands[id] ?? {};
  function update(label?: TextPair, reply?: string) {
    const next = { ...story.commands };
    if (label || reply) next[id] = { label, reply };
    else delete next[id];
    onChange({ ...story, commands: next });
  }
  return <>
    <label className="st-field">{w('命令', 'Command')}
      <select data-testid="story-command" value={id} onChange={e => setCurrent(e.target.value)}>
        {options(ids)}
      </select>
    </label>
    <h4>{w('命令台词', 'Command text')}</h4>
    <PairFields id="story-command-label" text={label} rows={3}
      change={pair => update(hasText(pair) ? pair : undefined, reply)} />
    <p>{w('两种语言都留空时，沿用命令名称。', 'Leave both blank to use the command name.')}</p>
    <label className="st-field">{w('回复段落', 'Reply passage')}
      <select data-testid="story-command-reply" value={reply ?? ''} onChange={e => update(label, e.target.value || undefined)}>
        <option value="">{w('无回复', 'No reply')}</option>
        {options(Object.keys(story.nodes))}
      </select>
    </label>
  </>;
}

function Endings({ story, onChange }: Props) {
  const w = useWords();
  return <>{(['won', 'lost'] as const).map(result => <section key={result}>
    <h4>{result === 'won' ? w('胜利结语', 'Victory') : w('失败结语', 'Defeat')}</h4>
    <PairFields id={`story-ending-${result}`} text={story.endings[result]} rows={3} change={pair => {
      const endings = { ...story.endings };
      if (hasText(pair)) endings[result] = pair;
      else delete endings[result];
      onChange({ ...story, endings });
    }} />
  </section>)}</>;
}

function PassageFields({ story, actors, objectives, commands, onChange, id, branch }: Props & {
  id: string; branch: (index: number) => void;
}) {
  const w = useWords();
  const [expanded, expand] = useState(0);
  const passage = story.nodes[id];
  const { choices, speaker, line } = passage;
  const referenced = story.entries.some(e => e.start === id || Object.values(e.after).includes(id)) ||
    Object.values(story.commands).some(command => command.reply === id) ||
    Object.entries(story.nodes).some(([from, node]) => from !== id && node.choices.some(c => c.to === id));
  function remove() {
    const nodes = { ...story.nodes };
    delete nodes[id];
    onChange({ ...story, nodes });
  }
  function update(patch: Partial<Passage>) {
    onChange({ ...story, nodes: { ...story.nodes, [id]: { ...passage, ...patch } } });
  }
  function edit(index: number, change: Partial<Choice>) {
    update({ choices: choices.map((choice, i) => i === index ? { ...choice, ...change } : choice) });
  }
  function add() {
    expand(choices.length);
    update({ choices: [...choices, { label: blank, to: '@end' }] });
  }
  return <>
    <div className="st-row">
      <h3 data-testid="story-selected-id">{id}</h3>
      <button className="st-remove" type="button" data-testid="story-remove-node" disabled={referenced}
        title={referenced ? w('请先解除入口、选择或命令的引用', 'Unlink entries, choices or commands first') : undefined}
        onClick={remove}>{w('删除段落', 'Remove passage')}</button>
    </div>
    <label className="st-field">{w('说话人', 'Speaker')}
      <select data-testid="story-speaker" value={speaker ?? '@target'}
        onChange={e => update({ speaker: e.target.value === '@target' ? undefined : e.target.value })}>
        <option value="@target">{w('交谈对象', 'Target')} · @target</option>
        <option value="@actor">{w('操作者', 'Actor')} · @actor</option>
        <option value="@class">{w('全班', 'Class')} · @class</option>
        {options(actors)}
      </select>
    </label>
    <h4>{w('台词', 'Dialogue')}</h4>
    <PairFields id="story-line" text={line} rows={3} change={value => update({ line: value })} />
    <div className="st-row">
      <h4>{w('选择', 'Choices')} · {choices.length}</h4>
      <button type="button" data-testid="story-add-choice" onClick={add}>+ {w('添加选择', 'Add choice')}</button>
    </div>
    {choices.map(({ label, to, when }, i) => {
      const prefix = `story-choice-${i}`;
      const open = i === expanded;
      return <div key={i} className="st-choice">
        <button type="button" className="st-summary" data-testid={prefix} aria-expanded={open}
          onClick={() => expand(open ? -1 : i)}>
          {open ? '▾' : '▸'} {i + 1}
          <span>{w(label['zh-CN'], label.en) || hasText(label) || w('新选择', 'New choice')}</span>
          <span>→ {to}</span>
        </button>
        {open && <div className="st-branch">
          <PairFields id={prefix} text={label} change={value => edit(i, { label: value })} />
          <div className="st-row">
            <label className="st-field">{w('跳转至', 'Go to')}
              <select data-testid={`${prefix}-to`} value={to} onChange={e => edit(i, { to: e.target.value })}>
                {options(Object.keys(story.nodes))}
                <option value="@start">@start · {w('重算入口', 'Recheck entry')}</option>
                <option value="@end">@end · {w('结束对话', 'Close dialogue')}</option>
              </select>
            </label>
            <button type="button" data-testid={`${prefix}-new`} onClick={() => branch(i)}>
              + {w('新段落', 'New passage')}
            </button>
          </div>
          <label className="st-field">{w('显示条件', 'Show after objective')}
            <select data-testid={`${prefix}-when`} value={when ?? ''}
              onChange={e => edit(i, { when: e.target.value || undefined })}>
              <option value="">{w('始终显示', 'Always visible')}</option>
              {options(objectives)}
            </select>
          </label>
          <button className="st-remove" type="button" data-testid={`${prefix}-remove`} onClick={() => {
            expand(Math.max(0, i - 1));
            update({ choices: choices.filter((_, index) => i !== index) });
          }}>{w('删除选择', 'Remove choice')}</button>
        </div>}
      </div>;
    })}
    <details>
      <summary data-testid="story-commands-toggle">{w('限定命令', 'Command filter')} · {
        passage.commands?.length ?? w('全部可用', 'Unrestricted')
      }</summary>
      <label className="st-limit">
        <input type="checkbox" data-testid="story-limit-commands" checked={!!passage.commands}
          onChange={e => update({ commands: e.target.checked ? [] : undefined })} />
        {w('仅允许勾选的命令', 'Allow only checked commands')}
      </label>
      {passage.commands && <>
        <Checks id="story-allow" options={commands} value={passage.commands}
          change={value => update({ commands: value })} />
        {!passage.commands.length && <p>{w('此段落不显示任何命令。', 'All commands hidden here.')}</p>}
      </>}
    </details>
  </>;
}

function NewPassage({ story, source, create, cancel }: {
  story: Story; source?: string; create: (id: string) => void; cancel: () => void;
}) {
  const w = useWords();
  const [draft, setDraft] = useState('');
  const id = draft.trim();
  const problem = Object.keys(story.nodes).includes(id) ? w('段落 ID 已存在。', 'Passage ID already exists.')
    : /^@|[\s/]/.test(id) ? w('不能以 @ 开头或包含空格、斜杠。', 'No leading @, spaces or slashes.') : '';
  return <>
    <h3>{w('新建段落', 'New passage')}</h3>
    {source && <p>{w('自动连接自', 'Link from')} {source}</p>}
    <label className="st-field">{w('段落 ID', 'Passage ID')}
      <input autoFocus type="text" data-testid="story-new-id" value={draft} placeholder="new-passage"
        onChange={e => setDraft(e.target.value)} onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') cancel();
          if (e.key === 'Enter') {
            e.preventDefault();
            if (id && !problem) create(id);
          }
        }} />
    </label>
    {problem && <p role="alert">{problem}</p>}
    <div className="st-row">
      <button type="button" onClick={cancel}>{w('取消', 'Cancel')}</button>
      <button type="button" className="st-primary" data-testid="story-create-node" disabled={!id || !!problem}
        onClick={() => create(id)}>{w('创建段落', 'Create passage')}</button>
    </div>
  </>;
}

export function StoryEditor(props: Props) {
  const { story, actors, onChange } = props;
  const w = useWords();
  const tabs = {
    passage: w('段落', 'Passage'), entries: w('入口', 'Entries'),
    commands: w('命令', 'Commands'), endings: w('结语', 'Endings'),
  };
  type Tab = keyof typeof tabs;
  const ids = Object.keys(story.nodes);
  const [tab, setTab] = useState<Tab>('passage');
  const [command, setCommand] = useState(props.commands[0]);
  const [active, setActive] = useState(story.entries[0]?.start ?? ids[0]);
  const [creating, setCreating] = useState<'new' | number | null>(null);
  const selected = ids.includes(active) ? active : ids[0];
  function select(id: string) {
    setActive(id);
    setTab('passage');
    setCreating(null);
  }
  function create(id: string) {
    const nodes = { ...story.nodes, [id]: { line: blank, choices: [] } };
    if (typeof creating === 'number') {
      const from = story.nodes[selected];
      const choices = from.choices.map((choice, i) => i === creating ? { ...choice, to: id } : choice);
      nodes[selected] = { ...from, choices };
    }
    const entries = !ids.length && !story.entries.length ? [nextEntry(actors, [], id)] : story.entries;
    onChange({ ...story, nodes, entries });
    select(id);
  }
  return <div className="story-editor" data-testid="story-editor">
    <section className="st-canvas">
      <div className="st-toolbar">
        <h3>{w('段落图', 'Passage map')} <span>{ids.length}</span></h3>
        <div className="st-legend">
          <span>{w('选择', 'Choice')}</span><span>{w('等待模拟', 'After simulation')}</span>
        </div>
        <button type="button" className="st-primary" data-testid="story-add-node" onClick={() => setCreating('new')}>
          + {w('新建段落', 'New passage')}
        </button>
      </div>
      {ids.length ? <PassageMap story={story} selected={selected} select={select}
        command={tab === 'commands' ? command : undefined}
        editCommand={id => { setCreating(null); setCommand(id); setTab('commands'); }} /> :
        <div className="st-empty">{w('新建首个段落，开始剧情。', 'Create the first passage to begin.')}</div>}
    </section>
    <section className="st-panel">
      <div className="st-tabs">
        {(Object.keys(tabs) as Tab[]).map(key => <button type="button" key={key}
          aria-pressed={creating === null && tab === key} data-testid={`story-tab-${key}`} onClick={() => {
            setCreating(null);
            setTab(key);
          }}>{tabs[key]}</button>)}
      </div>
      <div className="st-content" key={creating !== null ? 'create' : tab === 'passage' ? `node-${selected}` : tab}>
        {creating !== null ? <NewPassage story={story} create={create} cancel={() => setCreating(null)}
          source={typeof creating === 'number' ? `${selected} · ${creating + 1}` : undefined} />
          : tab === 'entries' ? <Entries {...props} />
            : tab === 'commands' ? <Commands {...props} current={command} setCurrent={setCommand} />
              : tab === 'endings' ? <Endings {...props} />
                : selected ? <PassageFields {...props} id={selected} branch={setCreating} />
                  : <p>{w('还没有段落。', 'No passages yet.')}</p>}
      </div>
    </section>
  </div>;
}
