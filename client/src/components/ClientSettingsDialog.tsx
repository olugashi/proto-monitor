import { useEffect, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { api } from '../api';
import type { AboutInfo } from '../types';
import { monoFont } from '../theme';

interface Props {
  open: boolean;
  onClose: () => void;
}

type Phase = 'idle' | 'uploading' | 'restarting' | 'error';

const rowSx = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'baseline',
  gap: 2,
  py: 0.5,
} as const;

// After the server stores the ICD it restarts. Give it a moment to go down, then poll /health until it
// is back and reload the whole app so the new catalog/schema/hub are re-bootstrapped.
const RESTART_INITIAL_DELAY_MS = 1500;
const RESTART_POLL_INTERVAL_MS = 1000;
const RESTART_MAX_WAIT_MS = 60000;

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Client settings: shows the loaded ICD and lets the user replace it by uploading its NuGet package. */
export function ClientSettingsDialog({ open, onClose }: Props) {
  const [about, setAbout] = useState<AboutInfo | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Refresh the currently-loaded ICD each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api
      .about()
      .then((info) => {
        if (!cancelled) setAbout(info);
      })
      .catch(() => {
        if (!cancelled) setAbout(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const busy = phase === 'uploading' || phase === 'restarting';

  const handleClose = () => {
    if (busy) return; // don't let the user close mid-restart
    setFile(null);
    setError(null);
    setPhase('idle');
    onClose();
  };

  const pickFile = () => inputRef.current?.click();

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setFile(e.target.files?.[0] ?? null);
  };

  const waitForServer = async () => {
    await delay(RESTART_INITIAL_DELAY_MS);
    const deadline = Date.now() + RESTART_MAX_WAIT_MS;
    while (Date.now() < deadline) {
      if (await api.health()) {
        window.location.reload();
        return;
      }
      await delay(RESTART_POLL_INTERVAL_MS);
    }
    setPhase('error');
    setError('Server did not come back after restart. Reload the page manually once it is up.');
  };

  const upload = async () => {
    if (!file) return;
    setError(null);
    setPhase('uploading');
    try {
      await api.uploadIcd(file);
      setPhase('restarting');
      await waitForServer();
    } catch (e) {
      setPhase('error');
      setError(e instanceof Error ? e.message : 'Upload failed.');
    }
  };

  const icd = about?.icdVersion
    ? `${about.icdName ? `${about.icdName} ` : ''}${about.icdVersion}`
    : about
      ? 'not loaded'
      : '…';

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>Settings</DialogTitle>
      <DialogContent>
        <Box sx={{ borderBottom: 1, borderColor: 'divider', pb: 1, mb: 1.5 }}>
          <Box sx={rowSx}>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Loaded ICD</Typography>
            <Typography sx={{ fontFamily: monoFont, fontSize: 13 }}>{icd}</Typography>
          </Box>
        </Box>

        <Typography sx={{ fontSize: 13, fontWeight: 600, mb: 0.5 }}>Replace ICD</Typography>
        <Typography sx={{ color: 'text.secondary', fontSize: 12, mb: 1.5 }}>
          Upload the NuGet package (.nupkg) of an ICD. The server checks it, restarts, and comes back decoding
          against the new ICD.
        </Typography>

        <input
          ref={inputRef}
          type="file"
          accept=".nupkg"
          hidden
          onChange={onFileChange}
        />
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<UploadFileIcon />}
            onClick={pickFile}
            disabled={busy}
            sx={{ textTransform: 'none' }}
          >
            Choose .nupkg
          </Button>
          <Typography
            sx={{ fontFamily: monoFont, fontSize: 12, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {file?.name ?? 'no file selected'}
          </Typography>
        </Box>

        {phase === 'restarting' && (
          <Alert severity="info" icon={<CircularProgress size={16} />} sx={{ mt: 1 }}>
            ICD uploaded — server is restarting. This page reloads automatically when it is back…
          </Alert>
        )}
        {phase === 'error' && error && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={busy} sx={{ textTransform: 'none' }}>
          Close
        </Button>
        <Button
          onClick={upload}
          disabled={!file || busy}
          variant="contained"
          startIcon={phase === 'uploading' ? <CircularProgress size={16} color="inherit" /> : undefined}
          sx={{ textTransform: 'none' }}
        >
          {phase === 'uploading' ? 'Uploading…' : 'Load ICD'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
