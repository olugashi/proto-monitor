import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Chip from '@mui/material/Chip';
import Badge from '@mui/material/Badge';
import IconButton from '@mui/material/IconButton';
import Popover from '@mui/material/Popover';
import TextField from '@mui/material/TextField';
import Checkbox from '@mui/material/Checkbox';
import Typography from '@mui/material/Typography';
import SettingsIcon from '@mui/icons-material/Settings';
import CloseIcon from '@mui/icons-material/Close';
import ClearAllIcon from '@mui/icons-material/ClearAll';
import { useMonitor } from '../store';
import type { MessageEnvelope } from '../types';
import { api } from '../api';
import { parseFilter } from '../filterExpr';
import { getByPath, leafPaths, shortPath } from '../path';
import { monoFont } from '../theme';
import { FilterInput } from './FilterInput';
import { IndexedPath } from './IndexedPath';
import { Panel, PanelHeader, PanelBody, Empty } from './ui';

// Stable empty references so an inactive tab / a tab with no chosen columns doesn't hand FlowRow a
// fresh [] every render (which would defeat memoization) or churn the useMemo dependencies.
const NO_COLS: string[] = [];
const NO_FLOW: MessageEnvelope[] = [];

function fmtVal(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'object') return Array.isArray(v) ? `[${(v as unknown[]).length}]` : '{…}';
  return String(v);
}

const flowCellSx = {
  fontFamily: monoFont,
  fontSize: 12,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

const flowRowSx = {
  display: 'flex',
  gap: 1.25,
  px: 1.25,
  py: 0.25,
  alignItems: 'baseline',
  cursor: 'pointer',
  borderLeft: 2,
  borderColor: 'transparent',
  '&:hover': { bgcolor: 'action.hover' },
} as const;

interface FlowRowProps {
  env: MessageEnvelope;
  columns: string[];
  onPick: (env: MessageEnvelope) => void;
}

/**
 * One LOG flow row. Memoized on (env, columns) with a STABLE key of env.seqNo in the parent, so a
 * new arriving message renders exactly one new row instead of remounting the whole (up to 500-row)
 * list. This is the single biggest LOG performance fix after the MUI migration.
 */
const FlowRow = memo(function FlowRow({ env, columns, onPick }: FlowRowProps) {
  return (
    // Pin on mousedown, not click: rows are newest-first and every incoming message prepends a row,
    // shifting everything down. A `click` only fires when mousedown and mouseup hit the SAME element,
    // so a message arriving mid-click cancels it ("clicked but nothing pinned"). mousedown fires
    // immediately on the pressed row, before any shift. Left button only, so right-click LOG menu and
    // text selection are unaffected.
    <Box
      onMouseDown={(e) => {
        if (e.button === 0) onPick(env);
      }}
      title="Show this message in the content viewer (pinned)"
      sx={flowRowSx}
    >
      <Box sx={{ ...flowCellSx, flex: 'none', width: 66, color: 'text.secondary' }}>#{env.seqNo}</Box>
      <Box sx={{ ...flowCellSx, flex: 'none', width: 96, color: 'success.light' }}>
        {new Date(env.timestampUtc).toLocaleTimeString()}
      </Box>
      <Box sx={{ ...flowCellSx, flex: 'none', width: 56, textAlign: 'right', color: 'text.secondary' }}>
        {env.sizeBytes} B
      </Box>
      {columns.length > 0 ? (
        columns.map((c) => {
          const v = fmtVal(getByPath(env.json, c));
          return (
            <Box key={c} sx={{ ...flowCellSx, flex: '1 1 0', minWidth: 60, color: 'warning.light' }} title={v}>
              {v}
            </Box>
          );
        })
      ) : (
        <Box sx={{ ...flowCellSx, flex: 1, color: env.decodeError ? 'error.main' : 'text.secondary' }}>
          {env.decodeError ? `err: ${env.decodeError}` : env.routingKey ?? env.msgType}
        </Box>
      )}
    </Box>
  );
});

export function LogTabs() {
  const logTabs = useMonitor((s) => s.logTabs);
  const activeTab = useMonitor((s) => s.activeTab);
  const setActiveTab = useMonitor((s) => s.setActiveTab);
  const closeLog = useMonitor((s) => s.closeLog);
  const clearLog = useMonitor((s) => s.clearLog);
  const flows = useMonitor((s) => s.flows);
  const seedFlow = useMonitor((s) => s.seedFlow);
  const selectType = useMonitor((s) => s.selectType);
  const pinEnvelope = useMonitor((s) => s.pinEnvelope);

  // Per-tab config: which field columns to show, and a text filter.
  const [columnsByTab, setColumnsByTab] = useState<Record<string, string[]>>({});
  const [filterByTab, setFilterByTab] = useState<Record<string, string>>({});
  const [pickerSearch, setPickerSearch] = useState('');
  // Array elements chosen in the picker: "trays[0].name" → "trays[3].name".
  const [pickedPaths, setPickedPaths] = useState<Record<string, string>>({});
  const gearRef = useRef<HTMLButtonElement | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Tabs already seeded from server history. Seed once per tab so a manual Clear stays cleared
  // instead of being immediately refilled by this effect the moment the flow goes empty.
  const seededTabs = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!activeTab) return;
    if (seededTabs.current.has(activeTab)) return;
    if ((flows[activeTab]?.length ?? 0) > 0) {
      seededTabs.current.add(activeTab);
      return;
    }
    seededTabs.current.add(activeTab);
    api.history(activeTab, 200).then((envs) => seedFlow(activeTab, envs)).catch(() => {});
  }, [activeTab, flows, seedFlow]);

  const flow = activeTab ? flows[activeTab] ?? NO_FLOW : NO_FLOW;
  const columns = activeTab ? columnsByTab[activeTab] ?? NO_COLS : NO_COLS;
  const filterText = activeTab ? filterByTab[activeTab] ?? '' : '';

  const availablePaths = useMemo(() => {
    const withJson = [...flow].reverse().find((e) => e.json && typeof e.json === 'object');
    return withJson ? leafPaths(withJson.json) : [];
  }, [flow]);

  const filteredPaths = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return q ? availablePaths.filter((p) => p.toLowerCase().includes(q)) : availablePaths;
  }, [availablePaths, pickerSearch]);

  // Expression filter over decoded fields, with validation.
  const parsedFilter = useMemo(() => {
    const t = filterText.trim();
    return t ? parseFilter(t) : null;
  }, [filterText]);

  const rows = useMemo(() => {
    const r = [...flow].reverse(); // newest first
    if (parsedFilter && parsedFilter.ok) return r.filter((env) => parsedFilter.eval(env.json));
    return r; // no filter, or invalid expression (not applied until valid)
  }, [flow, parsedFilter]);

  const toggleColumn = (p: string) => {
    if (!activeTab) return;
    setColumnsByTab((prev) => {
      const cur = prev[activeTab] ?? [];
      const next = cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p];
      return { ...prev, [activeTab]: next };
    });
  };

  /** Edit a shown column in place. If the new one is already shown, only one of them stays. */
  const replaceColumn = (from: string, to: string) => {
    if (!activeTab) return;
    setColumnsByTab((prev) => ({
      ...prev,
      [activeTab]: [...new Set((prev[activeTab] ?? []).map((c) => (c === from ? to : c)))],
    }));
  };

  const setFilter = (v: string) => {
    if (!activeTab) return;
    setFilterByTab((prev) => ({ ...prev, [activeTab]: v }));
  };

  const onPick = useCallback(
    (env: MessageEnvelope) => {
      selectType(env.msgType);
      pinEnvelope(env);
    },
    [selectType, pinEnvelope],
  );

  if (logTabs.length === 0) {
    return (
      <Panel>
        <PanelHeader>
          <span>Log</span>
        </PanelHeader>
        <Empty>Right-click a message → LOG to stream its flow here.</Empty>
      </Panel>
    );
  }

  return (
    <Panel>
      <Tabs
        value={activeTab ?? false}
        onChange={(_, v) => setActiveTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{
          minHeight: 35,
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
          '& .MuiTab-root': { minHeight: 35, py: 0, textTransform: 'none', fontSize: 12 },
        }}
      >
        {logTabs.map((t) => (
          <Tab
            key={t}
            value={t}
            label={
              <Stack direction="row" alignItems="center" spacing={1}>
                <span>{t}</span>
                <Badge
                  badgeContent={flows[t]?.length ?? 0}
                  max={99999}
                  color="default"
                  sx={{ '& .MuiBadge-badge': { position: 'static', transform: 'none' } }}
                />
                <Box
                  component="span"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeLog(t);
                  }}
                  sx={{ display: 'inline-flex', opacity: 0.5, '&:hover': { opacity: 1 } }}
                >
                  <CloseIcon sx={{ fontSize: 14 }} />
                </Box>
              </Stack>
            }
          />
        ))}
      </Tabs>

      {/* Config row: column picker (gear) + filter + chosen-column chips */}
      <Stack
        direction="row"
        alignItems="center"
        flexWrap="wrap"
        sx={{ gap: 0.75, px: 1, py: 0.5, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
      >
        <IconButton
          ref={gearRef}
          color={pickerOpen ? 'primary' : 'default'}
          onClick={() => {
            setPickerSearch('');
            setPickerOpen(true);
          }}
          title="Choose columns"
          sx={{ p: 0.5 }}
        >
          <SettingsIcon sx={{ fontSize: 16 }} />
        </IconButton>
        <IconButton
          onClick={() => activeTab && clearLog(activeTab)}
          disabled={!activeTab || (flow.length === 0)}
          title="Clear this log's messages"
          sx={{ p: 0.5 }}
        >
          <ClearAllIcon sx={{ fontSize: 16 }} />
        </IconButton>
        <FilterInput
          grow
          state={parsedFilter ? (parsedFilter.ok ? 'valid' : 'invalid') : null}
          placeholder={'Filter, e.g.  setting.top > 180 && trays[0].name == "A"'}
          value={filterText}
          onChange={setFilter}
          paths={availablePaths}
          title={'Operators: == != > < >= <= ~=(contains) · logic: && || ! ( ) · arrays: field[index]'}
        />
        {columns.map((c, i) => (
          <Chip
            key={i}
            size="small"
            color="primary"
            label={
              <IndexedPath
                path={shortPath(c)}
                onChange={(p) => replaceColumn(c, c.slice(0, c.length - shortPath(c).length) + p)}
              />
            }
            onDelete={() => toggleColumn(c)}
            title={c}
          />
        ))}
      </Stack>

      <Popover
        open={pickerOpen}
        anchorEl={gearRef.current}
        onClose={() => setPickerOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { width: 260, maxHeight: 320 } } }}
      >
        <Typography
          sx={{
            px: 1.25,
            py: 0.5,
            fontSize: 10,
            textTransform: 'uppercase',
            letterSpacing: '.5px',
            color: 'text.secondary',
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          Columns (fields)
        </Typography>
        <Box sx={{ p: 1 }}>
          <TextField
            fullWidth
            autoFocus
            placeholder="Search fields…"
            value={pickerSearch}
            onChange={(e) => setPickerSearch(e.target.value)}
            inputProps={{ style: { fontSize: 12, padding: '4px 8px', fontFamily: monoFont } }}
          />
        </Box>
        {availablePaths.length === 0 && (
          <Typography sx={{ px: 1.25, pb: 1, color: 'text.secondary', fontSize: 12 }}>
            No decoded fields yet…
          </Typography>
        )}
        {availablePaths.length > 0 && filteredPaths.length === 0 && (
          <Typography sx={{ px: 1.25, pb: 1, color: 'text.secondary', fontSize: 12 }}>
            No field matches “{pickerSearch}”.
          </Typography>
        )}
        {filteredPaths.map((template) => {
          const p = pickedPaths[template] ?? template;
          const q = pickerSearch.trim().toLowerCase();
          const highlight = (text: string) => {
            const idx = q ? text.toLowerCase().indexOf(q) : -1;
            if (idx < 0) return text;
            return (
              <>
                {text.slice(0, idx)}
                <Box component="mark" sx={{ bgcolor: 'rgba(255,221,87,.35)', color: 'text.primary' }}>
                  {text.slice(idx, idx + q.length)}
                </Box>
                {text.slice(idx + q.length)}
              </>
            );
          };
          return (
            <Box
              component="label"
              key={template}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 1.25,
                py: '3px',
                fontFamily: monoFont,
                fontSize: 12,
                cursor: 'pointer',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <Checkbox size="small" checked={columns.includes(p)} onChange={() => toggleColumn(p)} sx={{ p: 0 }} />
              <IndexedPath
                path={p}
                onChange={(next) => setPickedPaths((prev) => ({ ...prev, [template]: next }))}
                renderText={highlight}
              />
            </Box>
          );
        })}
      </Popover>

      {parsedFilter && !parsedFilter.ok && (
        <Box
          sx={{
            color: 'error.main',
            fontSize: 11,
            fontFamily: monoFont,
            px: 1.25,
            py: 0.5,
            bgcolor: 'background.paper',
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          ⚠ {parsedFilter.error}
        </Box>
      )}

      {/* Column header */}
      <Box
        sx={{
          display: 'flex',
          gap: 1.25,
          px: 1.25,
          py: 0.25,
          alignItems: 'baseline',
          color: 'text.secondary',
          textTransform: 'uppercase',
          fontSize: 10,
          letterSpacing: '.5px',
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <Box sx={{ flex: 'none', width: 66 }}>seq</Box>
        <Box sx={{ flex: 'none', width: 96 }}>time</Box>
        <Box sx={{ flex: 'none', width: 56, textAlign: 'right' }}>size</Box>
        {columns.length > 0 ? (
          columns.map((c) => (
            <Box key={c} sx={{ flex: '1 1 0', minWidth: 60, overflow: 'hidden', textOverflow: 'ellipsis' }} title={c}>
              {shortPath(c)}
            </Box>
          ))
        ) : (
          <Box sx={{ flex: 1 }}>routing key</Box>
        )}
      </Box>

      <PanelBody>
        {rows.map((env) => (
          <FlowRow key={env.seqNo} env={env} columns={columns} onPick={onPick} />
        ))}
        {rows.length === 0 && <Empty>No messages match.</Empty>}
      </PanelBody>
    </Panel>
  );
}
