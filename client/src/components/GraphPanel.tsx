import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Select from '@mui/material/Select';
import MenuItem from '@mui/material/MenuItem';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputBase from '@mui/material/InputBase';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import { useMonitor } from '../store';
import type { GraphStyle } from '../store';
import { api } from '../api';
import { computeGraph } from '../graphData';
import { parseFilter } from '../filterExpr';
import { leafPaths } from '../path';
import { IoGraph } from './IoGraph';
import { FilterInput } from './FilterInput';
import { TypeCombo } from './TypeCombo';
import { Panel } from './ui';

// Field paths per message type for filter autocomplete, from the latest decoded sample. Module-level
// so it survives re-renders; an entry (even empty) means "already fetched", so we don't refetch.
const pathCache = new Map<string, string[]>();

const INTERVALS = [0.5, 1, 2, 5, 10];
const WINDOWS = [60, 120, 180, 300, 600];
const X_TICKS = [0, 1, 2, 5, 10, 15, 30, 60, 120, 300]; // 0 = auto
const STYLES: GraphStyle[] = ['line', 'bar', 'dots'];
const Y_SCALES = [0, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]; // 0 = auto

const labelSx = { fontSize: 11, color: 'text.secondary' } as const;
const selectSx = {
  fontSize: 12,
  '& .MuiSelect-select': { py: '2px', pl: 1, pr: '26px !important' },
  '& .MuiSelect-icon': { right: 2 },
} as const;

// Column widths for the series table (header + rows share these via flex).
const col = {
  en: { flex: '0 0 20px', display: 'inline-flex' },
  name: { flex: '1 1 90px', minWidth: 60 },
  type: { flex: '1 1 160px', minWidth: 90 },
  filter: { flex: '2 1 200px', minWidth: 120, display: 'flex' },
  color: { flex: '0 0 34px', display: 'inline-flex' },
  style: { flex: '0 0 84px' },
  del: { flex: '0 0 24px', display: 'inline-flex', justifyContent: 'flex-end' },
} as const;

/**
 * System-wide IO graph. The chart sits on top; its configuration and
 * the per-series list live directly beneath it. Each series is a message type (or "All") with an
 * optional field filter — the same type can appear multiple times with different filters.
 */
export function GraphPanel() {
  const series = useMonitor((s) => s.graphSeries);
  const intervalSec = useMonitor((s) => s.graphIntervalSec);
  const windowSec = useMonitor((s) => s.graphWindowSec);
  const xTickSec = useMonitor((s) => s.graphXTickSec);
  const yUnit = useMonitor((s) => s.graphYUnit);
  const yMax = useMonitor((s) => s.graphYMax);
  const logScale = useMonitor((s) => s.graphLogScale);
  const catalog = useMonitor((s) => s.catalog);

  const addSeries = useMonitor((s) => s.addSeries);
  const updateSeries = useMonitor((s) => s.updateSeries);
  const removeSeries = useMonitor((s) => s.removeSeries);
  const setInterval_ = useMonitor((s) => s.setGraphIntervalSec);
  const setWindow = useMonitor((s) => s.setGraphWindowSec);
  const setXTick = useMonitor((s) => s.setGraphXTickSec);
  const setYUnit = useMonitor((s) => s.setGraphYUnit);
  const setYMax = useMonitor((s) => s.setGraphYMax);
  const setLogScale = useMonitor((s) => s.setGraphLogScale);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const model = useMemo(() => {
    const st = useMonitor.getState(); // read the live sample buffers without subscribing to them
    return computeGraph({
      now,
      intervalSec,
      windowSec,
      yUnit,
      series,
      tickSamples: st.tickSamples,
      msgSamples: st.msgSamples,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, series, intervalSec, windowSec, yUnit]);

  const typeOptions = useMemo(() => Object.keys(catalog).sort(), [catalog]);

  // Fetch field paths (for filter autocomplete) for every type used by a series, once each.
  const [pathsTick, setPathsTick] = useState(0);
  useEffect(() => {
    const types = [...new Set(series.map((s) => s.msgType).filter((t): t is string => !!t))];
    let cancelled = false;
    for (const t of types) {
      if (pathCache.has(t)) continue;
      pathCache.set(t, []); // reserve so we don't fetch this type again while in flight
      api
        .latest(t)
        .then((env) => {
          pathCache.set(t, env?.json != null ? leafPaths(env.json) : []);
          if (!cancelled) setPathsTick((x) => x + 1);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [series]);

  // Prefer a live decoded sample (freshest) when present, else the fetched paths. Read live envelopes
  // via getState() rather than subscribing — otherwise this heavy config panel would re-render on
  // every decoded message. The ~1s `now` timer already re-renders us, refreshing these paths.
  const pathsFor = (msgType: string | null): string[] => {
    if (!msgType) return [];
    const live = useMonitor.getState().liveEnvelopes[msgType]?.json;
    if (live != null) return leafPaths(live);
    void pathsTick; // re-read cache after fetches complete
    return pathCache.get(msgType) ?? [];
  };

  return (
    <Panel>
      <Box sx={{ flex: '1 1 auto', minHeight: 80, px: 1, pt: 0.75, pb: 0.25 }}>
        <IoGraph model={model} yUnit={yUnit} yMax={yMax} xTickSec={xTickSec} logScale={logScale} />
      </Box>

      <Box
        sx={{
          flex: '0 0 auto',
          maxHeight: '45%',
          overflow: 'auto',
          borderTop: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        {/* Global graph config */}
        <Stack
          direction="row"
          alignItems="center"
          flexWrap="wrap"
          sx={{ gap: 1.75, px: 1.25, py: 0.75, borderBottom: 1, borderColor: 'divider' }}
        >
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Typography sx={labelSx}>Interval</Typography>
            <Select value={intervalSec} onChange={(e) => setInterval_(Number(e.target.value))} sx={selectSx}>
              {INTERVALS.map((v) => (
                <MenuItem key={v} value={v} sx={{ fontSize: 12 }}>{v} s</MenuItem>
              ))}
            </Select>
          </Stack>
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Typography sx={labelSx}>Window</Typography>
            <Select value={windowSec} onChange={(e) => setWindow(Number(e.target.value))} sx={selectSx}>
              {WINDOWS.map((v) => (
                <MenuItem key={v} value={v} sx={{ fontSize: 12 }}>{v} s</MenuItem>
              ))}
            </Select>
          </Stack>
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Typography sx={labelSx}>X ticks</Typography>
            <Select value={xTickSec} onChange={(e) => setXTick(Number(e.target.value))} sx={selectSx}>
              {X_TICKS.map((v) => (
                <MenuItem key={v} value={v} sx={{ fontSize: 12 }}>{v === 0 ? 'Auto' : `${v} s`}</MenuItem>
              ))}
            </Select>
          </Stack>
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Typography sx={labelSx}>Y unit</Typography>
            <Select
              value={yUnit}
              onChange={(e) => setYUnit(e.target.value as 'packets' | 'bytes')}
              sx={selectSx}
            >
              <MenuItem value="packets" sx={{ fontSize: 12 }}>Packets/interval</MenuItem>
              <MenuItem value="bytes" sx={{ fontSize: 12 }}>Bytes/interval</MenuItem>
            </Select>
          </Stack>
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Typography sx={labelSx}>Scale</Typography>
            <Select value={yMax} onChange={(e) => setYMax(Number(e.target.value))} sx={selectSx}>
              {Y_SCALES.map((v) => (
                <MenuItem key={v} value={v} sx={{ fontSize: 12 }}>{v === 0 ? 'Auto' : v}</MenuItem>
              ))}
            </Select>
          </Stack>
          <FormControlLabel
            sx={{ m: 0, '& .MuiFormControlLabel-label': labelSx }}
            control={
              <Checkbox
                size="small"
                checked={logScale}
                onChange={(e) => setLogScale(e.target.checked)}
                sx={{ p: 0.5 }}
              />
            }
            label="Log scale"
          />
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={addSeries}
            title="Add a graph"
            sx={{ ml: 'auto', textTransform: 'none', py: 0.25 }}
          >
            Add graph
          </Button>
        </Stack>

        {/* Series table */}
        <Box sx={{ fontSize: 12 }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              px: 1.25,
              py: 0.5,
              color: 'text.secondary',
              textTransform: 'uppercase',
              fontSize: 10,
              letterSpacing: '.5px',
              borderBottom: 1,
              borderColor: 'divider',
              position: 'sticky',
              top: 0,
              bgcolor: 'background.paper',
              zIndex: 1,
            }}
          >
            <Box sx={col.en} />
            <Box sx={col.name}>Name</Box>
            <Box sx={col.type}>Message type</Box>
            <Box sx={col.filter}>Filter</Box>
            <Box sx={col.color}>Color</Box>
            <Box sx={col.style}>Style</Box>
            <Box sx={col.del} />
          </Box>

          {series.map((s) => {
            const parsed = s.filter.trim() ? parseFilter(s.filter) : null;
            const filterState = parsed ? (parsed.ok ? 'valid' : 'invalid') : null;
            const needsType = !!s.filter.trim() && !s.msgType;
            const paths = pathsFor(s.msgType);
            return (
              <Box
                key={s.id}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  px: 1.25,
                  py: 0.5,
                  borderBottom: 1,
                  borderColor: 'divider',
                  opacity: s.enabled ? 1 : 0.5,
                }}
              >
                <Box sx={col.en}>
                  <Checkbox
                    size="small"
                    checked={s.enabled}
                    onChange={(e) => updateSeries(s.id, { enabled: e.target.checked })}
                    sx={{ p: 0 }}
                  />
                </Box>
                <Box sx={col.name}>
                  <InputBase
                    value={s.name}
                    onChange={(e) => updateSeries(s.id, { name: e.target.value })}
                    fullWidth
                    sx={cellSx}
                  />
                </Box>
                <Box sx={col.type}>
                  <TypeCombo
                    value={s.msgType ?? ''}
                    options={typeOptions}
                    onChange={(v) => updateSeries(s.id, { msgType: v || null })}
                  />
                </Box>
                <Box sx={col.filter}>
                  <FilterInput
                    grow
                    mono
                    state={filterState}
                    placeholder={needsType ? 'select a type to filter' : 'e.g. temperature > 180'}
                    value={s.filter}
                    onChange={(v) => updateSeries(s.id, { filter: v })}
                    paths={paths}
                    title={
                      parsed && !parsed.ok
                        ? parsed.error
                        : 'Field filter (requires a concrete type). Operators: == != > < >= <= ~= · && || ! ( ) · arrays: field[index]'
                    }
                  />
                </Box>
                <Box sx={col.color}>
                  <Box
                    component="input"
                    type="color"
                    value={s.color}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      updateSeries(s.id, { color: e.target.value })
                    }
                    title="Series color"
                    sx={{
                      width: 28,
                      height: 22,
                      p: 0,
                      border: 1,
                      borderColor: 'divider',
                      borderRadius: 1,
                      bgcolor: 'action.hover',
                      cursor: 'pointer',
                    }}
                  />
                </Box>
                <Box sx={col.style}>
                  <Select
                    value={s.style}
                    onChange={(e) => updateSeries(s.id, { style: e.target.value as GraphStyle })}
                    fullWidth
                    sx={selectSx}
                  >
                    {STYLES.map((st) => (
                      <MenuItem key={st} value={st} sx={{ fontSize: 12 }}>{st}</MenuItem>
                    ))}
                  </Select>
                </Box>
                <Box sx={col.del}>
                  <IconButton onClick={() => removeSeries(s.id)} title="Remove graph" sx={{ p: 0.25 }}>
                    <CloseIcon sx={{ fontSize: 15 }} />
                  </IconButton>
                </Box>
              </Box>
            );
          })}

          {series.length === 0 && (
            <Typography sx={{ color: 'text.secondary', p: 1.5, fontStyle: 'italic' }}>
              No graphs. Click “Add graph”.
            </Typography>
          )}
        </Box>
      </Box>
    </Panel>
  );
}

const cellSx = {
  width: '100%',
  bgcolor: 'action.hover',
  borderRadius: 1,
  border: 1,
  borderColor: 'divider',
  px: 0.75,
  py: '2px',
  fontSize: 12,
  '&.Mui-focused': { borderColor: 'primary.main' },
} as const;
