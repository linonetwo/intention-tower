import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { waterBreadRoute, hinesSelfExperimentRoute } from './water-bread-route.mjs';
import { billiChoiceRoute } from './billi-choice-route.mjs';
import { teenRealityRoute } from './teen-reality-route.mjs';
import { triggerDuelRoute } from './trigger-duel-route.mjs';
import { illusionAwakeningRoute } from './illusion-awakening-route.mjs';
import { waveDismissalRoute, waveObservationEndRoute } from './wave-dismissal-route.mjs';
import { crowdRoute } from './crowd-route.mjs';
import { campChoiceRoute } from './camp-choice-route.mjs';
import { courtBrowser } from './court-browser.mjs';
import { guildBrowser } from './guild-browser.mjs';
import { inkBrowser } from './ink-browser.mjs';
import { campIdentities } from './lib/camp-identities.mjs';
import { rigPartCount } from './lib/rig.mjs';

const endpoint = process.env.BROWSER_MCP_URL ?? 'http://127.0.0.1:9233/mcp';
const fixtureFor = JSON.parse(await readFile(new URL('../assets/fixtures.json', import.meta.url), 'utf8'));
const output = resolve(process.env.EVIDENCE_DIR ?? 'verification-evidence');
const pavlovOnly = process.argv.includes('--pavlov-tempo');
const billiOnly = process.argv.includes('--billi-choice');
const teenOnly = process.argv.includes('--teen-reality-choice');
const triggerOnly = process.argv.includes('--trigger-narrative-duel');
const illusionOnly = process.argv.includes('--illusion-awakening');
const waveOnly = process.argv.includes('--wave-dismissal');
const crowdOnly = process.argv.includes('--crowd-market');
const campOnly = process.argv.includes('--camp-choice');
const courtOnly = process.argv.includes('--court-recess');
const guildOnly = process.argv.includes('--guild-lamp');
const inkOnly = process.argv.includes('--ink-refills');
const waterOnly = process.argv.includes('--water-bread') || process.argv.includes('--hines-self-experiment');
const language = process.env.UI_LANGUAGE ?? 'zh-CN';
assert.ok(['zh-CN', 'en'].includes(language), 'Supported browser evidence language');
await mkdir(output, { recursive: true });
const report = { backend: 'authoritative Rust standalone MCP', screenshotSource: 'real Chromium compositor', language, started: new Date().toISOString(), viewports: [], learning: [], errors: [] };
let id = 0;
async function call(name, args = {}, url = endpoint) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }) });
  const rpc = await response.json();
  if (rpc.error) throw new Error(`${name}: ${rpc.error.message}`);
  return JSON.parse(rpc.result.content.find(item => item.type === 'text').text);
}
const evaluate = script => call('evaluate_script', { script });
async function settle(screenshotName) {
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  const font = await evaluate(`(async()=>{
    const family='Intention CJK', font='12px "Intention CJK"', text='中文图谱学习奖励巴甫洛夫聪明猫';
    let timer;
    try {
      const result=await Promise.race([
        (async()=>{
          await document.fonts.ready;
          const faces=await document.fonts.load(font,text);
          await document.fonts.ready;
          const checked=document.fonts.check(font,text);
          return {family,font,text,loadedFaces:faces.map(face=>({family:face.family,status:face.status})),checked,passed:faces.length>0&&faces.every(face=>face.status==='loaded')&&checked};
        })(),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Self-hosted CJK font load timed out after 15 seconds')),15000)})
      ]);
      return result;
    } catch(error) {return {family,font,text,passed:false,error:String(error)}}
    finally {clearTimeout(timer)}
  })()`);
  const fonts = report.fonts ??= { family: 'Intention CJK', checks: 0, failures: [], passed: true };
  fonts.checks += 1;
  fonts.lastCheck = font;
  if (!font.passed) {
    fonts.passed = false;
    fonts.failures.push({ screenshot: screenshotName, ...font });
    process.exitCode = 1;
  }
  await evaluate(`Promise.allSettled([...document.querySelectorAll('[data-testid^="scene-background"], [data-testid^="scene-character-sprite-"], [data-rig-part]')].map(img=>img.decode()))`);
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
}
async function shot(name) {
  await closeNotebook();
  await settle(name);
  const data = await call('take_screenshot');
  assert.equal(data.source, 'chromium-compositor');
  await writeFile(resolve(output, `${name}.png`), Buffer.from(data.screenshot.split(',')[1], 'base64'));
}
async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try { await call('health'); return; } catch { await new Promise(done => setTimeout(done, 500)); }
  }
  throw new Error('Browser MCP never became ready');
}
async function waitScene() {
  await evaluate(`new Promise((resolve,reject)=>{
    let n=0;
    const timer=setInterval(()=>{
      if(document.querySelector('[data-testid="scene-viewport"]') && !document.querySelector('[data-testid="scene-loading"]')){
        clearInterval(timer);resolve(true);
      } else if(++n>300) {
        clearInterval(timer);reject(new Error('Scene art not ready'));
      }
    },50)
  })`);
}
async function load(level) {
  await call('open_main_menu');
  await clickControl(`level-card-${level}`);
  await waitScene();
}
const edgeId = 'learned_obs_it_concept_hear-metronome_dog-salivate';
const graph = world => world.characters.dog.mind_graph;
const weight = world => graph(world).edges[edgeId]?.weight ?? 0;
async function captureLearning(label) {
  const world = await call('snapshot');
  report.learning.push({ label, tick: world.tick, status: world.progress.status, weight: weight(world), stats: graph(world).conditioning_stats[edgeId] ?? null,
    ...(pavlovOnly ? { conditioningStats: graph(world).conditioning_stats, learnedEdges: Object.values(graph(world).edges).filter(edge => edge.learn_type === 'Classical') } : { graph: graph(world) }) });
  if (pavlovOnly || label === 'trained') await shot(`learning-${label}`);
  return world;
}
const clickControl = id => call('click', { selector: `[data-testid="${id}"]` });
const visible = id => evaluate(`!!document.querySelector('[data-testid="${id}"]')?.getClientRects().length`);
async function waitUI(condition, message) {
  return evaluate(`new Promise((resolve,reject)=>{const start=performance.now();function poll(){
    const world=window.__INTENTION_TEST__.state(), result=(${condition});
    if(result)resolve(result);
    else if(performance.now()-start>5000)reject(Error(${JSON.stringify(message)}));
    else requestAnimationFrame(poll);
  }poll()})`);
}
async function closeStory() {
  if (await visible('story-close')) await clickControl('story-close');
}
const visibleFeedback = () => evaluate(`['[role="dialog"]','[data-testid="story-line"]','[data-testid="tutorial-guide"]','[data-testid="objective-hud"]']
  .map(selector=>document.querySelector(selector)).find(e=>e?.getClientRects().length)?.innerText`);
const levelStory = id => readFile(new URL(`../assets/levels/${id}/story.json`, import.meta.url), 'utf8').then(JSON.parse);
async function autoStep(enabled) {
  await clickControl('experiment-menu-open');
  if (await evaluate(`document.querySelector('[data-testid="auto-step-command"]').getAttribute('aria-pressed')`) !== String(enabled)) {
    await clickControl('auto-step-command');
  }
  await closeNotebook();
}
async function actorPanel(open) {
  if (await visible('actor-panel') !== open) {
    const compact = await visible('dock-more');
    if (compact) await clickControl('dock-more');
    await clickControl('toggle-actor');
    if (compact) await waitUI(`!document.querySelector('[data-testid="toggle-actor"]')`, 'Dock menu did not close');
  }
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="actor-panel"]')`), open);
}
async function selectActor(id) {
  await clickControl(`scene-character-${id}`);
  assert.equal(await evaluate(`window.__itSceneDebug().actorId`), id);
  assert.ok(await evaluate(`!!document.querySelector('[data-testid="actor-panel"]')`), `Selecting ${id} opens the character panel`);
}
async function openActorGraph() {
  await actorPanel(true);
  await call('click', { selector: '[data-testid="actor-panel"] [data-tutorial="graph-tab"]' });
  await clickControl('actor-fullscreen');
  await evaluate(`new Promise((resolve,reject)=>{const start=performance.now();function poll(){
    if(document.querySelector('[role="dialog"] [data-testid="mind-graph-workbench"] .graph-node')) resolve(true);
    else if(performance.now()-start>5000) reject(new Error('Full-screen actor graph did not render'));
    else requestAnimationFrame(poll);
  }poll()})`);
}
async function closeActorGraph() {
  await clickControl('actor-fullscreen');
  await actorPanel(false);
}
async function showSceneItems(visible) {
  await actorPanel(true);
  await clickControl('actor-items');
  const selector = '[data-testid="actor-panel"] [role="tabpanel"] button[aria-pressed]';
  await call('click', { selector });
  assert.equal(await evaluate(`document.querySelector('${selector}').getAttribute('aria-pressed')`), String(visible));
  await actorPanel(false);
}
async function clickCommand(commandId, control) {
  await closeNotebook();
  await clickControl(control);
  await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(window.__INTENTION_TEST__.state().pending_commands.some(command=>command.command_id===${JSON.stringify(commandId)})){clearInterval(timer);resolve(true)}else if(++n>100){clearInterval(timer);reject(new Error('Real command button did not queue ${commandId}'))}},50)})`);
}
async function press(id, reach) {
  if (reach) await reach(id);
  await clickControl(id);
}
async function emptyHand(actor, reach) {
  await press('inventory-hand', reach);
  await waitUI(`!world.left_hand['${actor}']`, `${actor}: hand still occupied`);
}
// On a phone the scene is clipped, not scrollable. Walk within sight before
// switching control; in particular Tim and the outsider start 540 units apart.
async function walkNear(actor, x) {
  const from = (await call('snapshot')).characters[actor].position.x;
  if (Math.abs(x - from) > 90) {
    await call('drag_joystick', { actor, x:x - Math.sign(x - from) * 90 });
  }
}
async function clickCharacter(actor, target) {
  const id = `scene-character-${target}`;
  const offscreen = await evaluate(`(()=>{const e=document.querySelector('[data-testid="${id}"]');
    if(!e || !document.querySelector('[data-testid="scene-joystick"]'))return null;
    const r=e.getBoundingClientRect();return r.right<=0||r.left>=innerWidth ? Number(e.dataset.worldX) : null})()`);
  if (offscreen !== null) await walkNear(actor, offscreen);
  await clickControl(id);
}
async function controlPartner(actor, reach) {
  await closeStory();
  await actorPanel(true);
  await waitUI(`!!document.querySelector('[data-testid="actor-panel"][data-character="${actor}"] [data-testid="mind-graph-workbench"]')`,
    `Character panel did not show ${actor}'s graph`);
  assert.ok(await evaluate(`(()=>{const button=document.querySelector('[data-testid="actor-control"]:enabled');
    if(!button)return false;
    const r=button.getBoundingClientRect();
    return r.width>=44 && r.height>=44 && button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`),
    `${actor}: unobscured 44px control in the character panel`);
  await press('actor-control', reach);
}
async function switchActor(actor, selector, reach) {
  await closeStory();
  const current = await evaluate('window.__itSceneDebug().actorId');
  if (current === actor) return;
  if (await evaluate(`!!window.__INTENTION_TEST__.state().left_hand['${current}']`)) await emptyHand(current, reach);
  if (selector) await press(selector, reach);
  else {
    await clickCharacter(current, actor);
    await controlPartner(actor, reach);
  }
  await waitUI(`window.__itSceneDebug().actorId==='${actor}'`, `Could not take control of ${actor}`);
}
async function equip(world, actor, item, reach) {
  const held = world.left_hand[actor];
  if (held && held !== item) await emptyHand(actor, reach);
  if (!item || held === item) return;
  const owner = world.items[item].owner_id;
  if (!owner) {
    await press(`scene-tool-${item}`, reach);
    await waitUI(`world.items['${item}'].owner_id==='${actor}'`, `${actor} did not pick up ${item}`);
  } else assert.equal(owner, actor, `${item} belongs to another character`);
  await press(`inventory-${item}`, reach);
  await waitUI(`world.left_hand['${actor}']==='${item}'`, `${actor} did not equip ${item}`);
}
// The scene decides which commands are legal. A held tool may execute directly
// or offer several choices; clicking a single queued choice again cancels it.
async function playCommand(id, { actor, target, reach, auto = false, keepStory = false, actorSelector, targetSelector }) {
  await switchActor(actor, actorSelector, reach);
  const before = await call('snapshot');
  const cmd = before.command_defs.find(c => c.command_id === id);
  assert.ok(cmd, `${before.level_id}: missing command ${id}`);
  const recipient = cmd.targeting === 'NoTarget' ? null : target;
  if (cmd.targeting !== 'NoTarget') assert.ok(recipient, `${id}: missing target`);
  if (id !== 'erase-board-piece') await equip(before, actor, cmd.item_id, reach);
  const station = fixtureFor[id];
  const control = `command-${id}`;
  const queued = `world.pending_commands.some(c=>c.command_id==='${id}'&&c.actor_id==='${actor}'&&c.target_id===${JSON.stringify(recipient)})`;
  const advanced = `world.tick>${before.tick} && world.progress.command_counts['${id}']>${before.progress.command_counts[id] ?? 0}`;
  const menu = `document.querySelector('[data-testid="${control}"]')`;
  let choose = true;
  if (cmd.item_id) {
    await clickControl(`scene-character-${recipient ?? actor}`);
    const result = await waitUI(`(${queued}) || (${advanced}) ? 'used' :
      ${menu} && document.querySelectorAll('[data-testid="story-card"] [data-testid^="command-"]').length>1 && 'choose'`,
      `${id}: ${cmd.item_id} neither used nor offered a choice`);
    choose = result === 'choose';
  } else if (station) {
    const fixture = `scene-fixture-${station}`;
    // The ink camera follows the last customer to the writing desks. Return
    // focus to the maker, then approach the sign or workbench if necessary.
    if (!await visible(fixture) && await visible('scene-joystick')) {
      await press('scene-actions', reach);
      await closeStory();
      if (!await visible(fixture)) await walkNear(actor, before.items[station].position.x);
    }
    await press(fixture, reach);
  } else if (id === 'erase-board-piece') {
    await press(`scene-board-body-${recipient}`, reach);
  } else if (!recipient || recipient === actor) {
    await press('scene-actions', reach);
  }
  else {
    if (targetSelector) await press(targetSelector, reach);
    await clickCharacter(actor, recipient);
  }
  if (choose) {
    await waitUI(`!!${menu}`, `${id}: missing option for ${recipient ?? station ?? actor}`);
    await press(control, reach);
  }
  await waitUI(auto ? advanced : queued, `${id}: command did not ${auto ? 'advance' : 'queue'}`);
  const [selected, addressed] = await evaluate('(()=>{const d=window.__itSceneDebug();return [d.actorId,d.targetId]})()');
  assert.equal(selected, actor);
  if (recipient) assert.equal(addressed, recipient);
  if (!keepStory) await closeStory();
}
async function closeNotebook() {
  if (await evaluate(`!!document.querySelector('[data-testid="experiment-menu-close"]')?.getClientRects().length`)) {
    await call('click', { selector: '[data-testid="experiment-menu-close"]' });
  }
  // MUI keeps the backdrop mounted during the exit transition. Wait for its
  // removal before real pointer actions or compositor evidence, never force it.
  await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(!document.querySelector('[data-testid="experiment-menu"]')){clearInterval(timer);resolve(true)}else if(++n>100){clearInterval(timer);reject(new Error('Experiment notebook did not close'))}},50)})`);
}
async function clickMode(mode) {
  await closeNotebook();
  await call('click', { selector: '[data-testid="experiment-menu-open"]' });
  await call('click', { selector: `[data-testid="experiment-menu"] [data-testid="mode-${mode}"]` });
  // Selecting the current mode must close the notebook as well.
  await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(!document.querySelector('[data-testid="experiment-menu"]')){clearInterval(timer);resolve(true)}else if(++n>100){clearInterval(timer);reject(new Error('Mode selection left experiment notebook open'))}},50)})`);
}
async function waitPosition(character, x, y, pointerTolerance = .01) {
  // Pointer coordinates are rasterized by Chromium and walkTo stops below one
  // world unit. Button steps and connector endpoints still require exact x/y.
  assert.ok(pointerTolerance > 0 && pointerTolerance <= 1);
  await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{const p=window.__INTENTION_TEST__.state().characters[${JSON.stringify(character)}].position;if(Math.abs(p.x-${x})<${pointerTolerance}&&Math.abs(p.y-${y})<.01){clearInterval(timer);resolve(true)}else if(++n>240){clearInterval(timer);reject(new Error('Expected actual position ${character} ${x},${y}; got '+JSON.stringify(p)))}},50)})`);
}
async function clickWorldX(x, fractionY) {
  const position = await evaluate(`(()=>{const r=document.querySelector('[data-testid="scene-viewport"]').getBoundingClientRect(),d=window.__itSceneDebug();return{x:${x}*d.scale+d.cameraX,y:r.height*${fractionY}}})()`);
  await call('click', { selector: '[data-testid="scene-viewport"]', position });
}
async function advance(count, sampleMotion) {
  const events = [];
  let before = await call('snapshot');
  for (let i = 0; i < count && before.progress.status !== 'Won'; i++) {
    if (sampleMotion) await Promise.all([sampleMotion(), clickControl('step-tick')]);
    else await clickControl('step-tick');
    await evaluate(`new Promise((resolve,reject)=>{const start=performance.now();const poll=()=>{if(window.__INTENTION_TEST__.state().tick>${before.tick})resolve(true);else if(performance.now()-start>5000)reject(new Error('Step button did not advance'));else requestAnimationFrame(poll)};poll()})`);
    const after = await call('snapshot');
    events.push(...after.event_log.slice(before.event_log.length));
    before = after;
  }
  return events;
}
async function waitFinalPosture(character, posture) {
  await evaluate(`new Promise((resolve,reject)=>{const started=performance.now();const poll=()=>{const actor=document.querySelector(${JSON.stringify(`[data-testid="scene-character-${character}"]`)});if(window.__INTENTION_TEST__.state().character_postures[${JSON.stringify(character)}]===${JSON.stringify(posture)}&&actor?.dataset.posture===${JSON.stringify(posture)}&&actor.dataset.motionClip==='idle')resolve(true);else if(performance.now()-started>3000)reject(new Error('Actual ${character} ${posture} transition did not finish'));else requestAnimationFrame(poll)};poll()})`);
}
// Bounds are the union of articulated image parts, never the padded rig canvas.
async function rigEvidence(character) {
  const result = await evaluate(`(async()=>{const actor=document.querySelector('[data-testid="scene-character-${character}"]'),rig=document.querySelector('[data-testid="scene-character-rig-${character}"]');if(!rig)throw new Error('Missing articulated rig ${character}');const imgs=[...rig.querySelectorAll('[data-rig-part]')];await Promise.all(imgs.map(img=>img.decode()));const boxes=imgs.map(img=>img.getBoundingClientRect()),a=actor.getBoundingClientRect(),stage=document.querySelector('[data-testid="scene-viewport"]').getBoundingClientRect();return{pose:actor.dataset.motionClip==='walk'?'walking':actor.dataset.posture,outfit:rig.dataset.outfit,head:rig.dataset.head,headSrc:rig.querySelector('[data-rig-part="head"]').currentSrc,torsoSrc:rig.querySelector('[data-rig-part="torso"]').currentSrc,parts:imgs.map(img=>({part:img.dataset.rigPart,width:img.naturalWidth,height:img.naturalHeight,complete:img.complete})),bounds:{left:Math.min(...boxes.map(r=>r.left)),right:Math.max(...boxes.map(r=>r.right)),top:Math.min(...boxes.map(r=>r.top)),bottom:Math.max(...boxes.map(r=>r.bottom))},actor:a.toJSON(),stage:stage.toJSON(),ground:window.__itSceneDebug().ground}})()`);
  assert.equal(result.parts.length, rigPartCount, `${character}: complete rig including both shoes`);
  assert.ok(result.parts.every(part => part.complete && part.width > 0 && part.height > 0), `${character}: every rig image decoded`);
  assert.ok(result.bounds.bottom - result.bounds.top > result.actor.height * .45, `${character}: real human body height`);
  assert.ok(Math.abs(result.actor.bottom - result.stage.top - result.ground) < 1, `${character}: outer actor feet on authored floor`);
  return result;
}
// Sample the real compositor-facing joints, not merely the semantic clip label.
// One short sampler is shared by the existing human, animal and connector journey.
async function motionEvidence(character, clip, { travel = false, facing } = {}) {
  const samples = await evaluate(`(async()=>{
    const selector=${JSON.stringify(`[data-testid="scene-character-${character}"]`)};
    const started=performance.now();
    while(document.querySelector(selector)?.dataset.motionClip!==${JSON.stringify(clip)}||(${JSON.stringify(facing ?? null)}!==null&&document.querySelector(selector)?.dataset.facing!==${JSON.stringify(facing ?? null)})) {
      if(performance.now()-started>2000)throw new Error('Expected actual ${character} ${clip} animation');
      await new Promise(requestAnimationFrame);
    }
    const samples=[];
    for(let frame=0;frame<3;frame++) {
      if(frame)await new Promise(resolve=>setTimeout(()=>requestAnimationFrame(resolve),80));
      const actor=document.querySelector(selector),stage=document.querySelector('[data-testid="scene-viewport"]'),r=actor.getBoundingClientRect(),s=stage.getBoundingClientRect(),d=window.__itSceneDebug();
      const head=actor.querySelector('[data-rig-part="head"]');
      samples.push({at:performance.now(),clip:actor.dataset.motionClip,sequence:actor.dataset.motionSequence,facing:actor.dataset.facing,progress:Number(actor.dataset.motionProgress),selectedActorId:d.actorId,worldPosition:{...window.__INTENTION_TEST__.state().characters[${JSON.stringify(character)}].position},
        position:{x:(r.left+r.width/2-s.left-d.cameraX)/d.scale,y:(r.bottom-s.top-d.ground)/d.scale},
        joints:[...actor.querySelectorAll('[data-rig-joint]')].map(joint=>({name:joint.dataset.rigJoint,transform:getComputedStyle(joint).transform,left:getComputedStyle(joint).left,top:getComputedStyle(joint).top})),
        animal:[...actor.querySelectorAll('[data-animal-motion]')].map(part=>({transform:getComputedStyle(part).transform,images:[...part.querySelectorAll('img')].map(img=>({src:img.currentSrc,opacity:getComputedStyle(img).opacity}))})),
        head:head?{src:head.currentSrc,width:head.clientWidth,height:head.clientHeight}:null});
    }
    return samples;
  })()`);
  (report.animation ??= []).push({ character, clip, samples });
  const active = samples.filter(sample => sample.clip === clip);
  assert.ok(active.length >= 2, `${character}: ${clip} remains active across sampled frames`);
  const signatures = active.map(sample => JSON.stringify(sample.joints.length ? sample.joints : sample.animal));
  assert.ok(new Set(signatures).size > 1, `${character}: ${clip} changes real joint or animal transforms over time`);
  if (travel) assert.ok(active.some(sample => Math.hypot(sample.position.x - active[0].position.x, sample.position.y - active[0].position.y) > 1), `${character}: ${clip} changes actual projected body position`);
  return samples;
}
try {
  // A local rerun may reuse the previous short-landscape viewport. Establish
  // the desktop starting fixture before navigating via actual menu controls.
  await call('set_viewport', { width: 1440, height: 900 });
  // Establish the user's saved UI-language preference before entering a level.
  // No running-world refresh or state injection is used during the journey.
  await evaluate(`localStorage.setItem('it-language', ${JSON.stringify(language)})`);
  await call('open_main_menu');
  await waitReady();
  const controls = { call, evaluate, waitScene, autoStep, playCommand, switchActor, closeStory, advance, shot, settle, language };
  if (guildOnly) report.guildLamp = await guildBrowser(controls);
  if (inkOnly) report.inkRefills = await inkBrowser(controls);
  if (courtOnly) report.courtRecess = await courtBrowser({ ...controls, controlPartner, story: await levelStory('face-saving') });
  if (campOnly) {
    const clicks = [], views = [], motion = [], cn = language === 'zh-CN';
    report.campChoice = { clicks, views, motion, bundle: await evaluate(`new URL(document.querySelector('script[type="module"]').src).pathname`) };
    const click = testId => call('click', { selector: `[data-testid="${testId}"]` });
    const reachable = async testId => {
      // Actor/target selection refreshes the real command list asynchronously.
      await evaluate(`new Promise((resolve,reject)=>{const start=performance.now();function poll(){if(document.querySelector('[data-testid="${testId}"]'))resolve(true);else if(performance.now()-start>5000)reject(new Error('Missing visible ${testId}'));else requestAnimationFrame(poll)}poll()})`);
      const target = await evaluate(`(()=>{const el=document.querySelector('[data-testid="${testId}"]');el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();
        return {id:el.dataset.testid,width:innerWidth,rect:r.toJSON(),hit:!el.disabled&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}})()`);
      assert.ok(target.hit, `${testId}: real, enabled, unobscured pointer target`);
      if (target.width === 390) assert.ok(target.rect.width >= 44 && target.rect.height >= 44 && target.rect.left >= -1 && target.rect.right <= 391);
      clicks.push(target);
    };
    await click('level-card-chen-sheng-uprising'); await waitScene();
    await autoStep(false);
    // Capture the actual rendered movement at its source, including a terminal
    // step where the outcome dialog can mount before a remote screenshot arrives.
    await evaluate(`(()=>{window.campMotion={};const sample=()=>{for(const id of ['soldier-1','soldier-2','soldier-3']){
      const actor=document.querySelector('[data-testid="scene-character-'+id+'"]'),clip=actor.dataset.motionClip;
      if(!['hand-to-heart','camp-decline'].includes(clip))continue;
      const key=id+':'+clip,frames=window.campMotion[key]??=[];if(frames.length>=24)continue;
      const arm=actor.querySelector('[data-rig-joint="left-arm-lower"]').style.transform,r=actor.getBoundingClientRect();
      if(!frames.some(f=>f.arm===arm))frames.push({arm,head:actor.querySelector('[data-rig-joint="head"]').style.transform,
        floor:document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top,feet:r.bottom,inView:r.left<innerWidth&&r.right>0});
      }if(!window.campMotionDone)requestAnimationFrame(sample)};requestAnimationFrame(sample)})()`);
    const journey = await campChoiceRoute({
      snapshot: () => call('snapshot'),
      step: async () => { await reachable('step-tick'); await advance(1); },
      execute: async (command, actor, target) => {
        const narrow = await evaluate('innerWidth===390');
        if (narrow) assert.equal(target, 'soldier-1');
        await playCommand(command, { actor, target, reach:reachable, actorSelector:narrow ? `camp-speaker-${actor}` : undefined });
        clicks.at(-1).actor = actor; clicks.at(-1).target = target;
      },
      record: async (stage, world) => {
        await settle(stage);
        const terminal = stage === 'changed-choice';
        const view = await evaluate(`(()=>{const root=document.querySelector('[data-testid="${terminal ? 'camp-outcome' : 'camp-roll'}"]'),bg=document.querySelector('[data-testid="scene-background"]'),floor=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top;
          return {stage:${JSON.stringify(stage)},tick:window.__INTENTION_TEST__.state().tick,width:innerWidth,height:innerHeight,text:root.innerText,receipts:[...root.querySelectorAll('[data-testid="camp-choice-receipt"]')].map(e=>({text:e.innerText,rect:e.getBoundingClientRect().toJSON()})),
            outcome:document.querySelector('[role="dialog"]')?.innerText,overflow:document.documentElement.scrollWidth>innerWidth+1,background:{path:new URL(bg.currentSrc).pathname,width:bg.naturalWidth,height:bg.naturalHeight},floor,
            actors:[...document.querySelectorAll('button[data-testid^="scene-character-"][data-world-x]')].map(e=>({id:e.dataset.testid.slice(16),outfit:e.querySelector('[data-rig]')?.dataset.outfit,feet:e.getBoundingClientRect().bottom,parts:[...e.querySelectorAll('[data-rig-part]')].filter(p=>p.naturalWidth>0&&p.naturalHeight>0).length}))}})()`);
        assert.equal(view.tick, world.tick); assert.equal(view.overflow, false); assert.equal(view.actors.length, 5);
        assert.match(view.background.path, /chen-sheng-uprising\.png$/); assert.ok(view.background.width > 0 && view.background.height > 0);
        for (const actor of view.actors) {
          assert.equal(actor.outfit, campIdentities[actor.id]); assert.match(actor.outfit, /^camp-/);
          assert.equal(actor.parts, rigPartCount); assert.ok(Math.abs(actor.feet-view.floor)<1);
        }
        views.push(view);
        if (!terminal) assert.equal(view.outcome, undefined);
        assert.equal(view.receipts.length, terminal ? 2 : stage === 'opening' ? 0 : 1);
        if (stage !== 'opening') assert.match(view.receipts[0].text, cn ? /戍卒甲自己决定到营门报到/ : /Conscript A chose to report at the gate/i);
        if (stage === 'initial-report') await shot('desktop-initial-report');
        if (stage === 'other-soldier-declines') {
          await shot('desktop-other-soldier');
          await call('set_viewport', { width: 390, height: 844 }); await settle('narrow-camp');
          await walkNear('chen-sheng', 350);
        }
        if (stage === 'compared-not-decided') {
          assert.match(view.text, cn ? /陈胜 · 误期告示/ : /Chen Sheng · The delay notice/i);
          assert.match(view.text, cn ? /吴广 · 另一种出路及其风险/ : /Wu Guang · The uncertain alternative/i);
          await shot('narrow-compared-not-decided');
        }
        if (terminal) {
          assert.equal(await evaluate(`document.querySelector('#level-outcome-title p').textContent`), cn ? '同一个问题，不同的回答' : 'The same question, a different answer');
          assert.match(view.receipts[1].text, cn ? /戍卒甲自己决定拒绝报到/ : /Conscript A chose to decline to report/i);
          for (const r of view.receipts) assert.ok(r.rect.top > 0 && r.rect.bottom <= view.height && r.rect.left >= 0 && r.rect.right <= view.width);
          for (const input of world.characters['soldier-1'].mind_graph.action_episodes.find(e => e.action_schema_id === 'it:concept/rebel').choice_inputs) {
            assert.ok(view.receipts[1].text.includes(cn ? `第 ${input.presented_at} 刻` : `T${input.presented_at}`));
          }
          assert.doesNotMatch(view.outcome, /推翻秦|秦朝覆灭|起义胜利|defeated Qin|overthrew Qin|overthrown Qin/i);
          await shot('narrow-decision-receipts');
          await call('set_viewport', { width: 1440, height: 900 }); await shot('desktop-decision-receipts');
        }
      },
    });
    const samples = await evaluate(`(()=>{window.campMotionDone=true;return window.campMotion})()`);
    for (const d of journey.decisions) {
      const key = `${d.actor}:${d.action.endsWith('/rebel') ? 'camp-decline' : 'hand-to-heart'}`, frames = samples[key];
      assert.ok(frames?.length >= 2 && frames.some(f => f.inView), `${key}: joint moved in the actual viewport`);
      assert.ok(frames.every(f => Math.abs(f.floor-f.feet)<1)); motion.push({ key, frames });
    }
    assert.ok(!Object.keys(samples).some(key => key.startsWith('soldier-3:')));
    Object.assign(report.campChoice, journey);
  }
  if (crowdOnly) {
    const clicks = [], views = [];
    report.crowdMarket = { clicks, views, bundle: await evaluate(`new URL(document.querySelector('script[type="module"]').src).pathname`) };
    const click = testId => call('click', { selector: `[data-testid="${testId}"]` });
    await click('level-card-crowd'); await waitScene();
    await autoStep(false);
    const seller = 'player-capitalist';
    const reach = async testId => {
      const target = await evaluate(`(()=>{const el=document.querySelector('[data-testid="${testId}"]');el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();
        return {testId:el.dataset.testid,viewport:innerWidth,rect:r.toJSON(),enabled:!el.disabled,
          visible:r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1,hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}})()`);
      assert.ok(target.hit && target.enabled && target.visible, `${testId}: enabled, on screen, and unobscured`);
      if (target.viewport === 390) assert.ok(target.rect.width >= 44 && target.rect.height >= 44, `${testId}: 44px touch target`);
      clicks.push(target);
    };
    const scene = async (name, world) => {
      await settle(name);
      const view = await evaluate(`(async()=>{const stage=document.querySelector('[data-testid="scene-viewport"]'),floor=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top;
        const manifest=await fetch('/mods/gpt-image-2-pack/manifest.json').then(r=>r.json()),w=window.__INTENTION_TEST__.state();
        const rooms=[...stage.querySelectorAll('img[data-room-id]')].map(img=>{const id=img.dataset.roomId,r=img.getBoundingClientRect(),key=w.scene.rooms.find(room=>room.id===id).background_key,meta=manifest.backgroundsMetadata[key];return {id,asset:new URL(img.currentSrc).pathname,expected:manifest.backgrounds[key],width:img.naturalWidth,height:img.naturalHeight,paintedFloor:r.top+meta.floorY*r.width/meta.width}});
        const actors=[...stage.querySelectorAll('button[data-testid^="scene-character-"][data-world-x]')].map(el=>{const img=el.querySelector('[data-rig-part="head"]'),rig=el.querySelector('[data-rig]'),r=el.getBoundingClientRect(),parts=[...el.querySelectorAll('[data-rig-part]')];return {id:el.dataset.testid.slice('scene-character-'.length),feet:r.bottom,worldY:Number(el.dataset.worldY),head:img&&new URL(img.currentSrc).pathname,outfit:rig?.dataset.outfit,decodedParts:parts.filter(p=>p.complete&&p.naturalWidth>0&&p.naturalHeight>0).length}});
        return {name:${JSON.stringify(name)},width:innerWidth,height:innerHeight,room:w.character_rooms['player-capitalist'],floor,rooms,actors,overflow:document.documentElement.scrollWidth>innerWidth+1}})()`);
      assert.equal(view.overflow, false); assert.equal(view.actors.length, Object.keys(world.characters).length);
      assert.deepEqual(view.rooms.map(r => r.id).sort(), ['market-street','riverside']);
      assert.equal(new Set(view.rooms.map(r => r.asset)).size, 2);
      for (const room of view.rooms) {
        assert.equal(room.asset, room.expected); assert.ok(room.width > 0 && room.height > 0);
        assert.ok(Math.abs(room.paintedFloor - view.floor) < 1, `${room.id}: painted ground lines up with player feet`);
      }
      for (const actor of view.actors) {
        assert.equal(actor.decodedParts, rigPartCount, `${actor.id}: all paper doll parts decoded`);
        assert.equal(actor.worldY, 300); assert.ok(Math.abs(actor.feet - view.floor) < 1);
      }
      assert.equal(new Set(view.actors.filter(a => a.id !== seller).map(a => `${a.head}:${a.outfit}`)).size, 10);
      views.push(view); return view;
    };
    const ledger = async (name, world, terminal = false) => {
      const selector = terminal ? '[role="dialog"] [data-testid="bakery-book"]' : '[data-testid="bakery-street-note"]';
      const shown = await evaluate(`(async()=>{const el=document.querySelector(${JSON.stringify(selector)}),img=el.querySelector('img');await img.decode();
        const rows=[...el.querySelectorAll('[data-testid="bakery-sale"]')].map(row=>({text:row.innerText,rect:row.getBoundingClientRect().toJSON()}));
        return {name:${JSON.stringify(name)},text:el.innerText,roll:{path:new URL(img.currentSrc).pathname,width:img.naturalWidth,height:img.naturalHeight},rows,width:innerWidth,height:innerHeight}})()`);
      const { product } = world.economy.assets, { costs_incurred: cost } = world.economy.markets.product;
      const income = world.economy.transactions.reduce((sum, row) => sum + row.total_price, 0);
      const cn = language === 'zh-CN';
      assert.ok(shown.text.includes(cn ? `想买 ${product.demand} 人 · 库存 ${product.supply} 个 · 已售 ${world.economy.transactions.length} 个`
        : `Want a roll: ${product.demand} · In stock: ${product.supply} · Sold: ${world.economy.transactions.length}`));
      assert.ok(shown.text.includes(cn ? `收入 ${income} − 支出 ${cost} = 净利 ${income-cost}` : `Sales ¢${income} − costs ¢${cost} = net ¢${income-cost}`));
      assert.ok(shown.roll.width > 0 && shown.roll.height > 0);
      if (terminal) {
        const labels = JSON.parse(await readFile(resolve(`assets/i18n/${cn ? 'zh-cn' : 'en'}.json`), 'utf8'));
        assert.equal(shown.rows.length, 5);
        for (const row of world.economy.transactions) {
          const buyer = labels[world.characters[row.buyer_id].label];
          const receipt = shown.rows.find(r => r.text.includes(buyer));
          assert.ok(receipt?.text.includes(cn ? `第 ${row.tick} 刻` : `T${row.tick}`));
          assert.ok(receipt.text.includes(cn ? '自己决定买 1 个，付了 8 币' : 'chose to buy 1 for ¢8'));
          assert.ok(receipt.rect.left >= 0 && receipt.rect.right <= shown.width && receipt.rect.top >= 0 && receipt.rect.bottom <= shown.height);
        }
      }
      views.push(shown);
    };
    const journey = await crowdRoute({
      snapshot: () => call('snapshot'),
      execute: command => playCommand(command, { actor:seller, reach }),
      step: async () => { await reach('step-tick'); await advance(1); },
      record: async (name, world) => {
        await ledger(name, world, name === 'sold-out');
        if (name === 'opening') assert.equal(await evaluate(`!!document.querySelector('[data-testid="bakery-poster"]')`), false);
        if (name === 'advertised') {
          const poster = await evaluate(`(async()=>{const img=document.querySelector('[data-testid="bakery-poster"]');await img.decode();const r=img.getBoundingClientRect();return {asset:new URL(img.currentSrc).pathname,w:img.naturalWidth,h:img.naturalHeight,rect:r.toJSON(),visible:r.left>=0&&r.right<=innerWidth&&r.top>=60&&r.bottom<=innerHeight}})()`);
          assert.ok(poster.w > 0 && poster.h > 0 && poster.visible); views.push({ name: 'posted-bread', poster });
          await scene(name, world); await shot('desktop-latent-demand');
          await reach('scene-portal-river-crossing'); await click('scene-portal-river-crossing');
          await waitPosition(seller, 828, 300);
          const riverside = await call('snapshot');
          assert.equal(riverside.character_rooms[seller], 'riverside');
          assert.equal(await visible(`scene-fixture-${fixtureFor['build-factory']}`), false);
          assert.equal(await evaluate(`!!document.querySelector('[data-testid="bakery-poster"]')`), false);
          await scene('riverside', riverside); await shot('desktop-riverside');
          await reach('scene-portal-river-crossing'); await click('scene-portal-river-crossing');
          await waitPosition(seller, 772, 300);
          assert.equal((await call('snapshot')).character_rooms[seller], 'market-street');
          await call('set_viewport', { width: 390, height: 844 }); await settle('narrow-market');
          await walkNear(seller, 525);
        }
        if (name === 'batch') { await scene(name, world); await shot('narrow-unsold-batch'); }
        if (name === 'sold-out') {
          await shot('narrow-paid-receipts');
          await call('set_viewport', { width: 1440, height: 900 }); await settle('desktop-paid-receipts');
          await ledger('desktop-sold-out', world, true); await shot('desktop-paid-receipts');
        }
      },
    });
    Object.assign(report.crowdMarket, journey);
  }
  if (waveOnly) {
    const click = testId => call('click', { selector: `[data-testid="${testId}"]` });
    await click('level-card-the-wave'); await waitScene();
    await autoStep(false);
    const commands = [], steps = [], views = [];
    let checkpoint;
    report.waveDismissal = { commands, stepButtonTicks: steps, views };
    const geometry = async world => {
      const geometry = await evaluate(`(()=>{const ground=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect().top;
        return {width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,ground,feet:Object.fromEntries(${JSON.stringify(['tim','student-a','student-b','outsider','teacher-wenger'])}.map(id=>[id,document.querySelector('[data-testid="scene-character-'+id+'"]').getBoundingClientRect().bottom]))}})()`);
      assert.equal(geometry.overflow, false);
      for (const [actor, y] of Object.entries(geometry.feet)) {
        assert.equal(world.characters[actor].position.y, 300);
        assert.ok(Math.abs(geometry.ground - y) < 1, `${actor}: projected feet on the classroom floor`);
      }
      return geometry;
    };
    const journey = await waveDismissalRoute({
      snapshot: () => call('snapshot'),
      step: async () => { await advance(1); steps.push((await call('snapshot')).tick); },
      execute: async (command, actor, target) => {
        await playCommand(command, { actor, target }); commands.push({ command, actor, target });
      },
      record: async (stage, world) => {
        if (stage === 'before-dismissal') { checkpoint = world; return; }
        if (stage === 'dismissed') {
          assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false);
          const remaining = await evaluate(`document.querySelector('[data-testid="wave-observation-remaining"]')?.textContent`);
          assert.match(remaining, /12/);
          views.push({ stage, viewport: 'desktop', remaining, geometry: await geometry(world) });
          await shot('desktop-dismissed');
          // Same paused classroom, no reload: play the quiet observation using
          // the narrow-screen step button and retain the actual actors’ receipts.
          await call('set_viewport', { width: 390, height: 844 }); await settle('narrow-dismissed');
          views.push({ stage, viewport: 'narrow', geometry: await geometry(world) });
          // Observe presentation only. Start before the final real click so the
          // terminal dialog cannot race the short scene animation on a slow host.
          await evaluate(`(()=>{window.waveFrames=[];const start=performance.now();const sample=()=>{
            const frame=Object.fromEntries(['tim','student-b','student-a','teacher-wenger','outsider'].map(id=>{
              const e=document.querySelector('[data-testid="scene-character-'+id+'"]');
              return [id,{clip:e.dataset.motionClip,arm:e.querySelector('[data-rig-joint="left-arm-lower"]')?.style.transform,
                rightArm:e.querySelector('[data-rig-joint="right-arm-lower"]')?.style.transform}]}));
            if(Object.values(frame).some(a=>a.clip==='hand-to-heart')) window.waveFrames.push(frame);
            if(performance.now()-start<10000&&window.waveFrames.length<18)requestAnimationFrame(sample);
          };requestAnimationFrame(sample)})()`);
          return;
        }
        const motion = await evaluate(`new Promise((resolve,reject)=>{const start=performance.now(),poll=()=>{
          if(window.waveFrames.length>=10)resolve(window.waveFrames.slice(0,10));
          else if(performance.now()-start>3000)reject(new Error('No live hand-to-heart motion frames after the actual step'));
          else requestAnimationFrame(poll)};poll()})`);
        for (const member of ['tim','student-b']) {
          const active = motion.map(frame => frame[member]).filter(f => f.clip === 'hand-to-heart');
          assert.ok(new Set(active.map(f => f.arm + f.rightArm)).size > 1, `${member}: the real forearm changes across gesture frames`);
        }
        assert.ok(motion.every(frame => ['student-a','teacher-wenger','outsider'].every(id => frame[id].clip !== 'hand-to-heart')));
        views.push({ stage: 'actual-gesture-motion', viewport: 'narrow', motion });
        for (const viewport of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'narrow', width: 390, height: 844 }]) {
          await call('set_viewport', viewport); await settle(viewport.name);
          const receipts = await evaluate(`(async()=>Promise.all([...document.querySelectorAll('[data-testid^="wave-kept-member-"]')].map(async e=>{
            const rig=e.querySelector('[data-rig="humanoid-v1"][data-pose="hand-to-heart"]');
            const parts=[...(rig?.querySelectorAll('[data-rig-part]')??[])];await Promise.all(parts.map(img=>img.decode()));
            return {actor:e.dataset.testid.slice('wave-kept-member-'.length),text:e.textContent,rect:e.getBoundingClientRect().toJSON(),
              rig:rig?.dataset.rig,pose:rig?.dataset.pose,parts:parts.map(img=>({name:img.dataset.rigPart,width:img.naturalWidth,height:img.naturalHeight}))};
          })))()`);
          assert.deepEqual(receipts.map(r => r.actor).sort(), ['student-b', 'tim']);
          for (const receipt of receipts) {
            const name = receipt.actor === 'tim' ? (language === 'en' ? 'Tim' : '蒂姆') : (language === 'en' ? 'Student B' : '学生B');
            assert.ok(receipt.text.includes(name), `Visible gesture receipt for ${name}`);
            const tick = world.characters[receipt.actor].mind_graph.action_episodes.find(e => e.physical_outcome?.type === 'KeptGroupGesture').executed_at;
            assert.ok(receipt.text.includes(String(tick)));
            assert.equal(receipt.rig, 'humanoid-v1'); assert.equal(receipt.pose, 'hand-to-heart');
            assert.equal(receipt.parts.length, rigPartCount); assert.ok(receipt.parts.every(p => p.width > 0 && p.height > 0));
            assert.ok(receipt.rect.width > 0 && receipt.rect.left >= 0 && receipt.rect.right <= viewport.width && receipt.rect.bottom <= viewport.height);
          }
          views.push({ stage, viewport: viewport.name, receipts, geometry: await geometry(world) });
          await shot(`${viewport.name}-gesture-receipts`);
        }
      },
    });
    Object.assign(report.waveDismissal, journey);
    // The same untouched checkpoint, taken through the real browser journey.
    // The long branch uses public Rust player commands, keeping the terminal
    // page intact until its final tick can be played at the narrow viewport.
    await call('open_main_menu'); await click('level-card-the-wave'); await waitScene();
    const core = (name, args) => call(name, args, process.env.MCP_URL ?? 'http://127.0.0.1:9222/mcp');
    const savedBranch = process.env.WAVE_BRANCH_SAVE ? JSON.parse(await readFile(process.env.WAVE_BRANCH_SAVE, 'utf8')) : undefined;
    const observationEnd = await waveObservationEndRoute({ checkpoint, call: core, savedBranch,
      beforeLast: async world => {
        // Synchronize the open, paused player view to the real core's T+11.
        await call('set_paused', { paused: true });
        assert.equal(await evaluate(`window.__INTENTION_TEST__.state().tick`), world.tick);
        assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false);
        assert.match(await evaluate(`document.querySelector('[data-testid="wave-observation-remaining"]')?.textContent`), /\b1\b/);
      },
      lastStep: () => advance(1),
    });
    const ended = await evaluate(`(()=>{const d=document.querySelector('[role="dialog"]'),icon=d.querySelector('#level-outcome-title svg');return {text:d.innerText,heading:d.querySelector('#level-outcome-title').innerText,
      iconColor:getComputedStyle(icon).color,iconPath:icon.querySelector('path').getAttribute('d'),receipts:[...d.querySelectorAll('[data-testid^="wave-kept-member-"]')].map(e=>({actor:e.dataset.testid.slice('wave-kept-member-'.length),text:e.innerText})),
      overflow:document.documentElement.scrollWidth>innerWidth+1}})()`);
    assert.equal(ended.iconColor, 'rgb(84, 112, 125)'); assert.match(ended.iconPath, /^M12 6c3.79/); // rendered blue-grey eye, not the red error icon
    assert.equal(ended.overflow, false);
    assert.match(ended.text, language === 'en' ? /Observation (complete|ended)/i : /观察结束/);
    assert.doesNotMatch(ended.text, /失败|下次.*避[免开]|avoid.*next time|failure condition/i);
    assert.doesNotMatch(ended.text, /挑战失败|challenge failed|level lost/i);
    assert.match(ended.heading, language === 'en' ? /Observation (complete|ended)/i : /观察结束/);
    assert.deepEqual(ended.receipts.map(r => r.actor), ['student-b']);
    assert.ok(ended.receipts[0].text.includes(String(observationEnd.gestures[0].episode.executed_at)));
    await shot('narrow-observation-ended');
    Object.assign(report.waveDismissal, { observationEnd: { ...observationEnd, visible: ended } });
  }
  if (illusionOnly) {
    report.illusionAwakening = [];
    for (const viewport of [{ name: 'desktop', width: 1440, height: 900, language: 'en' }, { name: 'narrow', width: 390, height: 844, language: 'zh-CN' }]) {
      await call('set_viewport', viewport);
      await evaluate(`localStorage.setItem('it-language', ${JSON.stringify(viewport.language)});localStorage.removeItem('it-paper-doll-outfits')`);
      await call('open_main_menu');
      await call('click', { selector: '[data-testid="level-card-illusion-trap"]' });
      await waitScene(); await clickMode('observe');
      assert.equal(await evaluate(`window.__itSceneDebug().actorId`), 'illusionist');
      assert.equal(await evaluate(`window.__itSceneDebug().targetId`), 'trapped-person');
      await autoStep(true);
      let commandClicks = 0, stepClicks = 0;
      const journey = await illusionAwakeningRoute({
        snapshot: () => call('snapshot'), step: async () => { stepClicks++; await advance(1); },
        execute: async (commandId, actor, target) => {
          commandClicks++;
          if (actor === 'trapped-person') {
            await switchActor(actor, 'scene-illusion-control');
            const before = await call('snapshot');
            await clickControl('scene-illusion-alarm');
            await waitUI(`world.tick>${before.tick}`, 'Alarm did not advance');
          } else await playCommand(commandId, { actor, target, auto:true });
        },
        record: async stage => {
          await settle(stage.label);
          stage.visible = await evaluate(`(()=>{const image=document.querySelector('[data-testid="scene-background"]');return {scene:window.__itSceneDebug(),background:{src:image.currentSrc,width:image.naturalWidth,height:image.naturalHeight},room:document.querySelector('[data-testid="scene-room-title"]')?.textContent,tutorial:document.querySelector('[data-testid="tutorial-guide"]')?.textContent,alarm:!!document.querySelector('[data-testid="scene-illusion-alarm"]'),overflow:document.documentElement.scrollWidth>innerWidth+1}})()`);
          assert.ok(stage.visible.background.width > 0 && stage.visible.background.height > 0);
          assert.equal(stage.visible.overflow, false);
          if (stage.label === 'stays-in-illusion' && viewport.name === 'desktop') await shot('desktop-stays-in-illusion');
          if (stage.label === 'awakens') { assert.ok(stage.visible.alarm); if (viewport.name === 'narrow') await shot('narrow-awake-before-observation'); }
          if (stage.label === 'danger-observed' && viewport.name === 'desktop') await shot('desktop-real-danger-result');
        },
      });
      assert.notEqual(journey.stages[0].visible.background.src, journey.stages.at(-1).visible.background.src);
      const visibleOutcome = await evaluate(`document.querySelector('[role="dialog"]')?.textContent`);
      assert.ok(visibleOutcome);
      report.illusionAwakening.push({ viewport, commandClicks, stepClicks, ...journey, visibleOutcome });
    }
  }
  if (triggerOnly) {
    report.triggerDuel = [];
    const backgroundEvidence = async lower => {
      const evidence = await evaluate(`(()=>{const img=document.querySelector('[data-testid="scene-background"]'),ground=document.querySelector('[data-testid="scene-ground"]').getBoundingClientRect(),actor=document.querySelector('[data-testid="scene-character-'+window.__itSceneDebug().viewActorId+'"]');return{src:img?.currentSrc,width:img?.naturalWidth,height:img?.naturalHeight,rect:img?.getBoundingClientRect().toJSON(),ground:ground.top,actorBottom:actor?.getBoundingClientRect().bottom,label:document.querySelector('[data-testid="scene-room-title"]')?.textContent}})()`);
      assert.equal(evidence.width, 1536); assert.equal(evidence.height, 1024);
      assert.ok(evidence.src.includes(lower ? '/narrative-game.webp' : '/trigger-addiction.png'));
      evidence.authoredFloorY = lower ? 785 : 753;
      evidence.projectedFloor = evidence.rect.top + evidence.authoredFloorY * evidence.rect.height / evidence.height;
      assert.ok(Math.abs(evidence.projectedFloor - evidence.ground) < 1, 'Decoded authored image floor aligns with scene ground');
      assert.ok(Math.abs(evidence.actorBottom - evidence.ground) < 1, 'Actual selected actor feet align with room floor');
      return evidence;
    };
    for (const viewport of [{ name: 'desktop', width: 1440, height: 900, language: 'en' }, { name: 'narrow', width: 390, height: 844, language: 'zh-CN' }]) {
      await call('set_viewport', viewport);
      await evaluate(`localStorage.removeItem('it-paper-doll-outfits')`);
      await evaluate(`localStorage.setItem('it-language', ${JSON.stringify(viewport.language)})`);
      await call('open_main_menu');
      await call('click', { selector: '[data-testid="level-card-trigger-addiction"]' });
      await waitScene(); await clickMode('observe');
      assert.equal(await evaluate(`window.__itSceneDebug().actorId`), 'player-agent');
      await autoStep(true);
      let commandClicks = 0, stepClicks = 0;
      const journey = await triggerDuelRoute({
        snapshot: () => call('snapshot'),
        step: async () => { stepClicks++; await advance(1); },
        execute: async commandId => {
          commandClicks++;
          await playCommand(commandId, { actor:'player-agent', target:'enemy-target', auto:true });
        },
        record: async stage => {
          await settle(stage.label);
          stage.visibleFeedback = await visibleFeedback();
          stage.background = await backgroundEvidence(false);
          stage.board = await evaluate(`(()=>{const marker=document.querySelector('[data-testid="scene-board-body-enemy-target"]'),rig=marker?.querySelector('[data-testid="scene-character-rig-board-body-enemy-target"]');return{phase:marker?.dataset.phase,label:marker?.getAttribute('aria-label'),rect:marker?.getBoundingClientRect().toJSON(),parts:[...(rig?.querySelectorAll('[data-rig-part]')??[])].map(i=>({part:i.dataset.rigPart,width:i.naturalWidth,height:i.naturalHeight})),playerVisible:!!document.querySelector('[data-testid="scene-character-player-agent"]')?.getClientRects().length}})()`);
          assert.equal(stage.board.phase, stage.label === 'piece-erased' ? 'removed' : stage.label === 'enters-story' ? 'absent' : 'awake');
          assert.equal(await evaluate(`document.querySelector('[data-testid="scene-board-body-enemy-target"]').matches('button:enabled')`), stage.label === 'enters-story');
          assert.ok(stage.board.playerVisible);
          if (stage.label === 'enters-story') {
            assert.equal(await evaluate(`document.querySelector('[data-testid="tutorial-spotlight"]')?.dataset.target`), 'scene-board-body-enemy-target');
            stage.identities = await evaluate(`['player-agent','board-body-enemy-target'].map(id=>{const rig=document.querySelector('[data-testid="scene-character-rig-'+id+'"]');return{id,head:rig.dataset.head,outfit:rig.dataset.outfit,headSrc:rig.querySelector('[data-rig-part="head"]').currentSrc,torsoSrc:rig.querySelector('[data-rig-part="torso"]').currentSrc}})`);
            assert.deepEqual(stage.identities.map(({head,outfit})=>({head,outfit})), [{head:'student-girl',outfit:'student'},{head:'teacher',outfit:'teal'}]);
            assert.notEqual(stage.identities[0].headSrc, stage.identities[1].headSrc);
            assert.notEqual(stage.identities[0].torsoSrc, stage.identities[1].torsoSrc);
            stage.baseTutorial = await evaluate(`document.querySelector('[data-testid="tutorial-guide"]').textContent`);
            assert.equal(stage.board.parts.length, rigPartCount, 'Departed guard leaves complete authored paper-doll body');
            assert.ok(stage.board.parts.every(part => part.width > 0 && part.height > 0));
            if (viewport.name === 'desktop') await shot('desktop-base-absent-guard');
            await call('click', { selector: '[data-testid="scene-board-view"]' });
            await settle('guard-lower-story');
            stage.lowerBackground = await backgroundEvidence(true);
            assert.notEqual(stage.lowerBackground.src, stage.background.src);
            stage.lowerView = await evaluate(`({actor:window.__itSceneDebug().actorId,target:window.__itSceneDebug().targetId,viewActor:window.__itSceneDebug().viewActorId,boardView:window.__itSceneDebug().boardView,guardVisible:!!document.querySelector('[data-testid="scene-character-enemy-target"]')?.getClientRects().length,playerVisible:!!document.querySelector('[data-testid="scene-character-player-agent"]')?.getClientRects().length,controls:['scene-move-left','scene-posture','scene-wardrobe'].filter(id=>document.querySelector('[data-testid="'+id+'"]')),tutorial:document.querySelector('[data-testid="tutorial-guide"]').textContent})`);
            assert.equal(stage.lowerView.actor, 'player-agent'); assert.equal(stage.lowerView.target, 'enemy-target');
            assert.equal(stage.lowerView.viewActor, 'enemy-target'); assert.equal(stage.lowerView.boardView, 'lower');
            assert.ok(stage.lowerView.guardVisible); assert.deepEqual(stage.lowerView.controls, []);
            assert.equal(stage.lowerView.tutorial, stage.baseTutorial, 'Pure camera observation must not regress tutorial');
            if (viewport.name === 'narrow') await shot('narrow-guard-lower-story');
            await call('click', { selector: '[data-testid="scene-board-view"]' });
            assert.equal(await evaluate(`window.__itSceneDebug().actorId`), 'player-agent');
            assert.equal(await evaluate(`window.__itSceneDebug().targetId`), 'enemy-target');
            assert.equal(await evaluate(`window.__itSceneDebug().boardView`), 'base');
          }
          if (stage.label === 'piece-erased') {
            assert.equal(stage.board.parts.length, 0, 'Erased board keeps marker but no body rig');
            if (viewport.name === 'desktop') await shot('desktop-board-erased-result');
          }
        },
      });
      const visibleOutcome = await evaluate(`document.querySelector('[role="dialog"]')?.textContent`);
      assert.ok(visibleOutcome);
      assert.match(visibleOutcome, /1\.00\s*→\s*0\.00/);
      assert.match(visibleOutcome, viewport.language === 'en' ? /base piece was removed/ : /基底棋身已消除/);
      report.triggerDuel.push({ viewport, commandClicks, stepClicks, ...journey, visibleOutcome });
    }
  }
  if (teenOnly) {
    report.teenReality = [];
    for (const viewport of [{ name: 'desktop', width: 1440, height: 900, language: 'en' }, { name: 'narrow', width: 390, height: 844, language: 'zh-CN' }]) {
      await call('set_viewport', viewport);
      await evaluate(`localStorage.setItem('it-language', ${JSON.stringify(viewport.language)})`);
      await call('open_main_menu');
      await call('click', { selector: '[data-testid="level-card-internet-addict"]' });
      await waitScene(); await clickMode('observe');
      const friendRig = await rigEvidence('real-friend');
      assert.ok(friendRig.headSrc.includes('student-girl'), 'Real friend uses formal identity head, not a placeholder');
      await switchActor('addict-teen');
      await selectActor('addict-teen');
      await openActorGraph();
      await settle('teen-virtual-graph');
      const virtualMarkers = await evaluate(`[...document.querySelectorAll('.graph-node')].filter(n=>n.querySelector('circle[stroke-dasharray="3 2"]')).map(n=>({label:n.getAttribute('aria-label'),stroke:n.querySelector('circle[stroke-dasharray="3 2"]').getAttribute('stroke'),fills:[...n.querySelectorAll('circle')].map(c=>getComputedStyle(c).fill)}))`);
      assert.equal(virtualMarkers.length, 4, 'Four authored virtual nodes have actual graph markers');
      const graphLabels = await evaluate(`[...document.querySelectorAll('.graph-node')].map(n=>({label:n.getAttribute('aria-label'),rect:n.getBoundingClientRect().toJSON()}))`);
      assert.ok(graphLabels.some(n => /Real-World Learning|现实学习/.test(n.label)), 'Reality and virtual nodes share the rendered graph');
      if (viewport.name === 'narrow') await shot('narrow-virtual-green-markers');
      await closeActorGraph();
      await switchActor('real-friend');
      await autoStep(true);
      const story = await levelStory('internet-addict');
      let commandClicks = 0, stepClicks = 0;
      const journey = await teenRealityRoute({
        snapshot: () => call('snapshot'),
        step: async () => { stepClicks++; await advance(1); },
        execute: async commandId => {
          commandClicks++;
          await playCommand(commandId, { actor:'real-friend', target:'addict-teen', auto:true, keepStory:true });
        },
        record: async stage => {
          if (stage.label === 'baseline-game' || stage.label === 'first-real-study') await motionEvidence('addict-teen', stage.label === 'baseline-game' ? 'game' : 'read');
          stage.visibleFeedback = await visibleFeedback();
          if (stage.status === 'InProgress') assert.equal(stage.visibleFeedback, story.nodes[story.commands['game-invitation'].reply].line[viewport.language]);
          else assert.match(stage.visibleFeedback, viewport.language === 'en' ? /game invitation/i : /游戏邀请/);
          await closeStory();
          if (viewport.name === 'desktop' && ['baseline-game', 'repeat-real-study-2'].includes(stage.label)) await shot(`desktop-${stage.label}`);
        },
      });
      const bodyReceipts = await evaluate(`[...document.querySelectorAll('[data-testid="outcome-body-receipt"]')].map(e=>e.textContent)`);
      assert.equal(bodyReceipts.length, 1);
      assert.match(bodyReceipts[0], viewport.language === 'en' ? /game invitation.*Real-World Learning/i : /游戏邀请.*学习/);
      report.teenReality.push({ viewport, friendRig, virtualMarkers, graphLabels, commandClicks, stepClicks, ...journey, bodyReceipts });
    }
  }
  if (billiOnly) {
    report.billiChoices = [];
    const trainer = 'trainer', cat = 'cat-billi';
    const selectCat = async () => {
      await switchActor(trainer);
      await clickCharacter(trainer, cat);
      assert.equal(await evaluate(`window.__itSceneDebug().targetId`), cat);
      await closeStory();
    };
    const pairSupply = async route => {
      const world = await call('snapshot');
      const supply = route === 'food' ? 'feed' : 'offer-catnip';
      const cmd = world.command_defs.find(c => c.command_id === supply);
      await equip(world, trainer, cmd.item_id);
    };
    const clickBilliButton = async testid => {
      const before = (await call('snapshot')).tick;
      await call('click', { selector: `[data-testid="${testid}"]` });
      await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{const w=window.__INTENTION_TEST__.state();if(w.tick>${before}&&(w.progress.status!=='InProgress'||!document.querySelector('[data-testid="billi-observe"]')?.disabled)){clearInterval(timer);resolve(true)}else if(++n>300){clearInterval(timer);reject(new Error('Visible Billi observation did not finish'))}},20)})`);
    };
    for (const viewport of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'narrow', width: 390, height: 844 }].filter(viewport => !process.argv.includes('--narrow-only') || viewport.name === 'narrow')) {
      await call('set_viewport', viewport);
      const journeyLanguage = viewport.name === 'desktop' ? 'en' : 'zh-CN';
      await evaluate(`localStorage.setItem('it-language', ${JSON.stringify(journeyLanguage)})`);
      await call('open_main_menu');
      await evaluate(`(()=>{const NativeAudio=window.Audio;window.__billiMedia=[];window.Audio=function(...args){const audio=new NativeAudio(...args);for(const type of ['playing','error'])audio.addEventListener(type,()=>window.__billiMedia.push({type,src:audio.currentSrc,readyState:audio.readyState,muted:audio.muted,error:audio.error?.message??null}));return audio};window.Audio.prototype=NativeAudio.prototype})()`);
      await call('click', { selector: '[data-testid="level-card-smart-cat"]' });
      await waitScene(); await clickMode('observe');
      let toolbarGeometry;
      if (viewport.name === 'narrow') {
        const toolbar = async () => {
          const geometry = await evaluate(`(()=>{const top=id=>document.querySelector('[data-testid="'+id+'"]').getBoundingClientRect().top;
            return {viewport:innerWidth,groundTop:top('scene-ground'),dockTop:Math.min(top('game-dock'),top('scene-actions')),
              buttons:[...document.querySelectorAll('[data-testid="scene-selected-info"] button')].filter(b=>b.getClientRects().length)
                .map(b=>({testid:b.dataset.testid,rect:b.getBoundingClientRect().toJSON()}))}})()`);
          assert.ok(geometry.buttons.length > 0);
          for (const { testid, rect:r } of geometry.buttons) {
            assert.ok(r.width >= 44 && r.height >= 44, `${testid}: 44px touch target`);
            assert.ok(r.left >= 0 && r.right <= geometry.viewport, `${testid}: toolbar stays on screen`);
            assert.ok(r.top >= geometry.groundTop && r.bottom <= geometry.dockTop, `${testid}: toolbar stays between ground and controls`);
          }
          return geometry;
        };
        await switchActor(cat);
        await settle('billi-narrow-selected-cat');
        toolbarGeometry = await toolbar();
        await shot('billi-narrow-selected-cat');
        await switchActor(trainer);
        await selectActor(trainer);
        await settle('billi-narrow-selected-trainer');
        toolbarGeometry.trainer = await toolbar();
        assert.ok(await evaluate(`!!document.querySelector('[data-testid="actor-panel"] [data-testid="scene-wardrobe"]')`));
        await actorPanel(false);
      }
      await selectCat();
      await autoStep(true);
      const started = Date.now();
      let directCommandClicks = 0, demonstrationClicks = 0, observationClicks = 0;
      const journey = await billiChoiceRoute({
        snapshot: () => call('snapshot'),
        execute: async commandId => {
          directCommandClicks++;
          await playCommand(commandId, { actor:trainer, target:cat, auto:true });
        },
        observe: async () => {
          observationClicks++; await clickBilliButton('billi-observe');
        },
        demonstrate: async ({ pairing, route }) => {
          if (pairing) await pairSupply(route);
          demonstrationClicks++; await clickBilliButton('billi-demonstrate');
        },
        record: async stage => {
          stage.visibleFeedback = await visibleFeedback();
          if ((viewport.name === 'narrow' && stage.label === 'food-autonomous') || (viewport.name === 'desktop' && stage.label === 'catnip-autonomous')) await shot(`billi-${viewport.name}-${stage.label}`);
        },
      });
      const bodyReceipts = await evaluate(`[...document.querySelectorAll('[data-testid="outcome-body-receipt"]')].map(e=>e.textContent)`);
      assert.equal(bodyReceipts.length, 1, 'Victory visibly explains the final real need-directed choice');
      const finalChoice = journey.stages.at(-1).episodes.filter(e => e.autonomous && e.action === 'it:concept/press-catnip-button').at(-1).need_choice;
      assert.ok(bodyReceipts[0].includes(finalChoice.need.value.toFixed(2)) && bodyReceipts[0].includes(finalChoice.alternative.value.toFixed(2)), 'Final receipt displays the actual competing need values');
      const media = await evaluate(`window.__billiMedia`);
      assert.ok(!media.some(event => event.type === 'error'));
      for (const board of ['food', 'catnip']) assert.ok(media.some(event => event.type === 'playing' && !event.muted && event.src.endsWith('/audio/button-' + board + '-' + (journeyLanguage === 'en' ? 'en' : 'zh') + '.wav')), `${board}: actual localized media playback`);
      report.billiChoices.push({ viewport, language: journeyLanguage, toolbarGeometry, elapsedMs: Date.now() - started, ...journey, directCommandClicks, demonstrationClicks, observationClicks, actionClicks: directCommandClicks + demonstrationClicks + observationClicks, manualSingleSteps: 0, bodyReceipts, media });
    }
    await call('open_main_menu');
    await call('click', { selector: '[data-testid="level-card-smart-cat"]' }); await waitScene(); await clickMode('observe');
    await selectCat();
    await autoStep(false);
    await pairSupply('food');
    await clickBilliButton('billi-demonstrate');
    const once = await call('snapshot');
    assert.equal(once.progress.command_counts['demonstrate-press'], 1); assert.equal(once.progress.command_counts.feed, 1);
    await advance(2); const later = await call('snapshot');
    assert.deepEqual(later.progress.command_counts, once.progress.command_counts, 'Auto-step off runs exactly one pairing, no delayed duplicate');
    report.billiAutoStepOff = { tickAfterClick: once.tick, tickAfterTwoManualSteps: later.tick, commands: later.progress.command_counts };
  }
  if (pavlovOnly) await evaluate(`(()=>{const NativeAudio=window.Audio;window.__pavlovMedia=[];window.Audio=function(...args){const audio=new NativeAudio(...args);for(const type of ['playing','timeupdate','error'])audio.addEventListener(type,()=>window.__pavlovMedia.push({type,src:audio.currentSrc,time:audio.currentTime,readyState:audio.readyState,muted:audio.muted,error:audio.error?.message??null}));return audio};window.Audio.prototype=NativeAudio.prototype})()`);
  if (waterOnly) {
    await call('click', { selector: '[data-testid="level-card-water-is-poison"]' });
    await waitScene();
    await clickMode('observe');
    await autoStep(false);
    const story = await levelStory('water-is-poison');
    report.waterBread = await waterBreadRoute({
      snapshot: () => call('snapshot'), step: () => advance(1),
      execute: async id => { await playCommand(id, { actor:'hines', target:'subject' }); await advance(1); },
      record: async stage => {
        if (stage.label === 'water-consumed') await shot('subject-complete-not-won');
        const objective = { 'wet-refused':'wet-bread-refused', 'dry-consumed':'dry-food-consumed' }[stage.label];
        if (objective) {
          await equip(await call('snapshot'), 'hines', null);
          await clickControl('scene-character-subject');
          stage.visibleFeedback = await visibleFeedback();
          assert.equal(stage.visibleFeedback, story.nodes[story.entries[0].after[objective]].line[language]);
          await closeStory();
        } else stage.visibleFeedback = await visibleFeedback();
      },
    });
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'Subject completion has no victory dialog');
    await equip(await call('snapshot'), 'hines', null);
    await selectActor('hines');
    await actorPanel(false);
    await evaluate(`(()=>{
      const actor=document.querySelector('[data-testid="scene-character-hines"]');
      window.__hinesMotion=[];
      const capture=()=>window.__hinesMotion.push({at:performance.now(),clip:actor.dataset.motionClip,sequence:actor.dataset.motionSequence});
      capture();
      window.__hinesMotionObserver=new MutationObserver(capture);
      window.__hinesMotionObserver.observe(actor,{attributes:true,attributeFilter:['data-motion-clip','data-motion-sequence']});
    })()`);
    report.hinesSelfExperiment = await hinesSelfExperimentRoute({
      snapshot: () => call('snapshot'), step: () => advance(1),
      execute: async id => { await playCommand(id, { actor:'hines' }); await advance(1); },
      record: async stage => {
        stage.visibleFeedback = await visibleFeedback();
        if (stage.label === 'hines-stamped') {
          await openActorGraph();
          await shot('hines-stamped-graph');
          await closeActorGraph();
        }
        if (stage.label === 'hines-drank') {
          await waitUI(`window.__hinesMotion.some(frame=>frame.clip==='drink')`, 'Missing Hines drinking motion');
          assert.equal(stage.episode.physical_outcome.decision, 'Consume');
        }
        if (stage.label === 'hines-drank' || stage.label === 'hines-vomited') await shot(stage.label);
        if (stage.label === 'hines-vomited') assert.match(stage.visibleFeedback, language === 'en' ? /vomited up/ : /吐出了/);
      },
    });
    report.hinesSelfExperiment.visibleOutcome = await evaluate(`document.querySelector('[role="dialog"]')?.textContent`);
    assert.ok(report.hinesSelfExperiment.visibleOutcome, 'Actual final bodily reaction opens victory dialog');
    report.hinesSelfExperiment.bodyReceipt = await evaluate(`document.querySelector('[data-testid="outcome-body-receipt"]')?.textContent`);
    assert.match(report.hinesSelfExperiment.bodyReceipt, language === 'en' ? /vomited up/ : /吐出了/);
    report.hinesSelfExperiment.motion = await evaluate(`(()=>{window.__hinesMotionObserver.disconnect();return window.__hinesMotion})()`);
    const drinkMotion = report.hinesSelfExperiment.motion.findIndex(sample => sample.clip === 'drink');
    const vomitMotion = report.hinesSelfExperiment.motion.findIndex(sample => sample.clip === 'vomit');
    assert.ok(drinkMotion >= 0 && vomitMotion > drinkMotion, 'Real Hines DOM presents drinking before vomiting');
  }
  if (!waterOnly && !billiOnly && !teenOnly && !triggerOnly && !illusionOnly && !waveOnly && !crowdOnly && !campOnly && !courtOnly && !guildOnly && !inkOnly) {
  try {
  // At least one run enters the level through the actual visible menu card.
  await call('click', { selector: '[data-testid="level-card-pavlov"]' });
  await waitScene();
  await shot('desktop-pavlov-menu-entry');
  await selectActor('pavlov');
  await actorPanel(false);
  // The adapter has no keyboard tool. Exercise the scene's held-key controller
  // through DOM input, releasing even when the authoritative position stalls.
  report.pavlovWalk = [];
  for (const [key, sign] of [['d', 1], ['a', -1]]) {
    const before = (await call('snapshot')).characters.pavlov.position;
    await evaluate(`(async()=>{
      const input=type=>window.dispatchEvent(new KeyboardEvent(type,{key:'${key}',code:'Key${key.toUpperCase()}',cancelable:true}));
      const started=performance.now();
      input('keydown');
      try {
        while((window.__INTENTION_TEST__.state().characters.pavlov.position.x - ${before.x}) * ${sign} < 56) {
          if(performance.now()-started>5000) throw new Error('No two-step movement for ${key}');
          await new Promise(requestAnimationFrame);
        }
      } finally { input('keyup'); }
    })()`);
    const after = (await call('snapshot')).characters.pavlov.position;
    assert.ok((after.x - before.x) * sign >= 56 && after.y === before.y, `${key}: walked on the lab floor`);
    report.pavlovWalk.push({ key, before, after });
  }
  // Pickup and equipment are real pointer actions, not simulation steps.
  const inventoryClick = async (control, condition) => {
    await clickControl(control);
    await evaluate(`(async()=>{
      const start=performance.now();
      while(true) {
        const world=window.__INTENTION_TEST__.state();
        if (${condition}) return true;
        if (performance.now()-start>5000) throw new Error('Inventory did not update after ${control}');
        await new Promise(requestAnimationFrame);
      }
    })()`);
  };
  const equip = async item => {
    if ((await call('snapshot')).left_hand.pavlov === item) return;
    await inventoryClick(item ? `inventory-${item}` : 'inventory-hand',
      item ? `world.left_hand.pavlov === '${item}'` : `!('pavlov' in world.left_hand)`);
  };
  const tools = ['fast-metronome', 'meat', 'slow-metronome'];
  const pickupTick = (await call('snapshot')).tick;
  for (const item of tools) {
    await inventoryClick(`lab-${item}`, `world.items['${item}'].owner_id === 'pavlov'`);
  }
  const stocked = await call('snapshot');
  assert.equal(stocked.tick, pickupTick);
  assert.deepEqual(stocked.left_hand, {}, 'Picking up tools leaves the hand empty');
  assert.equal(stocked.pending_commands.length, 0);
  report.labInventory = tools;
  await clickControl('scene-character-dog');
  const inspectDog = async (name, creation) => {
    assert.ok(await evaluate(`window.__itSceneDebug().actorId==='pavlov' && window.__itSceneDebug().targetId==='dog'`));
    assert.ok(await evaluate(`!!document.querySelector('[data-testid="actor-panel"][data-character="dog"] [data-testid="mind-graph-workbench"]')`));
    if (creation) {
      assert.ok(await evaluate(`!!document.querySelector('.graph-edge[data-current="true"][data-phase="created"]')`));
      const trace = await evaluate(`document.querySelector('[data-testid="graph-learning-trace"][data-current="true"] [title^="${edgeId}:"]')?.parentElement.innerText`);
      assert.match(trace, /新建关系|New relation/);
      assert.match(trace, /多巴胺支出|Dopamine spent/);
      assert.ok(trace.includes(creation.dopamine_spent.toFixed(3)), 'The dog graph shows the paid creation cost');
      report.createdRelation = { ...creation, trace };
    }
    if (pavlovOnly) await shot(name);
  };
  await inspectDog('learning-untrained-graph');
  await call('click', { selector: '[data-testid="experiment-menu-open"]' });
  if (await evaluate(`document.querySelector('[data-testid="auto-step-command"]').className.includes('contained')`)) await call('click', { selector: '[data-testid="auto-step-command"]' });
  await closeNotebook();
  await equip('fast-metronome');
  await clickCommand('ring-bell', 'scene-character-dog'); await advance(12);
  const baseline = await captureLearning('untrained');
  assert.equal(weight(baseline), 0, 'Untrained bell must not create association');
  assert.equal(graph(baseline).edges[edgeId], undefined);
  assert.notEqual(baseline.progress.status, 'Won');
  const learningEvents = [];
  // Three forward pairs, one 12-tick window each.
  for (let trial = 0; trial < 3; trial++) {
    await equip('fast-metronome');
    await clickCommand('ring-bell', 'scene-character-dog');
    await advance(1, trial === 0 ? () => motionEvidence('pavlov', 'interact') : undefined);
    if (trial === 0) {
      const heard = await call('snapshot');
      assert.ok(Object.values(graph(heard).nodes).some(node => node.node_type === 'Observation' && node.schema_id === 'it:concept/hear-metronome' && node.active));
      assert.ok(await evaluate(`!!document.querySelector('.graph-node[data-change]')`), 'The live graph responds to hearing before food');
      assert.equal(graph(heard).edges[edgeId], undefined);
      await inspectDog('learning-heard');
    }
    await equip('meat');
    await clickCommand('feed', 'scene-character-dog');
    learningEvents.push(...await advance(1, trial === 0 ? () => motionEvidence('dog', 'eat') : undefined));
    if (trial === 0) {
      const creation = learningEvents.find(e => e.LearningUpdated?.edge_id === edgeId && e.LearningUpdated.phase === 'created')?.LearningUpdated;
      assert.ok(creation?.character_id === 'dog' && creation.old_weight === 0 && creation.new_weight > 0 && creation.dopamine_spent > 0,
        'The first paired reward creates a new dopamine-paid dog edge');
      await inspectDog('learning-new-edge', creation);
    }
    learningEvents.push(...await advance(10));
  }
  const trained = await captureLearning('trained');
  assert.ok(weight(trained) >= 0.3, 'Paired training must establish real association');
  const edge = graph(trained).edges[edgeId];
  assert.equal(edge.learn_type, 'Classical');
  assert.equal(graph(trained).nodes[edge.source_instance_id].schema_id, 'it:concept/hear-metronome');
  assert.equal(graph(trained).nodes[edge.target_instance_id].schema_id, 'it:concept/salivate');
  assert.equal(graph(trained).conditioning_stats[edgeId].paired_trials, 3);
  report.rewardLearning = learningEvents.filter(event => event.LearningUpdated?.edge_id === edgeId);
  await inspectDog('learning-trained-graph');
  assert.equal(trained.characters['control-dog'].mind_graph.nodes['obs_it_concept_hear-metronome'], undefined);
  await advance(1);
  const resting = await call('snapshot');
  for (const id of ['dog', 'control-dog']) assert.equal(resting.characters[id].mind_graph.nodes['dog-salivate'].active, false);
  await equip('fast-metronome');
  await clickCommand('probe-both', 'lab-table-both');
  await advance(1);
  const probe = await call('snapshot');
  report.pairedDogs = ['dog', 'control-dog'].map(id => {
    const { nodes, edges } = probe.characters[id].mind_graph;
    assert.ok(nodes['obs_it_concept_hear-metronome'].active);
    assert.equal(nodes['dog-salivate'].active, id === 'dog');
    return { id, salivating: nodes['dog-salivate'].active, weight: edges[edgeId]?.weight ?? 0 };
  });
  await shot('learning-paired-dogs');
  await equip(null);
  await clickControl('scene-character-control-dog');
  assert.ok(await evaluate(`!!document.querySelector('[data-character="control-dog"] [data-testid="mind-graph-workbench"]')`));
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="graph-learning-trace"]').length`), 0);
  await shot('learning-control-graph');
  await clickControl('scene-character-dog');
  assert.equal((await call('snapshot')).pending_commands.length, 0, 'Empty-hand inspection must not queue a stimulus');
  await advance(11);
  const independent = await captureLearning('independent-bell');
  assert.ok(graph(independent).conditioning_stats[edgeId].independent_responses >= 1);
  assert.notEqual(independent.progress.status, 'Won', 'Fast positive response alone cannot establish slow-cue discrimination');
  let discrimination = independent;
  let quiet = 0;
  await equip('slow-metronome');
  for (let probe = 1; probe <= 2; probe++) {
    const start = discrimination.tick;
    await clickCommand('ring-slow-metronome', 'scene-character-dog');
    await advance(12);
    discrimination = await captureLearning(`slow-window-${probe}`);
    assert.ok(discrimination.tick - start >= 12, 'Slow probe needs a completed observation window');
    quiet = Object.values(graph(discrimination).conditioning_stats).filter(stats =>
      stats.source_schema_id === 'it:concept/hear-slow-metronome' && stats.target_schema_id === 'it:concept/salivate' &&
      stats.trained_source_schema_id === 'it:concept/hear-metronome').reduce((sum, stats) => sum + stats.quiet_probes, 0);
    assert.equal(quiet, probe, 'Each isolated slow cue adds exactly one quiet window');
  }
  await captureLearning('slow-discrimination');
  assert.ok(!Object.values(graph(discrimination).edges).some(edge => graph(discrimination).nodes[edge.source_instance_id]?.schema_id === 'it:concept/hear-slow-metronome' && graph(discrimination).nodes[edge.target_instance_id]?.schema_id === 'it:concept/salivate'), 'Quiet evidence does not invent a slow-cue association edge');
  assert.equal(discrimination.progress.status, 'Won');
  report.slowDiscrimination = { quietProbes: quiet, tick: discrimination.tick, status: discrimination.progress.status };
  if (pavlovOnly) {
    report.audio = await evaluate(`window.__pavlovMedia`);
    for (const tempo of ['fast','slow']) {
      assert.ok(report.audio.some(event => event.src.endsWith('metronome-'+tempo+'.wav') && event.type === 'playing' && event.readyState >= 2 && !event.muted), `${tempo} metronome actually plays in Chromium`);
      assert.ok(report.audio.some(event => event.src.endsWith('metronome-'+tempo+'.wav') && event.type === 'timeupdate' && event.time > 0 && !event.muted), `${tempo} media playback time advances`);
    }
    assert.ok(!report.audio.some(event => event.type === 'error'), 'No metronome decoding error');
  }
  } catch (error) {
    report.learningFailure = String(error);
    await shot('learning-failure');
    process.exitCode = 1;
  }

  if (!pavlovOnly) {
  try {
    await load('smart-cat');
    await autoStep(false);
    // Regression: reselecting an already-active exclusive mode used to emit
    // null and leave the modal notebook intercepting all subsequent input.
    await clickMode('observe');
    await clickMode('observe');
    report.notebookFlow = { modeReselectionCloses: true, realClicks: true };
    const toolbar = await evaluate(`(()=>{const top=document.querySelector('[data-testid="game-topbar"]');return{height:top.getBoundingClientRect().height,buttons:[...top.querySelectorAll('button')].map(b=>({id:b.dataset.testid,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height})),save:!!top.querySelector('[data-testid="save-menu-open"]')}})()`);
    assert.equal(toolbar.height, 60);
    assert.equal(toolbar.save, false, 'Save belongs inside the experiment menu, not topbar');
    assert.deepEqual(toolbar.buttons.map(button => button.id), ['experiment-menu-open'], 'Only the notebook remains above the scene');
    for (const button of toolbar.buttons) assert.ok(button.width >= 44 && button.height >= 44, `${button.id} minimum touch target`);
    await call('click', { selector: '[data-testid="experiment-menu-open"]' });
    assert.equal(await evaluate(`!!document.querySelector('[data-testid="save-menu-open"]')?.getClientRects().length`), true);
    await closeNotebook();
    assert.equal(await evaluate(`document.querySelectorAll('[data-testid^="scene-item-"]').length`), 0, 'Item hotspots do not obscure the cast by default');
    await showSceneItems(true);
    assert.ok(await evaluate(`document.querySelectorAll('[data-testid^="scene-item-"]').length`) > 0, 'Players can reveal authored item hotspots');
    await showSceneItems(false);
    assert.equal(await evaluate(`document.querySelectorAll('[data-testid^="scene-item-"]').length`), 0);
    await switchActor('cat-billi');
    const initial = await call('snapshot');
    assert.equal(initial.characters['cat-billi'].position.x, 400);
    await clickWorldX(460, .2); await waitPosition('cat-billi', 460, 300);
    await clickWorldX(520, .72); await waitPosition('cat-billi', 520, 300);
    await call('click', { selector: '[data-testid="scene-posture"]' });
    await motionEvidence('cat-billi', 'sit-down');
    const sitting = await call('snapshot');
    assert.equal(sitting.character_postures['cat-billi'], 'sitting');
    assert.deepEqual(sitting.characters['cat-billi'].position, { x: 520, y: 300 });
    await shot('smart-cat-real-sitting');
    await call('click', { selector: '[data-testid="scene-posture"]' });
    await motionEvidence('cat-billi', 'stand-up');
    assert.equal((await call('snapshot')).character_postures['cat-billi'], 'standing');
    await call('click', { selector: '[data-testid="scene-traverse"]' });
    await motionEvidence('cat-billi', 'stairs', { travel: true });
    await waitPosition('cat-billi', 580, 180);
    assert.equal((await call('snapshot')).characters['cat-billi'].position.y, 180);
    await shot('smart-cat-real-stairs-up');
    await call('click', { selector: '[data-testid="scene-traverse"]' });
    await waitPosition('cat-billi', 520, 300);
    await load('the-wave');
    const wave = await call('snapshot');
    assert.deepEqual([...new Set(Object.values(wave.characters).map(c => c.position.y))], [300], 'All classroom characters share one authored floor');
    await clickMode('observe');
    await switchActor('tim');
    await call('click', { selector: '[data-testid="scene-posture"]' });
    assert.equal((await call('snapshot')).character_postures.tim, 'sitting');
    await waitFinalPosture('tim', 'sitting');
    const seatedArt = await rigEvidence('tim');
    assert.equal(seatedArt.pose, 'sitting', 'Tim displays the canonical articulated sitting pose');
    seatedArt.chairVisible = await evaluate(`(async()=>{const chair=document.querySelector('[data-testid="scene-chair-tim"]');if(chair)await chair.decode();const r=chair?.getBoundingClientRect();return !!chair&&chair.naturalWidth>0&&r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight})()`);
    assert.equal(seatedArt.chairVisible, true, 'Tim has a loaded visible chair');
    await clickWorldX(160, .2); await waitPosition('tim', 160, 300);
    const waveWalk = await call('snapshot');
    assert.equal(waveWalk.character_postures.tim, 'standing', 'Walking stands Tim up automatically');
    assert.deepEqual([...new Set(Object.values(waveWalk.characters).map(c => c.position.y))], [300], 'Walking keeps all classroom actors on one floor');
    assert.equal(await evaluate(`!!document.querySelector('[data-testid="scene-chair-tim"]')`), false, 'Standing removes Tim’s chair');
    report.sceneInteraction = { toolbar, sitting: sitting.characters['cat-billi'], wavePositions: Object.fromEntries(Object.entries(wave.characters).map(([id,c])=>[id,c.position])), waveSeatedArt: seatedArt, waveAfterWalk: waveWalk.characters.tim.position, passed: true };
  } catch (error) {
    report.sceneInteractionFailure = String(error); process.exitCode = 1;
    await shot('scene-interaction-failure');
  }

  try {
    report.articulatedHumans = [];
    for (const viewport of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
      await call('set_viewport', { width: viewport.width, height: viewport.height });
      await load('the-wave');
      await autoStep(false);
      await switchActor('tim');
      await clickMode('micro');
      await settle(`rig-${viewport.name}-standing`);
      const standing = await rigEvidence('tim');
      assert.equal(standing.pose, 'standing');
      await switchActor('outsider');
      await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(window.__itSceneDebug().actorId==='outsider'){clearInterval(timer);requestAnimationFrame(()=>requestAnimationFrame(resolve))}else if(++n>100){clearInterval(timer);reject(new Error('Outsider camera selection did not render'))}},20)})`);
      const outsiderRig = await rigEvidence('outsider');
      const outsider = await evaluate(`(async()=>{const manifest=await fetch('/mods/gpt-image-2-pack/manifest.json').then(r=>r.json()),asset=manifest.paperDoll.characters.outsider,img=document.querySelector('[data-testid="scene-character-sprite-outsider"]'),actor=document.querySelector('[data-testid="scene-character-outsider"]');return{src:img.currentSrc,expectedSrc:new URL(manifest.paperDoll.heads[asset.headId],location.href).href,width:img.naturalWidth,height:img.naturalHeight,missing:actor.dataset.assetMissing,worldY:Number(actor.dataset.worldY)}})()`);
      assert.equal(outsider.src.split('?')[0], outsider.expectedSrc.split('?')[0], 'Outsider uses the formal manifest head');
      assert.ok(outsider.width > 0 && outsider.height > 0 && outsider.missing === 'false');
      assert.ok(outsiderRig.bounds.left >= outsiderRig.stage.left - 1 && outsiderRig.bounds.right <= outsiderRig.stage.right + 1 && outsiderRig.bounds.top >= outsiderRig.stage.top - 1 && outsiderRig.bounds.bottom <= outsiderRig.stage.bottom + 1, 'Full outsider body is in the visible scene');
      assert.equal(outsider.worldY, 300);
      await switchActor('tim');
      await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(window.__itSceneDebug().actorId==='tim'){clearInterval(timer);requestAnimationFrame(()=>requestAnimationFrame(resolve))}else if(++n>100){clearInterval(timer);reject(new Error('Tim camera selection did not render'))}},20)})`);
      await shot(`rig-${viewport.name}-standing`);
      const beforeCosmetic = await call('snapshot');
      await actorPanel(true);
      await clickControl('scene-wardrobe');
      const nextOutfit = await evaluate(`(()=>{const buttons=[...document.querySelectorAll('[data-testid^="scene-outfit-"]')];return (buttons.find(b=>b.dataset.testid==='scene-outfit-teacher'&&b.getAttribute('aria-pressed')!=='true')??buttons.find(b=>b.getAttribute('aria-pressed')!=='true'))?.dataset.testid})()`);
      assert.ok(nextOutfit, 'Wardrobe exposes a real alternative outfit');
      let beforeDressingMotion;
      if (viewport.name === 'desktop') {
        // This unobstructed classroom stretch stays left of the teacher at x=300.
        // Open the wardrobe first, then change clothes during a real click-to-walk.
        await clickWorldX(20, .25);
        beforeDressingMotion = await motionEvidence('tim', 'walk', { travel: true });
      }
      await call('click', { selector: `[data-testid="${nextOutfit}"]` });
      if (viewport.name === 'desktop') {
        const afterDressingMotion = await motionEvidence('tim', 'walk', { travel: true });
        const headBefore = beforeDressingMotion.at(-1).head, headAfter = afterDressingMotion[0].head;
        assert.equal(headAfter.src, headBefore.src, 'Mid-walk outfit change retains the identity head');
        assert.ok(Math.abs(headAfter.width / headBefore.width - 1) < .15 && Math.abs(headAfter.height / headBefore.height - 1) < .15, 'Mid-walk outfit change preserves head proportions');
        assert.ok(Number(afterDressingMotion[0].sequence) >= Number(beforeDressingMotion.at(-1).sequence), 'Outfit change does not restart the active motion sequence');
        assert.equal(afterDressingMotion[0].facing, 'left');
        // Interrupt the walk with another actual ground click, not a synthetic state.
        await clickWorldX(240, .25);
        const turned = await motionEvidence('tim', 'walk', { travel: true, facing: 'right' });
        assert.equal(turned[0].facing, 'right', 'A new movement target turns the articulated body');
        await waitPosition('tim', 240, 300, 1);
      } else await settle(`rig-${viewport.name}-outfit`);
      const dressed = await rigEvidence('tim');
      assert.notEqual(dressed.outfit, standing.outfit);
      assert.notEqual(dressed.torsoSrc, standing.torsoSrc);
      assert.equal(dressed.headSrc, standing.headSrc, 'Changing clothes preserves the same identity head');
      const afterCosmetic = await call('snapshot');
      const nonMovement = world => ({ tick: world.tick, progress: world.progress, minds: Object.fromEntries(Object.entries(world.characters).map(([id, character]) => [id, character.mind_graph])), items: world.items });
      if (viewport.name === 'desktop') assert.deepEqual(nonMovement(afterCosmetic), nonMovement(beforeCosmetic), 'Moving while changing clothes preserves minds, items, ticks and progress');
      else assert.deepEqual(afterCosmetic, beforeCosmetic, 'Cosmetics cannot mutate the authoritative world, graph, ticks or progress');
      await actorPanel(false);
      await call('click', { selector: '[data-testid="scene-posture"]' });
      if (viewport.name === 'desktop') await motionEvidence('tim', 'sit-down');
      await waitFinalPosture('tim', 'sitting');
      const sittingRig = await rigEvidence('tim');
      assert.equal(sittingRig.pose, 'sitting');
      if (viewport.name === 'desktop') {
        await call('click', { selector: '[data-testid="scene-posture"]' });
        await motionEvidence('tim', 'stand-up');
      }
      const beforeWalk = await call('snapshot');
      const walkingTarget = beforeWalk.characters.tim.position.x - 120;
      await clickWorldX(walkingTarget, .25);
      await evaluate(`new Promise((resolve,reject)=>{const started=performance.now();const poll=()=>{if(document.querySelector('[data-testid="scene-character-tim"]')?.dataset.motionClip==='walk')resolve(true);else if(performance.now()-started>2000)reject(new Error('Real movement did not produce walking'));else requestAnimationFrame(poll)};poll()})`);
      const walkingRig = await rigEvidence('tim');
      assert.equal(walkingRig.pose, 'walking');
      await waitPosition('tim', walkingTarget, 300, 1);
      const afterWalk = await call('snapshot');
      assert.equal(afterWalk.character_postures.tim, 'standing');
      assert.equal(afterWalk.characters.tim.position.y, beforeWalk.characters.tim.position.y);
      report.articulatedHumans.push({ viewport: viewport.name, standing, dressed, sitting: sittingRig, walking: walkingRig, before: beforeWalk.characters.tim.position, after: afterWalk.characters.tim.position });
    }
  } catch (error) {
    report.articulatedHumansFailure = String(error); process.exitCode = 1;
    await shot('articulated-humans-failure');
  }

  for (const roomViewport of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
  const roomPrefix = roomViewport.name === 'mobile' ? 'mobile-' : '';
  try {
    await call('set_viewport', { width: roomViewport.width, height: roomViewport.height });
    await load('pavlov');
    await autoStep(false);
    await selectActor('pavlov');
    await actorPanel(false);
    const touchControl = async testId => {
      const target = await evaluate(`(()=>{const el=document.querySelector('[data-testid="${testId}"]'),r=el.getBoundingClientRect(),stage=document.querySelector('[data-testid="scene-viewport"]').getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return{id:el.dataset.testid,rect:r.toJSON(),stage:stage.toJSON(),enabled:!el.disabled,hit:!!hit&&(hit===el||el.contains(hit))}})()`);
      assert.ok(target.enabled && target.hit, `${testId}: real enabled unobscured pointer target`);
      assert.ok(target.rect.width >= 44 && target.rect.height >= 44, `${testId}: minimum 44px touch target`);
      assert.ok(target.rect.left >= target.stage.left - 1 && target.rect.right <= target.stage.right + 1 && target.rect.top >= target.stage.top - 1 && target.rect.bottom <= target.stage.bottom + 1, `${testId}: whole control is visible inside scene`);
      return target;
    };
    const mobile = roomViewport.name === 'mobile';
    const roomControls = mobile ? { joystick: await touchControl('scene-joystick') } : {};
    const roomEvidence = async roomId => {
      await settle(`${roomPrefix}pavlov-room-${roomId}`);
      const world = await call('snapshot');
      assert.equal(world.character_rooms.pavlov, roomId);
      const visible = await evaluate(`(()=>({characters:[...document.querySelectorAll('[data-testid^="scene-character-"]')].filter(el=>el.tagName==='BUTTON').map(el=>el.dataset.testid.slice('scene-character-'.length)),items:[...document.querySelectorAll('[data-testid^="scene-item-"]')].map(el=>el.dataset.testid.slice('scene-item-'.length)),background:{src:document.querySelector('[data-testid="scene-background"]').currentSrc,loaded:document.querySelector('[data-testid="scene-background"]').naturalWidth>0}}))()`);
      const firstRoom = world.scene.rooms[0].id;
      const strip = new Set([roomId]);
      for (let changed = true; changed;) {
        changed = false;
        for (const portal of world.scene.portals ?? []) {
          if (strip.has(portal.from_room) || strip.has(portal.to_room)) {
            for (const id of [portal.from_room, portal.to_room]) if (!strip.has(id)) { strip.add(id); changed = true; }
          }
        }
      }
      assert.deepEqual(visible.characters.sort(), Object.keys(world.characters).filter(id => strip.has(world.character_rooms[id] ?? firstRoom)).sort(), 'Connected-strip actors remain rendered; disconnected-room actors are excluded');
      visible.projection = await evaluate(`(async()=>{
        const started=performance.now();let movingProjectionChecks=0;
        while(true) {
          const stage=document.querySelector('[data-testid="scene-viewport"]'),r=stage.getBoundingClientRect(),d=window.__itSceneDebug();
          const actors=[...stage.querySelectorAll('button[data-testid^="scene-character-"]')].map(actor=>{
            const a=actor.getBoundingClientRect();
            return{id:actor.dataset.testid.slice('scene-character-'.length),clip:actor.dataset.motionClip,
              actualX:a.left+a.width/2-r.left,expectedX:Number(actor.dataset.worldX)*d.scale+d.cameraX,
              renderedX:Number(actor.dataset.renderX)*d.scale+d.cameraX,
              arrived:Math.abs(Number(actor.dataset.renderX)-Number(actor.dataset.worldX))<.01&&Math.abs(Number(actor.dataset.renderY)-Number(actor.dataset.worldY))<.01};
          });
          // During interpolation the same global projection must use the actual
          // rendered world point, never a clamped screen edge or future endpoint.
          for(const actor of actors)if(Math.abs(actor.actualX-actor.renderedX)>=1)throw new Error(actor.id+': animated body is not projected from its global rendered position');
          if(actors.every(actor=>actor.arrived&&!['walk','stairs','climb'].includes(actor.clip)))return{clipping:getComputedStyle(stage).overflow,actors,movingProjectionChecks};
          movingProjectionChecks++;
          if(performance.now()-started>5000)throw new Error('Room actors did not finish their actual movement animations');
          await new Promise(requestAnimationFrame);
        }
      })()`);
      assert.equal(visible.projection.clipping, 'clip', 'World strip is clipped by the actual scene viewport');
      for (const actor of visible.projection.actors) assert.ok(Math.abs(actor.actualX - actor.expectedX) < 1, `${actor.id}: connected actors use global world positions, never clamp to screen edges`);
      const localItems = Object.values(world.items).filter(item => !item.owner_id && strip.has(world.item_rooms[item.id] ?? firstRoom));
      visible.items = await evaluate(`[...document.querySelectorAll('button[data-testid^="lab-"]')].map(el=>el.dataset.testid.slice(4))`);
      assert.deepEqual(visible.items.sort(), localItems.map(item => item.id).sort(), 'Lab pickup controls match the unowned tools on the connected strip');
      assert.ok(visible.background.loaded);
      const manifest = await evaluate(`fetch('/mods/gpt-image-2-pack/manifest.json').then(r=>r.json())`);
      const expected = manifest.backgrounds[world.scene.rooms.find(room => room.id === roomId).background_key];
      assert.equal(new URL(visible.background.src).pathname, new URL(expected, 'http://localhost').pathname);
      visible.backgrounds = await evaluate(`[...document.querySelectorAll('img[data-room-id]')].map(img=>({room:img.dataset.roomId,src:img.currentSrc,loaded:img.complete&&img.naturalWidth>0}))`);
      assert.deepEqual(visible.backgrounds.map(bg=>bg.room).sort(), [...strip].sort(), 'Each connected room has one background, with disconnected rooms excluded');
      for (const bg of visible.backgrounds) {
        assert.ok(bg.loaded, `${bg.room}: connected background decoded`);
        const room = world.scene.rooms.find(room => room.id === bg.room);
        assert.equal(new URL(bg.src).pathname, new URL(manifest.backgrounds[room.background_key], 'http://localhost').pathname);
      }
      return { world, visible };
    };
    const lab = await roomEvidence('lab');
    // Past the two-actor framing zone but still on the lab side of the doorway.
    if (mobile) await call('drag_joystick', { actor: 'pavlov', x: 760 });
    const beforeCross = await call('snapshot');
    assert.equal(beforeCross.character_rooms.pavlov, 'lab');
    const seamCamera = () => evaluate(`(async()=>{
      const actor=document.querySelector('[data-testid="scene-character-pavlov"]');
      const start=performance.now();
      let last;
      while(performance.now()-start<5000){
        await new Promise(requestAnimationFrame);
        const {cameraX,scale}=window.__itSceneDebug();
        const x=Number(actor.dataset.worldX);
        if(cameraX===last && Math.abs(Number(actor.dataset.renderX)-x)<.01)
          return {cameraX,scale,x,room:window.__INTENTION_TEST__.state().character_rooms.pavlov};
        last=cameraX;
      }
      throw new Error('Camera did not settle at the doorway');
    })()`);
    const beforeSeamCamera = await seamCamera();
    roomControls.enterPantry = await touchControl('scene-portal-lab_pantry');
    await call('click', { selector: '[data-testid="scene-portal-lab_pantry"]' });
    await waitPosition('pavlov', 828, 300);
    const pantry = await roomEvidence('pantry');
    assert.equal(pantry.world.characters.pavlov.position.y, 300, 'Entering pantry preserves authored ground floor');
    const afterSeamCamera = await seamCamera();
    assert.equal(afterSeamCamera.scale, beforeSeamCamera.scale, 'Crossing a room seam preserves world scale');
    assert.ok(Math.abs(afterSeamCamera.cameraX - beforeSeamCamera.cameraX) <= Math.abs(afterSeamCamera.x - beforeSeamCamera.x) * beforeSeamCamera.scale + 1, 'Seam camera displacement is bounded by actual horizontal travel, not a room-width jump');
    const invariant = world => ({ tick: world.tick, progress: world.progress, minds: Object.fromEntries(Object.entries(world.characters).map(([id,c])=>[id,c.mind_graph])), characters: Object.keys(world.characters).sort(), items: Object.keys(world.items).sort() });
    assert.deepEqual(invariant(pantry.world), invariant(beforeCross), 'Room crossing preserves tick, complete minds, progress and entity counts');
    if (mobile) {
      await call('drag_joystick', { actor: 'pavlov', x: 1180 });
    } else {
      await evaluate(`(async()=>{
        const input=type=>window.dispatchEvent(new KeyboardEvent(type,{key:'d',code:'KeyD',cancelable:true}));
        const started=performance.now();
        input('keydown');
        try {
          while(window.__INTENTION_TEST__.state().characters.pavlov.position.x < 1172) {
            if(performance.now()-started>12000) throw new Error('Pavlov did not reach the pantry ladder');
            await new Promise(requestAnimationFrame);
          }
        } finally { input('keyup'); }
      })()`);
    }
    roomControls.ladderUp = await touchControl('scene-traverse');
    await call('click', { selector: '[data-testid="scene-traverse"]' });
    if (roomViewport.name === 'desktop') await motionEvidence('pavlov', 'climb', { travel: true });
    await waitPosition('pavlov', 1200, 180);
    const ladderUp = await call('snapshot');
    assert.equal(ladderUp.character_rooms.pavlov, 'pantry');
    assert.deepEqual(invariant(ladderUp), invariant(beforeCross), 'Ladder ascent preserves ticks, complete minds, progress and entities');
    await shot(`${roomPrefix}pavlov-pantry-real-ladder-up`);
    roomControls.ladderDown = await touchControl('scene-traverse');
    await call('click', { selector: '[data-testid="scene-traverse"]' });
    await waitPosition('pavlov', 1200, 300);
    const ladderDown = await call('snapshot');
    assert.equal(ladderDown.character_rooms.pavlov, 'pantry');
    assert.deepEqual(invariant(ladderDown), invariant(beforeCross), 'Ladder descent preserves ticks, complete minds, progress and entities');
    const beforeReturnCamera = await seamCamera();
    roomControls.returnLab = await touchControl('scene-portal-lab_pantry');
    await call('click', { selector: '[data-testid="scene-portal-lab_pantry"]' });
    await waitPosition('pavlov', 772, 300);
    const returned = await roomEvidence('lab');
    assert.equal(returned.world.characters.pavlov.position.y, 300, 'Returning to lab preserves authored ground floor');
    const afterReturnCamera = await seamCamera();
    assert.equal(afterReturnCamera.scale, beforeReturnCamera.scale);
    assert.ok(Math.abs(afterReturnCamera.cameraX - beforeReturnCamera.cameraX) <= Math.abs(afterReturnCamera.x - beforeReturnCamera.x) * beforeReturnCamera.scale + 1, 'Return camera displacement is bounded by actual horizontal travel');
    assert.deepEqual(invariant(returned.world), invariant(beforeCross), 'Portal round trip and ladder traversal never reset simulation');
    assert.deepEqual(invariant(returned.world), invariant(lab.world), 'Normal actor selection, approach, both crossings and ladder preserve all simulation learning');
    report[roomViewport.name === 'mobile' ? 'mobileMultipleRooms' : 'multipleRooms'] = { viewport: roomViewport, lab, beforeCross, pantry, returned, ladderUp: ladderUp.characters.pavlov.position, ladderDown: ladderDown.characters.pavlov.position, beforeSeamCamera, afterSeamCamera, beforeReturnCamera, afterReturnCamera, roomControls, realActorSelection: true, realPortalClicks: true, realLadderClicks: true, passed: true };
  } catch (error) {
    report[roomViewport.name === 'mobile' ? 'mobileMultipleRooms' : 'multipleRooms'] = { passed: false, error: String(error) }; process.exitCode = 1;
    await shot(`${roomPrefix}multiple-rooms-failure`);
  }
  }

  const levels = ['pavlov'];
  for (const viewport of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }, { name: 'mobile-landscape', width: 844, height: 390 }]) {
    await call('set_viewport', viewport);
    for (const level of levels) {
      try {
      await load(level);
      await clickMode('observe');
      // Capture both views before assessing assets: missing art must not hide the
      // independent graph/layout evidence needed for human aesthetic review.
      if (viewport.name !== 'desktop') await shot(`${viewport.name}-${level}-scene`);
      const roomGeometry = await evaluate(`(()=>{const bg=document.querySelector('[data-testid="scene-background"]'),stage=document.querySelector('[data-testid="scene-viewport"]'),debug=window.__itBgDebug();const rect=bg.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();return {backgroundTop:rect.top-stageRect.top,floor:rect.top-stageRect.top+debug.metadata.floorY*rect.width/debug.metadata.width,ground:debug.floorY}})()`);
      assert.ok(roomGeometry.backgroundTop <= 60.01, 'One authored room covers the area below the topbar without repeated scenery');
      assert.ok(Math.abs(roomGeometry.floor - roomGeometry.ground) < .1, 'Background floor aligns with the scene ground');
      if (viewport.name !== 'desktop' && level === 'pavlov') {
        const touchTargets = await evaluate(`[...document.querySelector('[data-testid="game-topbar"]').querySelectorAll('button')].map(b=>({id:b.dataset.testid,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height}))`);
        for (const button of touchTargets) assert.ok(button.width >= 44 && button.height >= 44, `${viewport.name} ${button.id} minimum touch target`);
        await selectActor('pavlov');
        await actorPanel(false);
        const beforeMove = (await call('snapshot')).characters.pavlov.position;
        await call('drag_joystick', { actor: 'pavlov', x: beforeMove.x + 56 });
        const afterMove = (await call('snapshot')).characters.pavlov.position;
        assert.ok(afterMove.x >= beforeMove.x + 56, 'Holding the joystick moves the actor multiple steps');
        assert.equal(afterMove.y, beforeMove.y, 'Mobile movement preserves authored floor y');
        assert.equal(afterMove.y, 300, 'Mobile movement remains on the ground platform');
        (report.mobileInteraction ??= []).push({ viewport: viewport.name, touchTargets, beforeMove, afterMove, passed: true });
      }
      await openActorGraph();
      const scene = await evaluate(`(()=>({viewport:{width:innerWidth,height:innerHeight},characters:[...document.querySelectorAll('[data-testid^="scene-character-sprite-"]')].map(img=>({id:img.dataset.testid,src:img.currentSrc,width:img.naturalWidth,height:img.naturalHeight,assetMissing:img.closest('button')?.dataset.assetMissing,rect:img.getBoundingClientRect().toJSON()})),overflow:document.documentElement.scrollWidth>innerWidth+1}))()`);
      const assetFailures = [];
      if (!scene.characters.length) assetFailures.push('No real character sprites');
      for (const character of scene.characters) {
        if (!character.width || !character.height || character.assetMissing === 'true') assetFailures.push(`Missing authored sprite: ${character.id}`);
      }
      const rigParts = await evaluate(`[...document.querySelectorAll('[data-rig-part]')].map(img=>({part:img.dataset.rigPart,src:img.currentSrc,complete:img.complete,width:img.naturalWidth,height:img.naturalHeight}))`);
      for (const part of rigParts) {
        if (!part.complete || !part.width || !part.height) assetFailures.push(`Missing articulated body part: ${part.part} ${part.src}`);
      }
      scene.rigParts = rigParts;
      const layoutFailures = scene.overflow ? ['Horizontal page overflow'] : [];
      report.viewports.push({ viewport: viewport.name, level, ...scene, assetFailures, layoutFailures });
      if (assetFailures.length || layoutFailures.length) process.exitCode = 1;
      } catch (error) {
        report.viewports.push({ viewport: viewport.name, level, failure: String(error) });
        await shot(`${viewport.name}-${level}-failure`);
        process.exitCode = 1;
      }
    }
  }
  }
  }
  report.errors = await call('browser_errors');
  assert.deepEqual(report.errors, [], 'Uncaught browser errors');
  report.status = process.exitCode ? 'failed' : 'passed';
} catch (error) {
  report.status = 'failed'; report.failure = String(error);
  try { await shot('failure'); report.errors = await call('browser_errors'); } catch (captureError) { report.captureFailure = String(captureError); }
  process.exitCode = 1;
} finally {
  report.finished = new Date().toISOString();
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ status: report.status, failure: report.failure, evidence: output }));
}
