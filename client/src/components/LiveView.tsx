import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { useMonitor } from '../store';
import { monoFont } from '../theme';
import { JsonTree } from './JsonTree';
import { Empty } from './ui';

/**
 * Live message content: the decoded JSON of the selected type, with a Live/Pinned toggle.
 * Lives in the Inspector panel (right) as a tab alongside the ICD structure, so the operator
 * can flip between "what the message looks like" (ICD) and "what it actually carries now" (Live).
 */
export function LiveView() {
  const selectedType = useMonitor((s) => s.selectedType);
  const liveMode = useMonitor((s) => s.liveMode);
  const setLiveMode = useMonitor((s) => s.setLiveMode);
  const liveEnvelopes = useMonitor((s) => s.liveEnvelopes);
  const pinnedEnvelope = useMonitor((s) => s.pinnedEnvelope);

  if (!selectedType) {
    return <Empty>Select a message to see its live content.</Empty>;
  }

  const env = liveMode ? liveEnvelopes[selectedType] : pinnedEnvelope;

  return (
    <>
      {/* Controls + per-message meta — on the paper header bar. */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          px: 1.25,
          py: 0.5,
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <ToggleButtonGroup
          exclusive
          size="small"
          value={liveMode ? 'live' : 'pinned'}
          onChange={(_, v) => v && setLiveMode(v === 'live')}
          sx={{ '& .MuiToggleButton-root': { px: 1.25, py: 0.25, fontSize: 12, textTransform: 'none' } }}
        >
          <ToggleButton value="live">Live</ToggleButton>
          <ToggleButton value="pinned">Pinned</ToggleButton>
        </ToggleButtonGroup>
        {env && (
          <Typography
            sx={{ color: 'text.secondary', fontSize: 11, fontFamily: monoFont, ml: 'auto', flex: 'none' }}
          >
            seq #{env.seqNo} · {new Date(env.timestampUtc).toLocaleTimeString()} · {env.sizeBytes} B
          </Typography>
        )}
      </Box>

      {/* Title: the message name, styled like the ICD Structure header. Sits on the same background
          as the content below (background.default) and full width so it's never truncated. */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 1,
          px: 1.25,
          pt: 0.75,
          pb: 0.5,
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.default',
        }}
      >
        <Typography
          sx={{
            flex: 1,
            fontFamily: monoFont,
            fontSize: 13,
            color: 'warning.light',
            wordBreak: 'break-all',
          }}
        >
          {selectedType}
        </Typography>
        {env?.category && (
          <Typography sx={{ flex: 'none', fontSize: 11, color: 'text.secondary' }}>
            {env.category}
          </Typography>
        )}
      </Box>

      <Box sx={{ flex: 1, overflow: 'auto', p: 1.5, fontFamily: monoFont, fontSize: 12.5, lineHeight: 1.5 }}>
        {!env && <Typography sx={{ color: 'text.secondary' }}>Waiting for a message of this type…</Typography>}
        {env?.decodeError && (
          <Box>
            <Typography sx={{ color: 'error.main' }}>decode error: {env.decodeError}</Typography>
            {env.bodyHexPreview && (
              <Typography sx={{ color: 'text.secondary', mt: 1 }}>{env.bodyHexPreview}</Typography>
            )}
          </Box>
        )}
        {env?.json != null && <JsonTree value={env.json} defaultOpen />}
        {env && env.json == null && !env.decodeError && (
          <Typography sx={{ color: 'text.secondary' }}>
            metadata-only (not decoded){env.bodyHexPreview ? ` · ${env.bodyHexPreview}` : ''}
          </Typography>
        )}
      </Box>
    </>
  );
}
