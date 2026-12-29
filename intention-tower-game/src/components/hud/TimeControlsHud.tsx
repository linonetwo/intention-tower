import React, { useEffect, useState } from 'react';
import { Box, Typography, IconButton, Button, Drawer, ToggleButtonGroup, ToggleButton, Tooltip, Divider, Popover, useMediaQuery } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import CloseIcon from '@mui/icons-material/Close';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import PersonIcon from '@mui/icons-material/Person';
import HistoryIcon from '@mui/icons-material/History';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useGameState } from '../../store/useGameState';
import { previewLevel } from '../../studio/preview';
import { allLevels } from '../../data/levels/allLevels';
import { translateLabel } from '../../i18n';
import { SaveManager } from '../panels/SaveManager';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useModAssets } from '../../store/useModAssets';
import { EconomyHud } from './EconomyHud';
import { MiniMapHud } from './MiniMapHud';

export type HudPanel = 'actor' | 'log' | null;
type Props = {
  panel: HudPanel;
  onPanel: (panel: HudPanel) => void;
  hints: boolean;
  onHints: (enabled: boolean) => void;
};

export const TimeControlsHud: React.FC<Props> = ({ panel, onPanel, hints, onHints }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const layout = useResponsiveLayout();
  const actorId = useGameState(s => s.selectedActorId);
  const world = useGameState(s => s.worldState);
  const compact = useMediaQuery('(max-width: 639px)');
  const [moreAnchor, setMoreAnchor] = useState<HTMLButtonElement | null>(null);
  const levelId = useGameState(s => s.currentLevelId);
  const setSpeed = useGameState(s => s.setTimeSpeed);
  const stepTick = useGameState(s => s.stepTick);
  const autoStep = useGameState(s => s.autoStepOnCommand);
  const setAutoStep = useGameState(s => s.setAutoStepOnCommand);
  const mode = useGameState(s => s.uiMode);
  const setMode = useGameState(s => s.setUiMode);
  const reset = useGameState(s => s.reset);
  const reload = useModAssets(s => s.reload);
  const loading = useModAssets(s => s.loading);
  const [menu, setMenu] = useState(false);
  const [save, setSave] = useState(false);
  const [stepping, setStepping] = useState(false);
  // Loading another experiment or changing modes outside the notebook must
  // return focus to the stage rather than leave its modal backdrop in place.
  useEffect(() => { setMenu(false); }, [levelId, mode]);
  useEffect(() => { setMoreAnchor(null); }, [compact, levelId, mode]);
  const paused = world?.paused ?? true;
  const speed = world?.time_speed || 1;
  const switches = [
    { id: 'actor', label: t('hud.actor'), icon: <PersonIcon />, active: panel === 'actor', toggle: () => onPanel(panel === 'actor' ? null : 'actor') },
    { id: 'log', label: t('game.mobileTab.log'), icon: <HistoryIcon />, active: panel === 'log', toggle: () => onPanel(panel === 'log' ? null : 'log') },
    { id: 'hints', label: t('hud.hints'), icon: <LightbulbIcon />, active: hints, toggle: () => onHints(!hints) },
  ];
  const level = allLevels.find(l => l.id === levelId);
  const handleStep = async () => { if (stepping) return; setStepping(true); try { await stepTick(); } finally { setStepping(false); } };
  const cycleSpeed = () => setSpeed(speed % 4 + 1);
  const autoStepButton = (
    <Button fullWidth variant={autoStep ? 'contained' : 'outlined'} data-testid="auto-step-command"
      aria-pressed={autoStep} onClick={() => setAutoStep(!autoStep)}>{t('game.autoStep')}</Button>
  );
  return <>
    <Box data-testid="game-topbar" sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 60, px: 1, display: 'flex', alignItems: 'center', gap: .75, bgcolor: '#f4ead5', color: '#513b29', borderBottom: '3px solid #bd9768', boxShadow: '0 3px 12px #6c4e2520', pointerEvents: 'auto', zIndex: 20, '& button': { minWidth: 44, minHeight: 44 } }}>
      <IconButton data-testid="experiment-menu-open" aria-label={t('game.notebook')} onClick={() => setMenu(true)} sx={{ bgcolor: '#e9dabc', borderRadius: 2 }}><MenuIcon /></IconButton>
      <Typography noWrap sx={{ flex: 1, pl: .5, fontWeight: 800, fontSize: layout.isMobile ? 14 : 17 }}>
        {level ? translateLabel(level.name) : t('game.unknownLevel')}
      </Typography>
      <Typography sx={{
        px: 1.5, py: .75, borderRadius: '18px', fontSize: 13, fontWeight: 750, fontVariantNumeric: 'tabular-nums',
        bgcolor: paused ? '#fff7dc' : '#d9efc8', border: '1px solid #d9bb88', color: '#654a2e',
      }}>{t('game.tick', { tick: world?.tick ?? 0 })}</Typography>
    </Box>
    <Box data-testid="game-dock" sx={{
      position: 'absolute', bottom: 'calc(5px + env(safe-area-inset-bottom))', right: 'max(6px, env(safe-area-inset-right))',
      display: 'flex', alignItems: 'center', p: '4px', gap: '2px', pointerEvents: 'auto', zIndex: 21,
      border: '1px solid #c79960', borderRadius: '20px', background: 'linear-gradient(#fffdf0, #f9e6bc)',
      boxShadow: '0 3px #ad7c49, 0 6px 14px #67431935',
      '& button': { width: 44, height: 44, minWidth: 44, color: '#735130', borderRadius: '15px' },
      '& button[aria-pressed=true]': { bgcolor: '#cae9d2', color: '#205840', boxShadow: 'inset 0 -2px #91c59d' },
    }}>
      <Box data-tutorial="time-controls" sx={{ display: 'flex', alignItems: 'center' }}>
        <Tooltip title={paused ? t('game.resume') : t('game.pause')}>
          <IconButton data-testid="pause-time" aria-label={paused ? t('game.resume') : t('game.pause')}
            onClick={() => setSpeed(paused ? speed : 0)} sx={{ bgcolor: '#ffd478' }}>
            {paused ? <PlayArrowIcon /> : <PauseIcon />}
          </IconButton>
        </Tooltip>
        <Tooltip title={t('game.stepTick')}><span data-testid="step-button" style={{ display: 'flex' }}>
          <IconButton data-testid="step-tick" data-tutorial="step-button" aria-label={t('game.stepTick')}
            disabled={!paused || stepping} onClick={handleStep}><SkipNextIcon /></IconButton>
        </span></Tooltip>
        {!compact && <Tooltip title={t('game.timeSpeed')}>
          <Button aria-label={`${t('game.timeSpeed')} ${speed}×`} onClick={cycleSpeed}
            sx={{ fontWeight: 900, fontSize: 16 }}>{speed}×</Button>
        </Tooltip>}
      </Box>
      {compact ? (
        <IconButton data-testid="dock-more" aria-label={t('menu.settings')} aria-expanded={!!moreAnchor}
          onClick={event => setMoreAnchor(event.currentTarget)}
          sx={{ bgcolor: panel || moreAnchor ? '#cae9d2' : '#f2dfbe' }}>
          <MoreHorizRoundedIcon />
        </IconButton>
      ) : <>
        <Divider orientation="vertical" flexItem sx={{ my: 1, borderColor: '#dcb981' }} />
        {switches.map(({ id, label, active, toggle, icon }) => (
          <Tooltip key={id} title={label}><span>
            <IconButton data-testid={`toggle-${id}`} data-tutorial={`${id}-toggle`} aria-label={label}
              aria-pressed={active} disabled={id === 'actor' && !actorId} onClick={toggle}>{icon}</IconButton>
          </span></Tooltip>
        ))}
      </>}
    </Box>
    {compact && <Popover open={!!moreAnchor} anchorEl={moreAnchor} onClose={() => setMoreAnchor(null)}
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      slotProps={{ paper: { sx: {
        mt: '-10px', p: '7px', width: 288, borderRadius: '20px', border: '1px solid #c79960',
        background: 'linear-gradient(#fffdf0, #f9e6bc)', boxShadow: '0 3px #ad7c49, 0 6px 16px #67431945',
        '& button': { minHeight: 44, minWidth: 0, p: '4px', borderRadius: '13px', fontWeight: 750, textTransform: 'none' },
      } } }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '5px', mb: '6px' }}>
        {switches.map(({ id, label, active, toggle, icon }) => (
          <Button key={id} data-testid={`toggle-${id}`} data-tutorial={`${id}-toggle`}
            disabled={id === 'actor' && !actorId} aria-pressed={active}
            onClick={() => { setMoreAnchor(null); toggle(); }}
            sx={{ flexDirection: 'column', bgcolor: active ? '#cae9d2' : '#f7e9ca', color: active ? '#205840' : '#735130' }}>
            {icon}{label}
          </Button>
        ))}
      </Box>
      <Box sx={{ display: 'grid', gap: '5px' }}>
        <Button onClick={cycleSpeed} sx={{ bgcolor: '#ffda84', color: '#704019' }}>{t('game.timeSpeed')} {speed}×</Button>
        {autoStepButton}
      </Box>
    </Popover>}
    <Drawer data-testid="experiment-menu" anchor="right" open={menu} onClose={() => setMenu(false)} slotProps={{ paper: { sx: { width: 'min(360px, 92vw)', p: 2.5, bgcolor: '#f4ead5', color: '#513b29', '& button': { minHeight: 44, minWidth: 44 } } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}><Typography variant="h6" sx={{ flex: 1, fontWeight: 800 }}>{t('game.notebook')}</Typography><IconButton data-testid="experiment-menu-close" aria-label={t('app.close')} onClick={() => setMenu(false)}><CloseIcon /></IconButton></Box>
      <EconomyHud />
      <MiniMapHud />
      <Typography sx={{ mb: 1 }}>{t('game.experimentMode')}</Typography>
      <ToggleButtonGroup fullWidth exclusive value={mode} sx={{ mb: 2 }}>{(['observe', 'micro'] as const).map(value => <ToggleButton key={value} value={value} data-testid={`mode-${value}`} onClick={() => { setMode(value); setMenu(false); }}>{t(`mode.${value}`)}</ToggleButton>)}</ToggleButtonGroup>
      <Box sx={{ mb: 2 }}>{autoStepButton}</Box>
      <Divider sx={{ my: 1 }} />
      {!previewLevel && <Button fullWidth data-testid="save-menu-open" onClick={() => { setMenu(false); setSave(true); }}>{t('save.title')}</Button>}
      <Button fullWidth disabled={loading} data-testid="reload-mods-btn" onClick={() => void reload()}>{t('game.reloadMods')}</Button>
      {!previewLevel && <Button fullWidth onClick={() => { setMenu(false); navigate('/settings'); }}>{t('settings.title')}</Button>}
      <Divider sx={{ my: 1 }} />
      <Button fullWidth onClick={() => { reset(); navigate('/'); }}>{t(previewLevel ? 'menu.returnStudio' : 'game.backToMenu')}</Button>
    </Drawer>
    <SaveManager open={save} onClose={() => setSave(false)} />
  </>;
};
