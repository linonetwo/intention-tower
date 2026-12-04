// Actual production CharacterRig + pose sampler, rendered by real Chromium.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { campIdentities, courtIdentities } from './lib/camp-identities.mjs';
import { decodeRgbaPng, encodeRgbaPng } from './lib/png-rgba.mjs';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const manifest = JSON.parse(await fs.readFile(path.join(root,'public/mods/gpt-image-2-pack/manifest.json'),'utf8'));
const bench = JSON.parse(await fs.readFile(path.join(root,'public/mods/gpt-image-2-pack/sideview/props/court-rest-bench.json'),'utf8'));
const bundle = await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {CharacterRig} from './src/components/scene/CharacterRig';import {sampleCharacterPose} from './src/components/scene/characterRig';export function render(doll,id,clip,sitting){return renderToStaticMarkup(<CharacterRig doll={doll} characterId={id} revision={1} pose={sampleCharacterPose(clip,.45,1.1,sitting)} clip={clip} facing="right" height={180} reducedMotion={false}/>);}`,resolveDir:root,loader:'tsx'},plugins:[{name:'exact-rig-paths',setup(b){b.onResolve({filter:/[cC]haracterRig$/},args=>({path:path.join(root,'src/components/scene',args.path.endsWith('/characterRig')?'characterRig.ts':'CharacterRig.tsx')}));}}],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic'});
const module = {exports:{}};
new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const family = process.argv.includes('--court') ? 'court' : 'camp';
const entries = Object.entries(family === 'court' ? courtIdentities : campIdentities).map(([character,id])=>({character,id,outfit:id}));
if(family === 'court') entries.push({character:'king / swapped',id:'court-royal',outfit:'court-minister'},{character:'minister / swapped',id:'court-minister',outfit:'court-royal'});
const poses = family === 'court' ? [['idle',0],['idle',1],['hand-to-heart',0],['shade-rest',0]] : [['idle',0],['walk',0],['idle',1],['speak',0],['observe',0],['camp-decline',0],['hand-to-heart',0]];
let html = `<style>body{margin:0;background:#f8edce;color:#4e3a2d;font:15px sans-serif}.grid{display:grid;grid-template-columns:repeat(${entries.length},200px)}.cell{position:relative;height:245px;border-bottom:1px solid #baa47f}.rig{position:absolute;left:0;bottom:28px;width:200px;height:180px;border-bottom:1px solid #b19367}label{display:block;padding:8px}small{position:absolute;bottom:5px;left:12px}</style><div class="grid">`;
for (const [clip,sitting] of poses) for (const {character,id,outfit} of entries) {
  const doll={rig:'humanoid-v1',headId:id,headSrc:manifest.paperDoll.heads[id],outfitId:outfit,parts:manifest.paperDoll.outfits[outfit],availableOutfits:[]};
  const benchScale = 42*180/224/(bench.groundY-bench.seatY);
  const restBench = family === 'court' ? `<img src="${bench.image}?rev=1" style="position:absolute;pointer-events:none;left:${100-bench.width*benchScale/2}px;top:${180-bench.groundY*benchScale}px;width:${bench.width*benchScale}px;height:${bench.height*benchScale}px">` : '';
  html+=`<div class="cell"><label>${character}</label><div class="rig">${restBench}${module.exports.render(doll,character,clip,sitting)}</div><small>${sitting?'sitting':clip}</small></div>`;
}
html+='</div>';
const urls=[...new Set(html.match(/\/mods\/[^"?]+\.png/g))];
for(const url of urls)html=html.replaceAll(`${url}?rev=1`,`data:image/png;base64,${(await fs.readFile(path.join(root,'public',url))).toString('base64')}`);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:entries.length*200,height:poses.length*246},deviceScaleFactor:1});
  await page.setContent(html);await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  const broken=await page.evaluate(()=>[...document.images].filter(i=>!i.naturalWidth).length);
  if(broken)throw new Error(`${broken} undecodeable parts`);
  await page.screenshot({path:path.resolve(root,`../docs/art/${family}-paper-doll-poses.png`),fullPage:true});
  await page.addStyleTag({content:'body{background:transparent}.rig{border:0}'});
  const first = page.locator('.rig').first();
  const hip = await first.locator('[data-rig-joint="hip"]').evaluate(el=>{const r=el.getBoundingClientRect(),box=el.closest('.rig').getBoundingClientRect();return{x:r.x-box.x,y:r.y-box.y}});
  const image=decodeRgbaPng(await first.screenshot({omitBackground:true}));
  const spans=[];
  for(let y=Math.floor(hip.y)-8;y<=Math.ceil(hip.y)+5;y++){
    const xs=[];for(let x=Math.floor(hip.x)-12;x<=Math.ceil(hip.x)+12;x++)if(image.pixels[(y*image.width+x)*4+3]>=128)xs.push(x);
    spans.push({y,opaqueX:xs});
  }
  const zoom={width:160,height:96,pixels:Buffer.alloc(160*96*4)};
  for(let y=0;y<96;y++)for(let x=0;x<160;x++){
    const sx=Math.floor(hip.x)-20+Math.floor(x/4),sy=Math.floor(hip.y)-12+Math.floor(y/4),from=(sy*image.width+sx)*4;
    image.pixels.copy(zoom.pixels,(y*160+x)*4,from,from+4);
  }
  await fs.writeFile(path.resolve(root,`../docs/art/${family}-hip-alpha.png`),encodeRgbaPng(zoom));
  const waistChecks=[];
  for(let n=0;n<entries.length*poses.length;n++){
    const rig=page.locator('.rig').nth(n);
    const pivot=await rig.locator('[data-rig-joint="hip"]').evaluate(el=>{const r=el.getBoundingClientRect(),b=el.closest('.rig').getBoundingClientRect();return{x:r.x-b.x,y:r.y-b.y}});
    const pixels=decodeRgbaPng(await rig.screenshot({omitBackground:true}));
    let holes=0;
    for(let y=Math.floor(pivot.y)-3;y<=Math.floor(pivot.y);y++)for(let x=Math.floor(pivot.x)-5;x<=Math.floor(pivot.x)+5;x++)if(pixels.pixels[(y*pixels.width+x)*4+3]<128)holes++;
    waistChecks.push({character:entries[n%entries.length].character,pose:poses[Math.floor(n/entries.length)][1]?'sitting':poses[Math.floor(n/entries.length)][0],holes});
  }
  await fs.writeFile(path.resolve(root,`../docs/art/${family}-pose-fit.json`),JSON.stringify({waistChecks,hip,alphaSpans:spans},null,2)+'\n');
  if(waistChecks.some(check=>check.holes))throw new Error('Transparent waist pixels in production pose: '+JSON.stringify(waistChecks.filter(check=>check.holes)));
  console.log(JSON.stringify({poses:entries.length*poses.length,decodedImages:entries.length*poses.length*(family==='court'?11:10),hip,alphaSpans:spans}));
} finally {await browser.close();}
