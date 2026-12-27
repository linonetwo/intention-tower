import CloseIcon from '@mui/icons-material/Close';
import HistoryIcon from '@mui/icons-material/History';
import { Box, IconButton, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useGameState } from '../../store/useGameState';
import { presentEvent } from './eventPresentation';

export function EventStrip({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const events = useGameState(s => s.recentEvents);
  const world = useGameState(s => s.worldState);
  const entries = events.filter(event => !('TickCompleted' in event));
  return (
    <Box data-testid="event-log" sx={{
      position: 'absolute', right: 8, bottom: 'calc(70px + env(safe-area-inset-bottom))', zIndex: 22,
      display: 'flex', flexDirection: 'column', width: 'min(400px, 100% - 16px)', maxHeight: 'min(50dvh, 440px)',
      bgcolor: '#fffae9', border: '2px solid #cdab77', borderRadius: '18px', overflow: 'hidden',
      boxShadow: '0 6px 24px #53321935', pointerEvents: 'auto',
    }}>
      <Box sx={{ bgcolor: '#ffe7ad', display: 'flex', gap: 1, pl: 2, alignItems: 'center' }}>
        <HistoryIcon />
        <Typography sx={{ flex: 1, fontWeight: 800 }}>{t('game.mobileTab.log')}</Typography>
        <IconButton aria-label={t('app.close')} onClick={onClose} sx={{ width: 44, height: 44 }}><CloseIcon /></IconButton>
      </Box>
      <Box role="log" sx={{ overflowY: 'auto', overscrollBehavior: 'contain', px: 2, py: 1 }}>
        {!entries.length && <Typography variant="body2">{t('event.empty')}</Typography>}
        {entries.map((event, index) => {
          const item = presentEvent(event, world);
          return <Typography key={index} sx={{ py: .75, fontSize: 13, overflowWrap: 'anywhere', borderBottom: '1px dashed #eadbbd' }}>
            <span style={{ color: item.color }}>{item.icon}</span> {item.text}
          </Typography>;
        })}
      </Box>
    </Box>
  );
}
