import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import { setIndex } from '../path';

interface Props {
  path: string; // e.g. "batch.trays[3].name"
  onChange: (path: string) => void;
  /** Renders the text between the indices, e.g. to highlight a search result. */
  renderText?: (text: string) => React.ReactNode;
}

/** A field path whose array indices can be edited in place. */
export function IndexedPath({ path, onChange, renderText = (t) => t }: Props) {
  // "a[3].b[0]" → "a[", "3", "].b[", "0", "]": the odd parts are the indices.
  const parts = path.split(/(?<=\[)(\d+)(?=\])/);
  return (
    <span>
      {parts.map((part, i) =>
        i % 2 ? (
          <IndexInput key={i} value={Number(part)} onChange={(v) => onChange(setIndex(path, (i - 1) / 2, v))} />
        ) : (
          <span key={i}>{renderText(part)}</span>
        ),
      )}
    </span>
  );
}

function IndexInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  // Applied when the user is done, so that typing 12 does not first select element 1.
  const apply = (next: string) => {
    if (next === '') setText(String(value));
    else if (Number(next) !== value) onChange(Number(next));
  };

  return (
    <Box
      component="input"
      value={text}
      inputMode="numeric"
      aria-label="Array index"
      title="Index of the array element. Type a number, or use the up and down keys."
      onFocus={(e: React.FocusEvent<HTMLInputElement>) => e.target.select()}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setText(e.target.value.replace(/\D/g, '').slice(0, 6))}
      onBlur={() => apply(text)}
      onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
        e.stopPropagation(); // a chip would be deleted by Backspace
        if (e.key === 'Enter') apply(text);
        const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
        if (step) {
          e.preventDefault();
          apply(String(Math.max(0, Number(text) + step)));
        }
      }}
      sx={{
        width: `${Math.max(2, text.length) + 1}ch`,
        p: 0,
        mx: '1px',
        textAlign: 'center',
        font: 'inherit',
        color: 'inherit',
        bgcolor: 'transparent',
        border: 1,
        borderColor: 'currentColor',
        borderRadius: '3px',
      }}
    />
  );
}
