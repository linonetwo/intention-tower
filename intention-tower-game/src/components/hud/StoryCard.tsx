import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import CloseRounded from '@mui/icons-material/CloseRounded';
import ArrowRightRounded from '@mui/icons-material/ArrowRightRounded';
import HourglassTopRounded from '@mui/icons-material/HourglassTopRounded';

type Props = {
  speaker: string;
  portrait?: string;
  line: string;
  choices: { id: string; label: string; pending?: boolean; onPick: () => void }[];
  onClose: () => void;
  closeLabel: string;
};

export function StoryCard({ speaker, portrait, line, choices, onClose, closeLabel }: Props) {
  return (
    <Box component="section" aria-label={speaker} data-testid="story-card" sx={{
      display: 'flex', flexDirection: 'column', minHeight: 0, maxHeight: '100%', width: '100%',
      boxSizing: 'border-box', pointerEvents: 'auto', overflow: 'hidden', color: '#55351f',
      background: 'radial-gradient(ellipse at top left, #fff0c5, transparent 60%), linear-gradient(#fffef7, #fff6e1)',
      border: '1px solid #cc985d', borderRadius: '20px',
      boxShadow: 'inset 0 2px #fffdf5, 0 3px #b9824c, 0 7px 18px #63391230',
      '& button': {
        minHeight: 44, minWidth: 44, touchAction: 'manipulation',
        '&:focus-visible': { outline: '3px solid #197466', outlineOffset: -3 },
      },
    }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', p: '6px 6px 0 12px' }}>
        <Avatar src={portrait} alt="" sx={{
          width: 44, height: 44, bgcolor: '#ffdc88', color: '#78421f', fontWeight: 850,
          boxShadow: '0 0 0 2px #fffdf4, 0 0 0 3px #d69750', '& img': { objectPosition: 'center top' },
        }}>{Array.from(speaker)[0]}</Avatar>
        <Box component="strong" title={speaker} sx={{
          flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          fontSize: 17, fontWeight: 850, color: '#84451e',
        }}>{speaker}</Box>
        <IconButton data-testid="story-close" aria-label={closeLabel} onClick={onClose}
          sx={{ color: '#785538', bgcolor: '#f6e7c9' }}><CloseRounded /></IconButton>
      </Box>
      <Box data-testid="dialogue-scroll-content" sx={{
        minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'thin',
        p: '8px 12px 12px', overflowWrap: 'anywhere',
      }}>
        <Box component="p" data-testid="story-line" aria-live="polite" sx={{
          m: 0, px: '2px', whiteSpace: 'pre-wrap', fontSize: 15, lineHeight: 1.55,
        }}>{line}</Box>
        {choices.length > 0 && <Box sx={{
          mt: '10px', display: 'grid', gap: '7px',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 176px), 1fr))',
        }}>
          {choices.map(({ id, label, pending, onPick }) => (
            <ButtonBase key={id} data-testid={id} aria-pressed={!!pending} onClick={onPick} sx={{
              justifyContent: 'flex-start', textAlign: 'left', gap: '4px', p: '7px 10px 7px 5px',
              borderRadius: '14px', fontSize: 14, fontWeight: 750, lineHeight: 1.35,
              border: `1px solid ${pending ? '#489d80' : '#e3ab56'}`,
              color: pending ? '#155b48' : '#693b1e',
              background: pending ? 'linear-gradient(#e2ffed, #b9eed5)' : 'linear-gradient(#fff9dc, #ffe3a5)',
              boxShadow: 'inset 0 1px #fff9, 0 2px #92511638',
              '&:active': { transform: 'translateY(1px)' },
              '@media (hover: hover)': { '&:hover': { borderColor: '#985423', filter: 'brightness(1.04)' } },
            }}>
              {pending ? <HourglassTopRounded sx={{ width: 24, fontSize: 18 }} /> : <ArrowRightRounded />}
              <span>{label}</span>
            </ButtonBase>
          ))}
        </Box>}
      </Box>
    </Box>
  );
}
