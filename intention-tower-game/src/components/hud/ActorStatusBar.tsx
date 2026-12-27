import { useState } from 'react';
import { Box, Button, Dialog, IconButton, LinearProgress, Tab, Tabs, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PersonIcon from '@mui/icons-material/Person';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { useGameState } from '../../store/useGameState';
import { resolveCharacterSprite, useModAssets } from '../../store/useModAssets';
import { CharacterGraph } from '../overlay/MindGraphOverlay';

type Props = {
  itemsVisible: boolean;
  onItemsVisible: (visible: boolean) => void;
  onClose: () => void;
};

export function ActorStatusBar({ itemsVisible, onItemsVisible, onClose }: Props) {
  const { t } = useTranslation();
  const world = useGameState(s => s.worldState);
  const actorId = useGameState(s => s.selectedActorId);
  const actor = actorId && world?.characters[actorId];
  const manifest = useModAssets(s => s.manifest);
  const outfit = useModAssets(s => actorId ? s.selectedOutfits[actorId] : undefined);
  const changeOutfit = useModAssets(s => s.setCharacterOutfit);
  const [tab, setTab] = useState<'outfit' | 'items' | 'graph'>('outfit');
  const [full, setFull] = useState(false);
  if (!actor || !world) return null;

  const name = translateLabel(actor.label);
  const doll = resolveCharacterSprite(manifest, actor.id, outfit)?.paperDoll;
  const items = Object.values(world.items).filter(item => item.owner_id === actor.id);
  const resources = Object.values(actor.mind_graph.nodes).filter(node => node.prior_instinct?.is_resource);
  const panel = (
    <Box data-testid="actor-panel" data-tutorial="actor-panel" sx={{
      display: 'flex', flexDirection: 'column', boxSizing: 'border-box', pointerEvents: 'auto',
      overflow: 'hidden', bgcolor: '#fff9e9', color: '#593b27', '& button': { minHeight: 44 },
      ...(full ? { height: '100%' } : {
        position: 'absolute', top: 124, right: 8, zIndex: 22, width: 'min(374px, 100% - 16px)',
        maxHeight: 'min(58dvh, 100dvh - 202px)', borderRadius: '20px', border: '2px solid #bd925d',
        boxShadow: '0 3px #a67343, 0 10px 26px #6a3f2030',
        '@media (max-height: 540px)': { top: 65, maxHeight: 'calc(100dvh - 140px)' },
      }),
    }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: .5, px: 1, py: .5, background: 'linear-gradient(115deg, #d1edcd, #fff1b9)' }}>
        <PersonIcon sx={{ bgcolor: '#457558', color: '#fff9d9', borderRadius: '50%', p: .5, fontSize: 34 }} />
        <Typography noWrap sx={{ fontWeight: 850, flex: 1 }}>{name}</Typography>
        <IconButton data-testid="actor-fullscreen" aria-label={t(full ? 'hud.exitFullscreen' : 'hud.fullscreen')}
          onClick={() => setFull(!full)} sx={{ width: 44, color: 'inherit' }}>
          {full ? <FullscreenExitIcon /> : <FullscreenIcon />}
        </IconButton>
        <IconButton aria-label={t('app.close')} onClick={onClose} sx={{ width: 44, color: 'inherit' }}><CloseIcon /></IconButton>
      </Box>
      <Tabs value={tab} onChange={(_, next) => setTab(next)} variant="fullWidth" aria-label={name}
        sx={{ minHeight: 44, flexShrink: 0, borderBottom: '1px solid #ecdab6',
          '& .MuiTab-root': { minWidth: 0, px: .25, py: .5, textTransform: 'none', color: '#785b40', fontWeight: 750, fontSize: 13 },
          '& .Mui-selected': { bgcolor: '#ffefc6', color: '#754626' }, '& .MuiTabs-indicator': { bgcolor: '#d58a39', height: 3 } }}>
        <Tab value="outfit" data-testid="scene-wardrobe" label={t('scene.wardrobe')} />
        <Tab value="items" data-testid="actor-items" label={t('hud.items')} />
        <Tab value="graph" data-testid="mode-graph" data-tutorial="graph-tab" label={t('hud.graph')} />
      </Tabs>
      <Box role="tabpanel" sx={{ overflow: 'auto', flex: '1 1 auto', overscrollBehavior: 'contain', height: tab === 'graph' ? 430 : 'auto' }}>
        {tab === 'graph' && <CharacterGraph character={actor} levelId={world.level_id} />}
        {tab !== 'graph' && <Box sx={{ p: 1.5, maxWidth: 700, mx: 'auto' }}>
          {tab === 'outfit' && <Box data-testid="scene-outfits" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(126px, 1fr))', gap: 1 }}>
            {!doll?.availableOutfits.length && <Typography variant="body2">{t('hud.noOutfits')}</Typography>}
            {doll?.availableOutfits.map(id => {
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

  return full ? (
    <Dialog open fullScreen aria-label={name} onClose={() => setFull(false)}
      onKeyDown={event => event.stopPropagation()}>{panel}</Dialog>
  ) : panel;
}
