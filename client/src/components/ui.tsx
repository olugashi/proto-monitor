import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { PanelResizeHandle } from 'react-resizable-panels';

/**
 * Shared layout primitives for the panelised IDE-style shell, built on MUI. These replace the
 * hand-rolled `.panel` / `.panel-header` / `.resize-handle` CSS classes from the old theme.
 */

/** A full-height column: header (optional) on top, scrolling body filling the rest. */
export function Panel({ children, sx }: { children: ReactNode; sx?: object }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        minWidth: 0,
        bgcolor: 'background.default',
        overflow: 'hidden',
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}

/** Uppercase section header bar (uses the MUI tokens). */
export function PanelHeader({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        height: 35,
        flex: '0 0 auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        px: 1.25,
        bgcolor: 'background.paper',
        borderBottom: 1,
        borderColor: 'divider',
        textTransform: 'uppercase',
        fontSize: 11,
        letterSpacing: '.5px',
        color: 'text.secondary',
        userSelect: 'none',
      }}
    >
      {children}
    </Box>
  );
}

/** Scrolling body region of a Panel. */
export function PanelBody({ children, sx }: { children: ReactNode; sx?: object }) {
  return <Box sx={{ flex: 1, overflow: 'auto', minHeight: 0, ...sx }}>{children}</Box>;
}

/** Centered muted placeholder for empty states. */
export function Empty({ children }: { children: ReactNode }) {
  return (
    <Typography
      sx={{ color: 'text.secondary', p: 2.5, textAlign: 'center', fontStyle: 'italic', fontSize: 13 }}
    >
      {children}
    </Typography>
  );
}

/** A resize handle styled as a thin divider that highlights on hover/drag. */
export function ResizeHandle({ direction }: { direction: 'horizontal' | 'vertical' }) {
  const horizontal = direction === 'horizontal';
  return (
    <PanelResizeHandle>
      <Box
        sx={{
          width: horizontal ? '1px' : '100%',
          height: horizontal ? '100%' : '1px',
          bgcolor: 'divider',
          transition: 'background-color .15s',
          '&:hover': { bgcolor: 'primary.main' },
        }}
      />
    </PanelResizeHandle>
  );
}
