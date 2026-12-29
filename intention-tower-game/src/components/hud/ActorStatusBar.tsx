import { useEffect, useState } from 'react';
import { Box, Button, IconButton, LinearProgress, Tab, Tabs, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HubIcon from '@mui/icons-material/Hub';
import BackpackIcon from '@mui/icons-material/Backpack';
import CheckroomIcon from '@mui/icons-material/Checkroom';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { useGameState } from '../../store/useGameState';
import { useCharacterArt } from '../../store/useModAssets';
import { waveUniform } from '../scene/waveWardrobe';
import { CharacterGraph } from '../overlay/MindGraphOverlay';

type Props = {
  itemsVisible: boolean;
  onItemsVisible: (visible: boolean) => void;
  onClose: () => void;
};

export function ActorStatusBar(props: Props) {
  const actorId = useGameState(s => s.inspectedCharacterId);
  const [full, setFull] = useState(false);
  return <ActorPanel key={actorId} {...props} full={full} setFull={setFull} />;
}

function ActorPanel({ itemsVisible, onItemsVisible, onClose, full, setFull }: Props & {
  full: boolean;
  setFull: (full: boolean) => void;
}) {
  const { t } = useTranslation();
  const world = useGameState(s => s.worldState);
  const actorId = useGameState(s => s.inspectedCharacterId);
  const selectedActorId = useGameState(s => s.selectedActorId);
  const selectActor = useGameState(s => s.selectActor);
  const actor = actorId && world?.characters[actorId];
  const { spriteFor, changeOutfit } = useCharacterArt(world);
  const [tab, setTab] = useState<'outfit' | 'items' | 'graph'>('graph');
  useEffect(() => {
    if (!full) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setFull(false); }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [full]);
  if (!actor || !world) return null;

  const name = translateLabel(actor.label);
  const canControl = actor.id !== selectedActorId && !world.scene?.confined_characters?.[actor.id];
  const doll = spriteFor(actor.id)?.paperDoll;
  const uniform = waveUniform(world, actor.id);
  const items = Object.values(world.items).filter(item => item.owner_id === actor.id);
  const resources = Object.values(actor.mind_graph.nodes).filter(node => node.prior_instinct?.is_resource);
  return (
    <Box data-testid="actor-panel" data-tutorial="actor-panel" data-character={actor.id}
      role={full ? 'dialog' : 'region'} aria-label={name} sx={{
      position: 'absolute', gridRow: '1 / 2', gridColumn: '1 / 2',
      display: 'flex', flexDirection: 'column', boxSizing: 'border-box', pointerEvents: 'auto',
      overflow: 'hidden', bgcolor: '#fff9e9', color: '#593b27', '& button': { minHeight: 44 },
      ...(full ? { inset: 0, zIndex: 30 } : {
        top: 124, right: 8, bottom: 12, zIndex: 22, width: 'clamp(328px, 34vw, 512px)',
        maxHeight: 610, borderRadius: '20px', border: '2px solid #bd925d',
        boxShadow: '0 3px #a67343, 0 10px 26px #6a3f2030',
        '@media (max-height: 540px)': { top: 62, bottom: 3 },
        '@media (max-width: 740px)': { top: 66, width: 'calc(100% - 16px)', maxHeight: 'clamp(250px, 56dvh - 148px, 380px)' },
      }),
    }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: .5, px: 1, py: .5, background: 'linear-gradient(115deg, #d1edcd, #fff1b9)',
        '@media (max-height: 440px)': { py: 0 } }}>
        {canControl ? <Button data-testid="actor-control" onClick={() => { selectActor(actor.id); onClose(); }}
          sx={{ flex: 1, minWidth: 44, px: .5, textTransform: 'none', color: '#205840', bgcolor: '#fff9ea' }}>
          <Typography component="span" noWrap sx={{ fontWeight: 850, fontSize: 14 }}>{t('hud.control', { name })}</Typography>
        </Button> : <Typography noWrap sx={{ fontWeight: 850, flex: 1, pl: .5 }}>{name}</Typography>}
        <Tabs value={tab} onChange={(_, next) => setTab(next)} aria-label={name}
          sx={{ minHeight: 44, flexShrink: 0,
            '& .MuiTab-root': { minWidth: 44, minHeight: 44, p: 1, borderRadius: 3, color: '#765538' },
            '& .Mui-selected': { bgcolor: '#fff9ea', color: '#255c50' }, '& .MuiTabs-indicator': { display: 'none' } }}>
          <Tab value="graph" data-testid="mode-graph" data-tutorial="graph-tab" aria-label={t('hud.graph')} title={t('hud.graph')} icon={<HubIcon />} />
          <Tab value="items" data-testid="actor-items" aria-label={t('hud.items')} title={t('hud.items')} icon={<BackpackIcon />} />
          {doll && <Tab value="outfit" data-testid="scene-wardrobe" aria-label={t('scene.wardrobe')} title={t('scene.wardrobe')} icon={<CheckroomIcon />} />}
        </Tabs>
        <IconButton data-testid="actor-fullscreen" aria-label={t(full ? 'hud.exitFullscreen' : 'hud.fullscreen')}
          onClick={() => setFull(!full)} sx={{ width: 44, color: 'inherit' }}>
          {full ? <FullscreenExitIcon /> : <FullscreenIcon />}
        </IconButton>
        <IconButton aria-label={t('app.close')} onClick={onClose} sx={{ width: 44, color: 'inherit' }}><CloseIcon /></IconButton>
      </Box>
      <Box role="tabpanel" sx={{ overflow: 'auto', flex: 1, minHeight: 0, overscrollBehavior: 'contain' }}>
        {tab === 'graph' && <CharacterGraph character={actor} levelId={world.level_id} compact={!full} />}
        {tab !== 'graph' && <Box sx={{ p: 1.5, maxWidth: 700, mx: 'auto' }}>
          {tab === 'outfit' && <Box data-testid="scene-outfits" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(126px, 1fr))', gap: 1 }}>
            {!doll?.availableOutfits.length && <Typography variant="body2">{t('hud.noOutfits')}</Typography>}
            {uniform && <Typography variant="body2">{t('scene.outfit.uniformActive')}</Typography>}
            {!uniform && doll?.availableOutfits.map(id => {
              const active = doll.outfitId === id;
              return <Button key={id} data-testid={`scene-outfit-${id}`} aria-pressed={active}
                onClick={() => changeOutfit(actor.id, id)} startIcon={active && <CheckCircleIcon />}
                sx={{ borderRadius: '14px', textTransform: 'none', fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere',
                  color: active ? '#285c42' : '#755532', bgcolor: active ? '#d1efcd' : '#fff0ca', border: '1px solid #d9be8d' }}>
                {t(`scene.outfit.${id}`, { defaultValue: id })}
              </Button>;
            })}
          </Box>}
          {tab === 'items' && <>
            <Button fullWidth data-testid="scene-toggle-items" aria-pressed={itemsVisible}
              onClick={() => onItemsVisible(!itemsVisible)} sx={{ borderRadius: '14px', bgcolor: '#ffdf90', color: '#654225', fontWeight: 750 }}>
              {t(itemsVisible ? 'scene.hideItems' : 'scene.showItems')}
            </Button>
            <Box sx={{ mt: 1 }}>
              {items.length === 0 && <Typography variant="body2">{t('hud.noItems')}</Typography>}
              {items.map(item => <Typography key={item.id} sx={{ py: .5, fontSize: 14 }}>◆ {translateLabel(item.label)}</Typography>)}
            </Box>
          </>}
          {resources.map(node => {
            const label = translateLabel(node.label);
            const value = Math.max(0, Math.min(100, Math.round(node.value * 100)));
            return <Box key={node.instance_id} sx={{ mt: 1 }}>
              <Typography sx={{ fontSize: 12, mb: .5 }}>{label} · {value}%</Typography>
              <LinearProgress aria-label={label} variant="determinate" value={value}
                sx={{ height: 7, borderRadius: 4, bgcolor: '#eadabd', '& .MuiLinearProgress-bar': { bgcolor: '#63a47a' } }} />
            </Box>;
          })}
        </Box>}
      </Box>
    </Box>
  );

}
