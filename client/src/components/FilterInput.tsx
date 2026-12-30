import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import InputBase from '@mui/material/InputBase';
import { alpha } from '@mui/material/styles';
import { suggestPaths } from '../path';
import { monoFont } from '../theme';

// Characters that make up a field-path token (keys, dots, and [index] array accessors).
const TOKEN_CHAR = /[\w.[\]]/;

interface Props {
  value: string;
  onChange: (v: string) => void;
  paths: string[]; // candidate field paths from the selected message structure
  placeholder?: string;
  title?: string;
  /** Validation border color: green when valid, red when invalid, default otherwise. */
  state?: 'valid' | 'invalid' | null;
  /** Use the monospace font in the field. */
  mono?: boolean;
  /** Grow to fill the row (flex: 1) vs. take the full width of a cell. */
  grow?: boolean;
}

function Match({ path, token }: { path: string; token: string }) {
  const q = token.trim();
  if (!q) return <>{path}</>;
  const idx = path.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return <>{path}</>;
  return (
    <>
      {path.slice(0, idx)}
      <Box component="mark" sx={{ bgcolor: 'rgba(255,221,87,.35)', color: 'text.primary', borderRadius: '2px' }}>
        {path.slice(idx, idx + q.length)}
      </Box>
      {path.slice(idx + q.length)}
    </>
  );
}

/**
 * A filter text input with field-path autocomplete. As you type a field-path token it suggests
 * matching paths from the selected message's structure; accepting one replaces just that token,
 * leaving the rest of the expression (operators, values, && / ||) intact.
 */
export function FilterInput({ value, onChange, paths, placeholder, title, state, mono, grow }: Props) {
  const ref = useRef<HTMLInputElement | null>(null);
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hi, setHi] = useState(0);

  const tokenStart = useMemo(() => {
    let i = Math.min(caret, value.length);
    while (i > 0 && TOKEN_CHAR.test(value[i - 1])) i--;
    return i;
  }, [caret, value]);
  // The token continues after the caret, for example while the index in "trays[0].name" is edited.
  const tokenEnd = useMemo(() => {
    let i = Math.min(caret, value.length);
    while (i < value.length && TOKEN_CHAR.test(value[i])) i++;
    return i;
  }, [caret, value]);
  const token = value.slice(tokenStart, tokenEnd);

  const suggestions = useMemo(() => suggestPaths(paths, token), [paths, token]);

  const open = focused && suggestions.length > 0;
  const hiClamped = Math.min(hi, Math.max(0, suggestions.length - 1));

  // Position the dropdown as a fixed portal so it is never clipped by a scrolling/overflow ancestor
  // (the graph config and LOG config rows both scroll). Track the input's viewport rect.
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setPos({ left: r.left, top: r.bottom + 2, width: r.width });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, value]);

  const sync = () => setCaret(ref.current?.selectionStart ?? value.length);

  const accept = (path: string) => {
    const next = value.slice(0, tokenStart) + path + value.slice(tokenEnd);
    const nextPos = tokenStart + path.length;
    onChange(next);
    setCaret(nextPos); // synchronous, so the next render computes the token from the completed path
    requestAnimationFrame(() => {
      const el = ref.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHi((h) => (h + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => (h - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      accept(suggestions[hiClamped]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setFocused(false);
    }
  };

  const borderColor =
    state === 'valid' ? 'success.main' : state === 'invalid' ? 'error.main' : 'divider';

  return (
    <Box sx={{ position: 'relative', minWidth: 0, ...(grow ? { flex: '1 1 auto' } : { width: '100%' }) }}>
      <InputBase
        inputRef={ref}
        value={value}
        placeholder={placeholder}
        title={title}
        spellCheck={false}
        fullWidth
        sx={{
          px: 1,
          py: '2px',
          fontSize: 12,
          fontFamily: mono ? monoFont : undefined,
          bgcolor: 'action.hover',
          borderRadius: 1,
          border: 1,
          borderColor,
          '&.Mui-focused': { borderColor: state ? borderColor : 'primary.main' },
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setHi(0);
        }}
        onKeyDown={onKeyDown}
        onKeyUp={sync}
        onClick={sync}
        onFocus={() => {
          setFocused(true);
          sync();
        }}
        onBlur={() => window.setTimeout(() => setFocused(false), 120)}
      />
      {open &&
        pos &&
        createPortal(
          <Paper
            elevation={8}
            sx={{
              position: 'fixed',
              left: pos.left,
              top: pos.top,
              minWidth: pos.width,
              maxWidth: 460,
              maxHeight: 240,
              overflow: 'auto',
              zIndex: 1300,
            }}
          >
            {suggestions.map((p, i) => (
              <Box
                key={p}
                onMouseDown={(e) => {
                  e.preventDefault();
                  accept(p);
                }}
                onMouseEnter={() => setHi(i)}
                sx={{
                  px: 1.25,
                  py: '3px',
                  fontFamily: monoFont,
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  color: i === hiClamped ? 'primary.contrastText' : 'text.primary',
                  bgcolor: i === hiClamped ? (t) => alpha(t.palette.primary.main, 0.35) : 'transparent',
                }}
              >
                <Match path={p} token={token} />
              </Box>
            ))}
          </Paper>,
          document.body,
        )}
    </Box>
  );
}
