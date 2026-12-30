import { useEffect, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { api } from '../api';
import type { AboutInfo } from '../types';
import { monoFont } from '../theme';

interface Props {
  open: boolean;
  onClose: () => void;
}

const rowSx = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'baseline',
  gap: 2,
  py: 0.5,
} as const;

/** About dialog: app (client) version + the ICD version the server is decoding against. */
export function AboutDialog({ open, onClose }: Props) {
  const [about, setAbout] = useState<AboutInfo | null>(null);
  const [error, setError] = useState(false);

  // Fetch the server's ICD version when the dialog opens (refresh each open — the server, and thus
  // the loaded ICD, may have been restarted since last time).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(false);
    api
      .about()
      .then((info) => {
        if (!cancelled) setAbout(info);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const icd = about?.icdVersion
    ? `${about.icdName ? `${about.icdName} ` : ''}${about.icdVersion}`
    : error
      ? 'unavailable'
      : about
        ? 'not loaded'
        : '…';

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>Proto Monitor</DialogTitle>
      <DialogContent>
        <Typography sx={{ color: 'text.secondary', fontSize: 13, mb: 1.5 }}>
          Live monitor for RabbitMQ messages in Protocol Buffers format — catalog, IO graph, per-type log flows and
          message inspection.
        </Typography>
        <Box sx={{ borderTop: 1, borderColor: 'divider', pt: 1 }}>
          <Box sx={rowSx}>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>App version</Typography>
            <Typography sx={{ fontFamily: monoFont, fontSize: 13 }}>v{__APP_VERSION__}</Typography>
          </Box>
          <Box sx={rowSx}>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>ICD version</Typography>
            <Typography
              sx={{ fontFamily: monoFont, fontSize: 13, color: error ? 'error.main' : 'text.primary' }}
            >
              {icd}
            </Typography>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
