import { useMemo } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

interface Props {
  value: string; // '' = All packets
  options: string[]; // concrete message type names
  onChange: (v: string) => void;
}

const ALL_LABEL = 'All packets';

/**
 * A searchable message-type picker built on MUI Autocomplete. `''` is a first-class option meaning
 * "All packets"; typing narrows the ~100+ concrete types. Clearing is disabled so the value always
 * resolves to a concrete type or "All".
 */
export function TypeCombo({ value, options, onChange }: Props) {
  const opts = useMemo(() => ['', ...options], [options]);

  return (
    <Autocomplete
      value={value}
      options={opts}
      disableClearable
      openOnFocus
      size="small"
      getOptionLabel={(o) => o || ALL_LABEL}
      onChange={(_, v) => onChange(v ?? '')}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder={ALL_LABEL}
          title={value || ALL_LABEL}
          inputProps={{ ...params.inputProps, style: { fontSize: 12, padding: '0 4px' } }}
        />
      )}
      sx={{
        '& .MuiOutlinedInput-root': { py: '1px', pl: 0.5 },
        '& .MuiAutocomplete-endAdornment': { right: 4 },
      }}
      slotProps={{ listbox: { sx: { fontSize: 12 } } }}
    />
  );
}
