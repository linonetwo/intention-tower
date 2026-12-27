import PanToolRoundedIcon from '@mui/icons-material/PanToolRounded';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { inventorySlots, isAtLab } from '../../store/inventory';
import { gameStore, useGameState } from '../../store/useGameState';

const propsPath = '/mods/gpt-image-2-pack/sideview/props/';

export function LabControls() {
  const { t } = useTranslation();
  const world = useGameState(s => s.worldState);
  const actor = useGameState(s => s.selectedActorId);
  if (world?.level_id !== 'pavlov' || !actor) return null;

  const slots = inventorySlots(world, actor);
  const held = world.left_hand[actor];
  const occupied = !!held;
  const hand = t(held ? `inventory.${held}` : 'inventory.emptyHand');
  const hint = t(!isAtLab(world, actor) ? 'lab.return' : occupied ? 'inventory.useHint' : 'inventory.inspectHint');
  const ended = world.progress.status !== 'InProgress';

  return <Box sx={{ flex: '1 1 198px', minWidth: 0, containerType: 'inline-size' }}>
    <Box sx={{
      display: 'flex', alignItems: 'center', gap: '4px', width: 'fit-content', mx: 'auto',
      '@container (min-width: 239px)': { gap: '5px' },
      p: '4px', borderRadius: '20px', border: '1px solid #bd8246',
      background: 'linear-gradient(#fffdf0, #ffe7ae)', color: '#67431f',
      boxShadow: 'inset 0 1px 0 white, 0 3px #aa703d, 0 6px 14px #67431935',
      pointerEvents: 'auto', userSelect: 'none',
      '& button': {
        height: 44, minWidth: 44, borderRadius: '14px', touchAction: 'manipulation',
        '&:focus-visible': { outline: '3px solid #146c72', outlineOffset: 1 },
        '&:active': { transform: 'translateY(1px)' },
        '@media (hover: hover)': { '&:hover': { filter: 'brightness(1.06)' } },
      },
    }}>
      <ButtonBase data-testid="inventory-hand" disabled={ended || !occupied}
        aria-label={`${t('inventory.leftHand')} · ${hand} · ${occupied ? t('inventory.unequip') : hint}`}
        title={occupied ? t('inventory.unequip') : hint}
        onClick={() => void gameStore.getState().equipItem(null)}
        sx={{
          gap: '4px', width: 44, lineHeight: 1.2, fontWeight: 850,
          '@container (min-width: 228px)': { width: 74 },
          bgcolor: occupied ? '#c9f1d5' : '#ffda84', color: occupied ? '#175d49' : '#794519',
          boxShadow: 'inset 0 -2px 0 #92501b26, inset 0 1px 0 #ffffffad',
        }}>
        <PanToolRoundedIcon sx={{ fontSize: 22, transform: 'scaleX(-1) rotate(12deg)' }} />
        <Box component="span" aria-live="polite" sx={{
          display: 'none', gap: '1px', fontSize: 13, '@container (min-width: 228px)': { display: 'grid' },
        }}>
          <Box component="span" sx={{ fontSize: 11, fontWeight: 700 }}>{t('inventory.leftHand')}</Box>
          {hand}
        </Box>
      </ButtonBase>
      {slots.map((item, index) => {
        const active = occupied && item?.id === held;
        const label = item ? translateLabel(item.label) : t('inventory.emptySlot');
        const action = t(active ? 'inventory.unequip' : 'inventory.equip');
        return <ButtonBase key={index} disabled={!item || ended} aria-keyshortcuts={String(index + 1)}
          data-testid={item && `inventory-${item.id}`} aria-pressed={active}
          aria-label={`${index + 1} · ${label}${item ? ` · ${action}` : ''}`}
          title={item ? `${label} · ${action}` : label}
          onClick={() => { if (item) void gameStore.getState().equipItem(active ? null : item.id); }}
          sx={{
            width: 44, position: 'relative', top: active ? -2 : 0,
            '@container (min-width: 239px)': { width: 46 },
            background: active ? 'linear-gradient(#fffcc9, #ffdf73)' : item ? '#fffaf0' : '#ecd4a6',
            boxShadow: active
              ? 'inset 0 0 0 3px #218367, inset 0 0 0 5px #fff9cf'
              : 'inset 0 2px 3px #8b542b45, inset 0 0 0 1px #b079404d, 0 1px #fff9e6',
          }}>
          {item && <img src={`${propsPath}lab-${item.id}.png`} draggable={false} alt=""
            style={{ width: 36, height: 36, objectFit: 'contain', filter: 'drop-shadow(0 2px 1px #57351445)' }} />}
          <Box component="span" aria-hidden sx={{
            position: 'absolute', top: -1, left: -1, display: 'grid', placeItems: 'center',
            width: 16, height: 16, fontSize: 11, fontWeight: 900, lineHeight: 1, borderRadius: '50%',
            bgcolor: active ? '#176e58' : item ? '#855331' : '#ffeabe', color: item ? 'white' : '#855331',
          }}>{index + 1}</Box>
        </ButtonBase>;
      })}
      <Box component="span" sx={{
        display: 'none', maxWidth: 96, px: '3px', textAlign: 'center',
        fontSize: 12, lineHeight: 1.3, fontWeight: 700, textWrap: 'balance',
        '@media (min-width: 768px)': { '@container (min-width: 348px)': { display: 'block' } },
      }}>{hint}</Box>
    </Box>
  </Box>;
}
