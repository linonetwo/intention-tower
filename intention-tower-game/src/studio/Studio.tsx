import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { setLanguage, translateLabel } from '../i18n';
import { emptyStory } from '../story/model';
import { references } from './documents';
import { edit, request, type History, type Project } from './project';
import { validate } from './validate';
import { StoryEditor } from './StoryEditor';
import { StageEditor } from './StageEditor';
import { RuleEditor } from './RuleEditor';
import { CharacterEditor } from './CharacterEditor';
import { modAssetsStore } from '../store/useModAssets';
import { clearLocalProject, hasLocalProject, isBundledProject, sourceMode } from '../data/levels/projects';
import '../fonts.css';
import './studio.css';

const params = new URLSearchParams(location.search);
type Tab = 'stage' | 'characters' | 'story' | 'level' | 'commands' | 'minds' | 'scene';
void modAssetsStore.getState().init();

function Studio() {
  const { i18n } = useTranslation();
  const en = i18n.language === 'en';
  const tr = (zh: string, english: string) => en ? english : zh;
  const [ids, setIds] = useState<string[]>([]);
  const [id, setId] = useState(params.get('level') ?? 'face-saving');
  const [saved, setSaved] = useState<Project>();
  const [history, setHistory] = useState<History>();
  const [tab, setTab] = useState<Tab>('stage');
  const [mind, setMind] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const files = history?.present;
  const dirty = files !== saved?.files;
  const issues = files ? validate(files) : [];
  const level = files?.['level.jsonld'];
  const minds = files ? Object.keys(files).filter(name => name.endsWith('.jsonld') &&
    !['level.jsonld', 'commands.jsonld'].includes(name)) : [];
  const tabs: [Tab, string][] = [
    ['stage', tr('舞台', 'Stage')], ['characters', tr('角色造型', 'Characters')], ['story', tr('剧情', 'Story')],
    ['level', tr('关卡与目标', 'Level & goals')], ['commands', tr('命令', 'Commands')],
    ['minds', tr('初始图谱', 'Mind graphs')], ['scene', tr('地形与房间', 'Map & rooms')],
  ];

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    setError('');
    try { await action(); }
    catch (err) { setError(String(err)); }
    finally { setBusy(false); }
  }

  async function open(next: string, source?: string) {
    const project = source ? await request<Project>(next, 'POST', { source }) : await request<Project>(next);
    setSaved(project);
    setHistory({ past: [], present: project.files, future: [] });
    setId(next);
    setMind('');
    const resumeTab = next === params.get('level') && tabs.find(([key]) => key === params.get('tab'));
    setTab(resumeTab ? resumeTab[0] : 'stage');
    window.history.replaceState(null, '', `?level=${next}`);
    if (source) setIds(await request<string[]>());
  }

  useEffect(() => {
    void run(async () => { setIds(await request<string[]>()); await open(id); });
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function change(name: string, value: unknown) {
    setNotice('');
    setError('');
    setHistory(h => edit(h!, name, value));
  }

  async function save() {
    const { revision } = await request<{ revision: string }>(id, 'PUT', { files, revision: saved!.revision });
    setSaved({ revision, files: files! });
    setNotice(tr('已保存 · 引擎校验通过', 'Saved · engine check passed'));
  }

  function duplicate() {
    const next = prompt(tr('新关卡 ID（英文小写、数字、- 或 _）', 'New level ID (a-z, 0-9, - or _)'), `${id}-copy`);
    if (next) void run(() => open(next, id));
  }

  async function play() {
    if (dirty) await save();
    location.href = `/?studio-level=${encodeURIComponent(id)}&tab=${tab}${sourceMode ? '&mcp-test=1' : ''}`;
  }

  function restore() {
    if (!confirm(tr('移除本机修改，恢复游戏内置版本？', 'Remove your local changes and restore the original level?'))) return;
    clearLocalProject(id);
    void run(() => open(id));
  }

  const file = tab === 'minds' ? mind || minds[0] : tab === 'scene' ? 'scene.json' : `${tab}.jsonld`;
  const discard = () => !dirty || confirm(tr('丢弃未保存的修改？', 'Discard unsaved changes?'));
  const title = level && translateLabel(level.label);
  const undo = () => {
    if (!history?.past.length) return;
    const { past, present, future } = history;
    setHistory({ past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] });
    setNotice(''); setError('');
  };
  const redo = () => {
    if (!history?.future.length) return;
    const { past, present, future } = history;
    setHistory({ past: [...past, present], present: future[0], future: future.slice(1) });
    setNotice(''); setError('');
  };

  return <main className="workshop" aria-busy={busy}>
    <header className="workshop-head" data-dirty={dirty}>
      <div>
        <span className="kicker">{sourceMode ? tr('项目文件', 'Project files') : tr('本机创作', 'On this device')}</span>
        <h1>{tr('关卡工坊', 'Level studio')}</h1>
      </div>
      <button data-testid="studio-menu" disabled={busy} onClick={() => { if (discard()) location.href = '/'; }}>{tr('返回选关', 'Main menu')}</button>
      <select aria-label={tr('关卡', 'Level')} data-testid="studio-level" value={id} disabled={busy}
        onChange={e => { const next = e.target.value; if (discard()) void run(() => open(next)); }}>
        {ids.map(key => <option key={key} value={key}>{translateLabel(`level.${key}.name`) === `level.${key}.name`
          ? key : `${translateLabel(`level.${key}.name`)} · ${key}`}</option>)}
      </select>
      <button data-testid="studio-copy" disabled={busy || dirty} onClick={duplicate}>{tr('复制为新关', 'Duplicate')}</button>
      {hasLocalProject(id) && isBundledProject(id) && <button data-testid="studio-restore"
        disabled={busy || dirty} onClick={restore}>{tr('恢复原版', 'Restore original')}</button>}
      <button onClick={() => setLanguage(en ? 'zh-CN' : 'en')}>{en ? '中文' : 'EN'}</button>
      <div className="workshop-spacer" />
      <button data-testid="studio-undo" disabled={busy || !history?.past.length} onClick={undo}>{tr('撤销', 'Undo')}</button>
      <button data-testid="studio-redo" disabled={busy || !history?.future.length} onClick={redo}>{tr('重做', 'Redo')}</button>
      <button data-testid="studio-save" disabled={busy || !files || !!issues.length} onClick={() => void run(save)}>
        {tr('保存', 'Save')}{dirty && ' *'}</button>
      <button className="play" data-testid="studio-play" disabled={busy || !files || !!issues.length}
        onClick={() => void run(play)}>
        ▶ {dirty ? tr('保存并试玩', 'Save & play') : tr('试玩', 'Play')}</button>
    </header>
    <div className="workshop-status" role="status">
      {busy ? tr('正在读取或校验关卡…', 'Reading or checking level…') : error || issues.join('\n') || notice ||
        (dirty ? tr('草稿 · 尚未保存', 'Unsaved draft') : title)}
    </div>
    {files && level && <fieldset className="workshop-page" key={id} disabled={busy}>
      <nav className="workshop-tabs">{tabs.map(([key, label]) =>
        <button key={key} data-testid={`studio-${key === 'level' ? 'goals' : key}`} aria-pressed={tab === key}
          onClick={() => setTab(key)}>{label}</button>)}</nav>
      {tab === 'stage' ? <StageEditor level={level} scene={files['scene.json']} onChange={change} />
        : tab === 'characters' ? <CharacterEditor level={level} onChange={next => change('level.jsonld', next)} />
        : tab === 'story' ? <StoryEditor story={files['story.json'] ?? emptyStory()} {...references(files)}
          onChange={next => change('story.json', next)} />
        : <>
          {tab === 'minds' && <select data-testid="studio-mind" value={file} onChange={e => setMind(e.target.value)}>
            {minds.map(name => <option key={name}>{name}</option>)}</select>}
          {files[file] !== undefined ? <RuleEditor key={file} file={file} value={files[file]} onChange={next => change(file, next)} />
            : <p>{tr('本关使用默认地面，可在舞台页创建地形。', 'This level uses the default floor. Create terrain on the Stage tab.')}</p>}
        </>}
    </fieldset>}
  </main>;
}

createRoot(document.getElementById('studio')!).render(<Studio />);
