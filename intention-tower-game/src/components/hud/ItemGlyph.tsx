import type { ReactElement } from 'react';
import { presentationId } from '../../data/levels/allLevels';
import { translateLabel } from '../../i18n';
import { useGameState } from '../../store/useGameState';
import type { WorldItem } from '../../types/backend';

const artwork: Record<string, string> = {
  'fast-metronome': 'lab-fast-metronome', 'slow-metronome': 'lab-slow-metronome', meat: 'lab-meat',
  'guild-lectern': 'guild-lectern', 'lamp-bench': 'guild-lamp-worn', 'raw-notebook': 'guild-notebook',
  'magic-product': 'ink-bottle', 'magic-workshop': 'ink-mixing', 'magic-billboard': 'ink-sign-on',
  'real-danger': 'illusion-alarm', product: 'honey-bun', 'shaded-walk': 'court-rest-bench',
};

const drop = <path fill="#4ec7ff" d="M16 3Q8 13 8 19a8 8 0 0 0 16 0Q24 13 16 3Z" />;
const star = <path fill="#ffda54" d="m16 7 3 6 6 1-5 5 1 6-5-3-5 3 1-6-5-5 6-1Z" />;
const bread = <>
  <path fill="#e3943e" d="M6 27V16C-6 3 30-1 23 15v12Z" />
  <path fill="#ffe39f" d="M10 23V13q-6-5 5-5t4 5v10Z" />
</>;
const paper = <>
  <path fill="#fff0c2" d="M6 3h20v26H6Z" />
  <path stroke="#9c6236" d="M10 10h11m-11 5h8m-8 5h6" />
</>;
const desk = <path fill="#c67d43" d="M2 16h28v5h-3v8h-4v-8H9v8H5v-8H2Z" />;
const sprout = <path fill="#66c77a" d="M16 28V17Q4 18 4 5q12 0 12 12Q16 4 29 4q0 13-13 13Z" />;
const terminal = (color: string, symbol: ReactElement) => <>
  <path fill="#8296ae" d="M13 21h6v5h6v3H7v-3h6Z" />
  <rect x="2" y="4" width="28" height="19" rx="3" fill={color} />
  {symbol}
</>;
const back = <path d="M12 9l-5 5 5 5v-3h11v-4H12Z" fill="white" />;
const portal = (color: string, inner: boolean) => terminal(color, <>
  <circle cx="16" cy="13.5" r="7" fill="#fffada" />
  {inner && <circle cx="16" cy="13.5" r="3" fill={color} />}
</>);
const cue = (color: string, shape: string) => <>
  <path d="M6 4h20v18L16 30 6 22Z" fill={color} />
  <path d={shape} fill="#fff6b8" />
</>;
const button = (color: string, icon: ReactElement) => <>
  <rect x="2" y="16" width="28" height="11" rx="4" fill="#60809d" />
  <rect x="5" y="5" width="22" height="16" rx="7" fill={color} />
  <g transform="translate(8 5) scale(.5)">{icon}</g>
</>;
const gate = <path fill="#c55b44" d="M4 28V10h24v18h-5V14H9v14Z" />;
const book = <path fill="#fff2c1" d="M2 5q7-2 14 3 7-5 14-3v21q-7-2-14 2-7-4-14-2Zm14 3v20" />;
const bowl = <path fill="#f58154" d="M2 16h28q-2 13-14 13T2 16Z" />;
const tools: Record<string, ReactElement> = {
  'real-meal': <><path fill="#fffae6" d="M4 17q0-8 6-7 6-9 12 0 6-1 6 7Z" />{bowl}<path d="m17 14 13-9" strokeWidth="3" /></>,
  'limited-food': <><circle cx="14" cy="13" r="7" fill="#ffca39" />{bowl}<path stroke="#ffefa1" d="M12 21h8" /></>,
  nest: <>
    <ellipse cx="11" cy="14" rx="6" ry="9" fill="#fff9e5" /><ellipse cx="21" cy="14" rx="6" ry="8" fill="#b3eafa" />
    <path fill="#e0a045" d="M2 15h28q-3 14-14 14T2 15Zm2 3 18 9M7 26l20-8" />
  </>,
  'scarce-habitat': <>{sprout}<path d="m2 24 13-5 15 5-14 6Z" fill="#be924f" /></>,
  textbook: <>{book}<path stroke="#44759e" d="M6 11h6m-6 5h6m8-5h6m-6 5h6m-6 5h4" /></>,
  'normal-meme-carrier': <>{paper}<path stroke="#168bc0" strokeWidth="3" d="M10 23q3-11 6-4t6-4" /></>,
  'magic-meme-carrier': <><path fill="#9352bc" d="M5 3h22v26H5Z" />{star}</>,
  home: <>
    <path fill="#ffda89" d="M6 14h20v14H6Z" /><path fill="#e56447" d="M2 15 16 3l14 12Z" />
    <path fill="#72b0cb" d="M13 28v-9h6v9Z" />
  </>,
  'vagrant-camp': <><path fill="#ffb343" d="M2 27 16 4l14 23Z" /><path fill="#906348" d="m10 27 6-13 6 13Z" /></>,
  wilderness: <><circle cx="23" cy="8" r="5" fill="#ffcb42" /><path fill="#5fb497" d="M2 27 12 6l7 14 4-6 7 13Z" /></>,
  'automated-city': <>
    <path fill="#71b8de" d="M2 28V12h8V3h12v12h8v13Z" /><path stroke="#fff6a2" strokeWidth="3" d="M15 8h2m-2 6h2M6 18v4m20-3v4" />
  </>,
  'fusion-plant': <><circle cx="16" cy="16" r="6" fill="#ff8441" />
    {[0, 60, 120].map(angle => <ellipse key={angle} cx="16" cy="16" rx="14" ry="6" stroke="#31748b" transform={`rotate(${angle} 16 16)`} />)}
  </>,
  'wave-gesture': <path fill="#ffcb89" d="M10 29 3 17q-1-5 6 0V7q2-4 4 0v6-9q2-4 4 0v9-7q2-4 4 0v9-5q3-3 4 1v10l-4 8Z" />,
  'button-food': button('#ff8759', <path fill="#fff9d0" d="M3 15q8-13 17-3l9-6v19l-9-6Q11 29 3 15Z" />),
  'button-catnip': button('#bef194', sprout),
  'vr-terminal-l1': portal('#37b9ce', false),
  'vr-terminal-l2': portal('#9961d9', true),
  'return-outer': terminal('#23a57e', back),
  'return-inner': terminal('#37b9ce', <>{back}<path d="M26 10v8" stroke="white" /></>),
  'reality-cue': cue('#23a57e', 'M10 9h12v11H10Z'),
  'outer-cue': cue('#37b9ce', 'M16 8l7 12H9Z'),
  'inner-cue': cue('#9961d9', 'm16 7 7 7-7 7-7-7Z'),
  'location-a': cue('#df8859', 'M10 17a6 6 0 0 1 12 0Zm6-8v2'),
  'location-b': cue('#4b8dd2', 'M10 9h12v5H10Zm0 7h12v5H10Z'),
  'location-c': cue('#89c657', 'M16 21Q5 18 10 10l6 5 6-5q3 9-6 11Z'),
  'antimeme-zone': <>
    <path d="M2 16Q16-3 30 16 16 35 2 16Z" fill="#d6c0f4" /><circle cx="16" cy="16" r="5" fill="#644293" />
    <path d="M5 28 27 4" stroke="#c33951" strokeWidth="4" />
  </>,
  'security-terminal': terminal('#466780', <path fill="#ffcf52" d="M11 12h10v8H11Zm2 0V8h6v4" />),
  'gaming-pc': terminal('#5953a4', <path stroke="#7effcf" strokeWidth="3" d="M7 14h8m-4-4v8m10-6h1m2 5h1" />),
  classroom: terminal('#256555', <path stroke="white" d="M7 10h16M7 14h12M7 18h5" />),
  'exam-result': <>{paper}<path stroke="#dd473e" strokeWidth="3" d="m17 18 10 10m0-10L17 28" /></>,
  'work-task': <>{paper}<path fill="#62b6d6" d="M10 2h12v6H10Z" /><path stroke="#16865f" strokeWidth="3" d="m15 22 4 4 9-11" /></>,
  camp: <>{gate}<path fill="#f8b850" d="M2 10h28l-6-5H8Z" /><path fill="#e74943" d="M11 12h10v12l-5-3-5 3Z" /></>,
  court: <>{gate}<path fill="#48a58e" d="m2 12 6-4 8-6 8 6 6 4Z" /><path stroke="#c3894d" strokeWidth="3" d="M3 28h26m-19-5h12" /></>,
  'ritual-vessel': <>
    <path d="M10 20 7 29m15-9 3 9M6 16 2 8h28l-4 8" strokeWidth="3" />
    <path fill="#51ad94" d="M6 6h20q0 18-10 18T6 6Z" /><path d="M8 13h16" stroke="#ffde67" strokeWidth="3" />
  </>,
  'bread-oven': <>
    <rect x="3" y="4" width="26" height="24" rx="4" fill="#dd9973" />
    <rect x="6" y="12" width="20" height="12" rx="2" fill="#704333" />
    <path d="M9 22q-3-7 4-6 3-3 6 0 6-1 4 6Z" fill="#ffdc7e" />
    <path d="M7 8h9m5 0h1m3 0h1" />
  </>,
  'dry-food': <>{bread}<circle cx="24" cy="9" r="5" fill="#ffcf36" /><path d="M24 2v1m0 12v2m-7-8h1m11 0h1" /></>,
  'wet-bread': <>{bread}<g transform="translate(12 6) scale(.72)">{drop}</g></>,
  'rain-delay': <>{paper}<circle cx="20" cy="22" r="5" fill="#db4f36" /><g transform="translate(16 0) scale(.55)">{drop}</g></>,
  'pheromone-tool': <>
    <path fill="#fc99c2" d="M11 12h7l4 9v7H5v-7Z" />
    <path fill="#7953aa" d="M7 4h15v5h-5v4h-6V9H7Z" />
    <path stroke="#c14e95" d="m25 5 3-2m-3 4h5m-5 2 3 2" /><circle cx="13" cy="22" r="3" fill="#ffec9c" />
  </>,
  'bci-hack-tool': <>
    <path d="M10 3v26m6-26v26m6-26v26M3 10h26M3 16h26M3 22h26" strokeWidth="2.8" />
    <rect x="6" y="6" width="20" height="20" rx="4" fill="#234f68" />
    <path d="m18 9-7 8h6l-3 6 7-8h-6Z" fill="#79f9dd" stroke="#79f9dd" />
  </>,
  necronomicon: <>
    <rect x="5" y="4" width="22" height="25" rx="3" fill="#edc292" />
    <rect x="5" y="3" width="22" height="22" rx="3" fill="#704180" />
    <path d="M9 4v20M10 14q8-12 16 0-8 12-16 0Z" fill="#93ebbd" />
    <path d="m18 11-1 3 1 3 1-3Z" fill="#182929" />
  </>,
  'investigation-kit': <>
    <path d="M10 10V4h11v6" strokeWidth="3" />
    <rect x="2" y="9" width="27" height="19" rx="4" fill="#ea9545" />
    <path d="M3 16h25m-8 5 8 8" strokeWidth="3" /><circle cx="16" cy="17" r="7" fill="#b7f4fa" />
    <path d="m13 16 2-2" stroke="white" strokeWidth="3" />
  </>,
  'mind-stamp-machine': <>
    <path fill="#738ca9" d="M4 28V4h22v6H10v14h18v4Z" />
    <path fill="#f37552" d="M17 10h5v5h4v5H13v-5h4Z" /><path stroke="#ce473c" d="M15 23h9" />
  </>,
  'meme-workbench': <>{desk}<path fill="#9181e8" d="M6 16V8h10v8Z" /><g transform="translate(12 -2) scale(.65)">{star}</g></>,
  'microwave-station': <>
    <path fill="#82c9ed" d="M3 6q-1 23 22 19Z" />
    <path d="m13 16 7-7M9 22l-3 7h16" strokeWidth="3" />
    <path stroke="#ea6530" d="M20 3q9 0 9 9m-10-5q6 0 6 6" strokeWidth="2.5" />
  </>,
  factory: <>
    <path fill="#e37f54" d="M3 29V11l9 5v-5l9 5 1-12h5l2 25Z" />
    <path d="M8 21v3m7-3v3m7-3v3" stroke="#ffe8ac" strokeWidth="4" />
  </>,
  billboard: <>
    <path d="M8 16v13m16-13v13" strokeWidth="4" />
    <rect x="2" y="4" width="28" height="17" rx="2" fill="#c27e44" />
    <path d="M6 8h8v9H6Z" fill="#fff7c9" /><path d="M18 9h8v7h-8Z" fill="#8ddac9" />
  </>,
  'mother-goose-decoy': <>
    <path fill="#fffdf4" d="M29 15q-3 13-14 12T5 18l4-8a5 5 0 1 1 8-1l-4 9q5 2 16-3Z" />
    <path fill="#ffac34" d="m9 7-7 4 7 1Z" /><circle cx="12" cy="7" r="1.2" fill="#362535" />
    <path fill="#d0e6f3" d="M12 20q6-3 11 0-8 8-11 0Z" />
  </>,
  'cat-food': <>
    <path fill="#a9633a" d="M5 15q-2-7 6-6 4-8 10 0 7-1 6 6Z" />
    <path fill="#f37051" d="M6 14h20l4 12H2Z" />
    <path fill="#fff1c9" d="M10 20q4-5 9 0l4-3v7l-4-3q-5 5-9-1Z" />
  </>,
  catnip: <>
    <path fill="#72cd63" d="M16 24Q4 27 2 12q11-1 13 8Q7 11 16 2q9 9 1 18 4-10 13-9-1 14-14 13Z" />
    <path d="M16 30V10m-8 7 8 7 8-7" stroke="#256944" />
  </>,
  'story-token': <>
    <path fill="#ed6556" d="m11 14-5 16 10-5 10 5-5-16Z" />
    <circle cx="16" cy="13" r="11" fill="#ffae36" /><g transform="translate(0 -3)">{star}</g>
  </>,
  uniform: <>
    <path fill="#edf9ff" d="m11 4-9 6 4 8 3-2v13h14V16l3 2 4-8-9-6Z" />
    <path fill="#3377be" d="m11 4 5 7 5-7m-5 7-3 11 3 3 3-3Z" />
  </>,
  'memory-drug': <>
    <rect x="10" y="3" width="12" height="6" rx="1" fill="#df5677" />
    <rect x="7" y="9" width="18" height="20" rx="5" fill="#fff5d8" />
    <path d="M16 13v12m-6-6h12" stroke="#d73860" strokeWidth="4" />
  </>,
  water: <>
    <path fill="#eaffff" d="M6 5h20l-3 23H9Z" />
    <path fill="#59c9fc" d="M7 12q5-3 9 0t9 0l-2 16H9Z" /><path d="m11 16 1 8" stroke="white" />
  </>,
  'hines-water': <>
    <path fill="#c2ffed" d="M12 6h8v8l8 12q1 3-3 3H7q-4 0-3-3l8-12Z" />
    <path fill="#2ba8c6" d="M9 19h14l5 7q1 3-3 3H7q-4 0-3-3Z" />
    <path fill="#e26742" d="M10 3h12v5H10Z" /><path stroke="white" d="M13 23h6" />
  </>,
};

export function ItemGlyph({ item, size }: { item: WorldItem; size: number }) {
  const label = translateLabel(item.label);
  const levelId = useGameState(s => s.worldState?.level_id);
  const image = item.id === 'meme-workbench' && presentationId(levelId) === 'consumerism-magic' ? 'ink-desk' : artwork[item.id];
  const style = { display: 'block', flexShrink: 0, pointerEvents: 'none', filter: 'drop-shadow(0 2px 1px #57351440)' } as const;
  if (image) return <img src={`/mods/gpt-image-2-pack/sideview/props/${image}.png`} alt={label}
    width={size} height={size} draggable={false} style={{ ...style, objectFit: 'contain' }} />;

  return <svg role="img" aria-label={label} width={size} height={size} viewBox="0 0 32 32" style={style}
    fill="none" stroke="#523634" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {tools[item.id] ?? star}
  </svg>;
}
