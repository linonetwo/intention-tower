import { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import { translateLabel } from '../../i18n';
import type { WorldState } from '../../types/backend';

export function WaysideNote({ world, closing = false }: { world: WorldState; closing?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const actor = useGameState(s => s.selectedActorId), target = useGameState(s => s.selectedTargetId);
  const pickActor = useGameState(s => s.selectActor), pickTarget = useGameState(s => s.selectTarget);
  const w = world.wayside;
  if (!w) return null;
  const c = w.config, traveler = world.characters[c.traveler_id];
  const room = world.character_rooms?.[c.traveler_id];
  const camp = world.item_rooms?.[c.meal_id], city = world.item_rooms?.['automated-city'];
  const episodes = traveler?.mind_graph.action_episodes ?? [];
  const bowl = episodes.filter(e => e.choice_arrival?.item_id === c.meal_id && e.physical_outcome?.type === 'OfferedItem' && e.physical_outcome.item_id === c.meal_id);
  const ate = bowl.some(e => e.physical_outcome?.type === 'OfferedItem' && e.physical_outcome.decision === 'Consume');
  const nodes = Object.values(traveler?.mind_graph.nodes ?? {});
  const hunger = nodes.find(node => node.schema_id === c.hunger_schema_id)?.value;
  const sawExample = w.example?.observer_ids.includes(c.traveler_id);
  const liveExample = sawExample && nodes.some(node => node.schema_id === 'it:concept/shared-help' && node.active &&
    node.observation?.emitter_id === c.helper_id && node.created_at === w.example?.tick &&
    (node.ttl == null || world.tick < node.created_at + node.ttl));
  const rest = episodes.filter(e => e.action_schema_id === 'it:concept/rest-at-camp' && e.physical_outcome?.type === 'Choice' && e.choice_arrival?.posture === 'sitting');
  const name = (id: string) => translateLabel(world.characters[id]?.label ?? id);
  const hint = !w.source ? (room === city ? 'wayside.inspect' : 'wayside.returnSource') : room === city ? 'wayside.leave' :
    room === c.wild_room ? (ate && w.exposure ? 'wayside.backToCamp' : 'wayside.cross') :
    !ate ? (bowl.length ? 'wayside.offerAgain' : 'wayside.supper') : !w.exposure ? 'wayside.missedTrack' :
    !sawExample ? 'wayside.demo' : !liveExample ? 'wayside.repeatDemo' : 'wayside.invite';
  const roles = [...(room === city ? [['friend', c.friend_id, c.traveler_id]] : []), ['traveler', c.traveler_id, null],
    ...(room === camp ? [['host-traveler', c.host_id, c.traveler_id], ['host-helper', c.host_id, c.helper_id]] : [])] as [string,string,string|null][];
  const n = (v: number) => v.toFixed(2);
  const record = <>
    {w.source && <Typography data-testid="wayside-source">{t('wayside.source', { tick: w.source.tick, before:n(w.source.before), after:n(w.source.after) })}</Typography>}
    {w.exposure && <Typography data-testid="wayside-exposure">{t('wayside.exposure', { start:w.exposure.first_tick, end:w.exposure.last_tick, before:n(w.exposure.before), after:n(w.exposure.after) })}</Typography>}
    {bowl.map(e => { const p = e.physical_outcome; return p?.type === 'OfferedItem' && <Typography key={e.executed_at} data-testid="wayside-meal">{t(p.decision === 'Consume' ? 'wayside.ate' : 'wayside.saved', { tick:e.executed_at, before:n(p.need_before), after:n(p.need_after), left:p.quantity_after })}</Typography>; })}
    {rest.map(e => <Typography key={e.executed_at} data-testid="wayside-rest">{t('wayside.rest', { tick:e.executed_at })}</Typography>)}
    {w.example && <Typography data-testid="wayside-example">{t('wayside.example', { tick:w.example.tick, helper:name(w.example.helper_id), observers:w.example.observer_ids.map(name).join(t('guild.separator')) || '—' })}</Typography>}
    {w.repair && <Typography data-testid="wayside-repair">{t('wayside.repair', { tick:w.repair.tick, name:name(w.repair.actor_id), invite:w.repair.invited_at, before:n(w.repair.participation_before), after:n(w.repair.participation_after), old:n(w.repair.meaning_edge_before), next:n(w.repair.meaning_edge_after) })}</Typography>}
    {!w.source && !w.exposure && !bowl.length && !rest.length && !w.example && !w.repair && <Typography>{t('wayside.blank')}</Typography>}
  </>;
  const paper = { '& p': { py:.55, fontSize:14, borderBottom:'1px dotted #beac90', lineHeight:1.55 } };
  if (closing) return <Box data-testid="wayside-outcome" sx={paper}>{record}</Box>;
  return <Box data-testid="wayside-note" sx={{p:.75,bgcolor:'#fff3d9',borderTop:'1px solid #c7ae8b','& button':{minHeight:44,minWidth:44,px:.55,lineHeight:1.2,fontSize:12,color:'#58412b',textTransform:'none'}}}>
    <Typography sx={{fontSize:12}}>{t(hint)}</Typography>
    {room === c.wild_room && hunger != null && <Typography sx={{fontSize:12}}>{t('wayside.hunger', {value:n(hunger)})}</Typography>}
    <Box sx={{display:'flex',flexWrap:'wrap'}}>{roles.map(([label,id,to]) => <Button key={label} data-testid={`wayside-${label}`} aria-pressed={actor === id && target === to}
      sx={{bgcolor:actor === id && target === to ? '#ead5af' : undefined}} onClick={() => {window.dispatchEvent(new Event('scene-cancel-walk')); if (target !== to) pickTarget(to); if (actor !== id) pickActor(id);}}>{t(`wayside.role.${label}`)}</Button>)}
      <Button data-testid="wayside-open-book" onClick={() => setOpen(true)}>{t('wayside.book')}</Button>
    </Box>
    {actor === c.traveler_id && <Box sx={{display:'flex',flexWrap:'wrap'}}>{['city', 'wilderness', 'camp'].filter(id => id !== room).map(id => <Button key={id} data-testid={`wayside-walk-${id}`} onClick={() => window.dispatchEvent(new CustomEvent('wayside-walk', {detail:id}))}>{t(`wayside.to.${id}`)}</Button>)}<Button data-testid="wayside-stop" onClick={() => window.dispatchEvent(new Event('scene-cancel-walk'))}>{t('wayside.stop')}</Button></Box>}
    <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="wayside-title" PaperProps={{sx:{bgcolor:'#fff7e7',color:'#563f2d',m:1.5}}}>
      <DialogTitle id="wayside-title">{t('wayside.book')}</DialogTitle><DialogContent sx={paper}>{record}</DialogContent>
      <DialogActions><Button sx={{minHeight:44}} onClick={() => setOpen(false)}>{t('app.close')}</Button></DialogActions>
    </Dialog>
  </Box>;
}
