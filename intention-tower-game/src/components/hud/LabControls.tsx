import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { useTranslation } from 'react-i18next';
import { translateLabel } from '../../i18n';
import { labDog } from '../../store/pavlov';
import { useGameState } from '../../store/useGameState';

const dogs = [{ id: 'dog', letter: 'A' }, { id: 'control-dog', letter: 'B' }] as const;
const actions = [
  { id: 'ring-bell', fill: '#ffd2be', ink: '#963523', rim: '#d77d59' },
  { id: 'feed', fill: '#deefa4', ink: '#3d5d24', rim: '#92ae51' },
  { id: 'ring-slow-metronome', fill: '#cbeafa', ink: '#1e5779', rim: '#69a9cc' },
  { id: 'probe-both', fill: '#e9dcff', ink: '#614082', rim: '#ad87ca' },
] as const;

export function LabControls({ onInspect }: { onInspect: () => void }) {
  const { t } = useTranslation();
  const world = useGameState(s => s.worldState);
  const commands = useGameState(s => s.availableCommands);
  const actor = useGameState(s => s.selectedActorId);
  const target = useGameState(s => s.selectedTargetId);
  const selectTarget = useGameState(s => s.selectTarget);
  const toggleCommand = useGameState(s => s.toggleCommand);
  if (world?.level_id !== 'pavlov') return null;

  const selected = dogs.find(dog => dog.id === target);
  const ended = world.progress.status !== 'InProgress';
  const room = world.character_rooms?.pavlov;
  const away = room ? room !== 'lab' : commands.length === 0;
  const pending = world.pending_commands.filter(item => item.actor_id === actor);

  return <Box data-testid="dialogue-hud" data-expanded="true" sx={{
    pointerEvents: 'auto', bgcolor: '#fff4d5', color: '#593b26', borderTop: '2px solid #c58f53',
    boxShadow: '0 -3px 12px #69441c24', fontVariantNumeric: 'tabular-nums',
    '& button': {
      minWidth: 0, minHeight: 44, lineHeight: 1.18, borderRadius: '13px', borderWidth: 1, borderStyle: 'solid',
      fontWeight: 750, whiteSpace: 'nowrap', touchAction: 'manipulation',
      '&:focus-visible': { outline: '3px solid #2f6371', outlineOffset: 1 },
      '&:active': { transform: 'translateY(1px)' }, '&:hover': { filter: 'brightness(1.04)' },
      '&:disabled': { opacity: .6 },
    },
  }}>
    <Box sx={{ mx: 'auto', maxWidth: 920, px: '6px', py: '5px', display: 'grid', gap: '5px', fontSize: 13 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(74px, 20%) repeat(2, minmax(0, 1fr))', gap: '4px' }}>
        <Box sx={{ display: 'grid', alignContent: 'center', textAlign: 'center', fontWeight: 850, lineHeight: 1.4 }}>
          <span>{actor && world.characters[actor] ? translateLabel(world.characters[actor].label) : t('world.none')}</span>
          <span style={{ color: '#925225' }}>{t('lab.bench')} → {selected?.letter ?? '?'}</span>
        </Box>
        {dogs.map(({ id, letter }) => {
          const dog = labDog(world, id);
          const active = target === id;
          const weight = t('lab.weight', { weight: dog.weight.toFixed(2) });
          const reaction = t(dog.salivating ? 'lab.salivating' : dog.heard ? 'lab.heard' : 'lab.quiet');
          const queued = pending.filter(item => item.target_id === id && actions.some(a => a.id === item.command_id && a.id !== 'probe-both'));
          return <ButtonBase key={id} data-testid={`lab-target-${id}`} aria-pressed={active} disabled={ended}
            title={`${letter} ${t(`lab.${id}`)} · ${weight} · ${t('lab.pairs', { count: dog.paired })} · ${reaction}`}
            onClick={() => { selectTarget(id); onInspect(); }}
            sx={{ height: 44, gap: '4px', bgcolor: active ? '#ffdf7c' : '#fffdf5',
              color: '#52351f', borderColor: active ? '#ae651e' : '#d5ba8c',
              boxShadow: active ? 'inset 0 0 0 1px #ae651e, 0 2px #be8840' : '0 2px #d7ba8b' }}>
            <Box component="span" sx={{ width: 24, height: 24, borderRadius: '50%', display: 'grid', placeItems: 'center',
              bgcolor: active ? '#854116' : '#ede2c7', color: active ? '#fff' : '#725331', fontSize: 15 }}>{letter}</Box>
            <Box component="span" sx={{ display: 'grid', gap: '2px', fontSize: 'clamp(12px, 1.7vw, 14px)' }}>
              <span>{t(`lab.${id}`)} {weight}</span>
              {queued.length > 0 ? (
                <span style={{ color: '#854116' }}>
                  <HourglassEmptyIcon titleAccess={t('command.queued')} sx={{ fontSize: 14, verticalAlign: 'middle' }} />
                  {t(`lab.action.${queued[0].command_id}`)}
                  {queued.length > 1 && ` +${queued.length - 1}`}
                </span>
              ) : (
                <span style={{ color: dog.salivating ? '#a02d20' : dog.heard ? '#166678' : '#725a41' }}>{reaction}</span>
              )}
            </Box>
          </ButtonBase>;
        })}
      </Box>
      {ended || away ? (
        <Box role="status" sx={{ height: 44, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 750 }}>
          {t(ended ? 'lab.ended' : 'lab.return')}
        </Box>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) minmax(0, 1.36fr)', gap: '4px' }}>
          {actions.map(action => {
            const cmd = commands.find(item => item.command_id === action.id);
            const both = action.id === 'probe-both';
            const targetId = cmd?.targeting === 'NoTarget' ? null : target;
            const queued = cmd && pending.some(item => item.command_id === cmd.command_id && item.target_id === targetId);
            const label = t(`lab.action.${action.id}`);
            const scope = both ? t('lab.noFood') : selected ? `→ ${selected.letter}` : t('lab.choose');
            return <ButtonBase key={action.id} data-testid={`command-${action.id}`}
              disabled={!cmd || actor !== 'pavlov' || (!both && !selected)}
              aria-pressed={!!queued} aria-keyshortcuts={cmd?.hotkey ?? undefined}
              onClick={() => { if (cmd) void toggleCommand(cmd.command_id); }}
              sx={{ height: 44, flexDirection: 'column', gap: '2px', bgcolor: action.fill, color: action.ink,
                borderColor: action.rim, boxShadow: `0 2px ${action.rim}${queued ? `, inset 0 0 0 2px ${action.ink}` : ''}`,
                ...(both && { ml: '5px', '&::before': { content: '""', position: 'absolute', left: -6, height: 32, borderLeft: '2px dashed #bf9d72' } }),
              }}>
              <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: '3px', fontSize: 'clamp(12px, 1.8vw, 15px)' }}>
                {cmd?.hotkey && <Box component="span" sx={{ minWidth: 16, height: 16, borderRadius: '6px', fontSize: 12,
                  display: 'grid', placeItems: 'center', bgcolor: action.ink, color: '#fff' }}>{cmd.hotkey}</Box>}
                {label}
              </Box>
              <Box component="span" sx={{ display: 'flex', alignItems: 'center', fontSize: 12, gap: '2px' }}>
                {queued && <HourglassEmptyIcon titleAccess={t('command.queued')} sx={{ fontSize: 14 }} />}
                {scope}
              </Box>
            </ButtonBase>;
          })}
        </Box>
      )}
    </Box>
  </Box>;
}
