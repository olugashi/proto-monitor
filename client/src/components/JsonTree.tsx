import { useState } from 'react';
import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';

interface Props {
  value: unknown;
  name?: string;
  depth?: number;
  defaultOpen?: boolean;
}

const INDENT = 14;

// Auto-expand shallow nodes, but never a node with this many children or more — a huge array (e.g.
// thousands of values) auto-opening was freezing the whole app. Big nodes start collapsed.
const AUTO_OPEN_MAX = 100;
// When a node IS opened, render at most this many children at first; the rest are revealed on demand
// so opening a giant array never mounts tens of thousands of rows at once.
const CHILD_PAGE = 100;
const CHILD_STEP = 400;

function childCount(value: object): number {
  return Array.isArray(value) ? value.length : Object.keys(value).length;
}

/** Build the [key, value] pairs for the first `limit` children only (avoids materializing huge arrays). */
function entriesUpTo(value: object, limit: number): (readonly [string, unknown])[] {
  if (Array.isArray(value)) {
    const n = Math.min(value.length, limit);
    const out: (readonly [string, unknown])[] = new Array(n);
    for (let i = 0; i < n; i++) out[i] = [String(i), value[i]] as const;
    return out;
  }
  return Object.entries(value as Record<string, unknown>).slice(0, limit);
}

export function JsonTree({ value, name, depth = 0, defaultOpen = true }: Props) {
  const COLORS = useTheme().palette.syntax;

  const isObject = value !== null && typeof value === 'object';
  const count = isObject ? childCount(value as object) : 0;

  // Large nodes stay collapsed even when shallow, so a giant message doesn't render everything at once.
  const [open, setOpen] = useState(depth < 3 && defaultOpen && count <= AUTO_OPEN_MAX);
  const [limit, setLimit] = useState(CHILD_PAGE);

  const pad = { pl: `${depth * INDENT}px` };

  if (!isObject) {
    return (
      <Box sx={{ whiteSpace: 'pre', ...pad }}>
        {name !== undefined && <Box component="span" sx={{ color: COLORS.key }}>{name}: </Box>}
        <Primitive value={value} />
      </Box>
    );
  }

  const openBrace = Array.isArray(value) ? '[' : '{';
  const closeBrace = Array.isArray(value) ? ']' : '}';
  const shown = open ? entriesUpTo(value as object, limit) : [];
  const remaining = count - shown.length;

  return (
    <Box>
      <Box sx={{ whiteSpace: 'pre', ...pad }}>
        <Box component="span" sx={{ cursor: 'pointer', color: COLORS.punct }} onClick={() => setOpen((o) => !o)}>
          {open ? '▾' : '▸'}{' '}
        </Box>
        {name !== undefined && <Box component="span" sx={{ color: COLORS.key }}>{name}: </Box>}
        <Box component="span" sx={{ color: COLORS.punct }}>{openBrace}</Box>
        {!open && (
          <Box component="span" sx={{ color: COLORS.null }}> {count} … {closeBrace}</Box>
        )}
      </Box>
      {open && (
        <>
          {shown.map(([k, v]) => (
            <JsonTree key={k} name={k} value={v} depth={depth + 1} />
          ))}
          {remaining > 0 && (
            <Box
              onClick={() => setLimit((l) => l + CHILD_STEP)}
              title="Render more items"
              sx={{
                whiteSpace: 'pre',
                cursor: 'pointer',
                color: COLORS.null,
                pl: `${(depth + 1) * INDENT}px`,
                '&:hover': { textDecoration: 'underline' },
              }}
            >
              … {remaining} more (show {Math.min(remaining, CHILD_STEP)})
            </Box>
          )}
          <Box sx={{ whiteSpace: 'pre', ...pad }}>
            <Box component="span" sx={{ color: COLORS.punct }}>{closeBrace}</Box>
          </Box>
        </>
      )}
    </Box>
  );
}

function Primitive({ value }: { value: unknown }) {
  const COLORS = useTheme().palette.syntax;
  if (value === null) return <Box component="span" sx={{ color: COLORS.null }}>null</Box>;
  switch (typeof value) {
    case 'string':
      return <Box component="span" sx={{ color: COLORS.string }}>"{value}"</Box>;
    case 'number':
      return <Box component="span" sx={{ color: COLORS.number }}>{String(value)}</Box>;
    case 'boolean':
      return <Box component="span" sx={{ color: COLORS.bool }}>{String(value)}</Box>;
    default:
      return <Box component="span">{String(value)}</Box>;
  }
}
