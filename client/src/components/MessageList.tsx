import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import ArrowDropUpIcon from '@mui/icons-material/ArrowDropUp';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import { useMonitor } from '../store';
import { Panel, PanelHeader, PanelBody, Empty } from './ui';

interface CtxMenu {
  x: number;
  y: number;
  msgType: string;
}

type SortKey = 'name' | 'live';

const liveDotSx = {
  flex: 'none',
  mr: 1,
  width: 7,
  height: 7,
  borderRadius: '50%',
} as const;

interface RowProps {
  type: string;
  category: string | null;
  seen: boolean;
  selected: boolean;
  onSelect: (t: string) => void;
  onCtx: (e: React.MouseEvent, t: string) => void;
}

/**
 * A single message-type row. Memoized on its primitive props so the live tick storm only re-renders
 * the handful of rows whose live/selection state actually changed — not all ~120 rows on every
 * message. Ripple is disabled: 120 TouchRipple subtrees updating at wire speed was the main render
 * cost. A filled dot marks types seen live on the wire; unseen types stay dimmed with a hollow dot.
 */
const Row = memo(function Row({ type, category, seen, selected, onSelect, onCtx }: RowProps) {
  return (
    <ListItemButton
      disableRipple
      selected={selected}
      onClick={() => onSelect(type)}
      onContextMenu={(e) => onCtx(e, type)}
      title={category ? `${type} · ${category}` : type}
      sx={{ py: 0.25, px: 1, borderLeft: 2, borderColor: selected ? 'primary.main' : 'transparent' }}
    >
      <Box
        component="span"
        sx={{
          ...liveDotSx,
          bgcolor: seen ? 'success.main' : 'transparent',
          border: seen ? 0 : 1,
          borderColor: 'divider',
        }}
      />
      <Box
        sx={{
          flex: 1,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: 13,
          color: seen ? 'text.primary' : 'text.disabled',
        }}
      >
        {type}
      </Box>
    </ListItemButton>
  );
});

export function MessageList() {
  const catalog = useMonitor((s) => s.catalog);
  const stats = useMonitor((s) => s.stats);
  const selectedType = useMonitor((s) => s.selectedType);
  const filter = useMonitor((s) => s.filter);
  const setFilter = useMonitor((s) => s.setFilter);
  const selectType = useMonitor((s) => s.selectType);
  const openLog = useMonitor((s) => s.openLog);

  const [ctx, setCtx] = useState<CtxMenu | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('live');
  const [desc, setDesc] = useState(false);

  // active-on-the-wire / total known message types — shown next to the panel title.
  const totalTypes = Object.keys(catalog).length;
  const seenCount = useMemo(() => Object.values(stats).filter((s) => s.seenOnWire).length, [stats]);

  // The FROZEN display order (list of msgType). Sorting is a ONE-TIME action: it recomputes this
  // order on click and then it stays fixed while counts/rates keep updating in place — rows never
  // jump around on their own. Newly-discovered types are appended at the end without reordering.
  const [order, setOrder] = useState<string[]>([]);

  // On startup we want the live types grouped on top (as if the user clicked Live) — but exactly
  // ONCE, after live stats have arrived, and never again (so rows don't keep jumping). A manual
  // sort click also fulfils this, so it won't be overridden afterwards.
  const initialLiveSortDone = useRef(false);

  const computeOrder = useCallback(
    (key: SortKey, dsc: boolean): string[] => {
      const arr = Object.values(catalog);
      arr.sort((a, b) => {
        let cmp = 0;
        // 'live' groups types seen on the wire ahead of unseen ones; both keys tie-break by name (A→Z).
        if (key === 'live') {
          cmp = (stats[b.msgType]?.seenOnWire ? 1 : 0) - (stats[a.msgType]?.seenOnWire ? 1 : 0);
        }
        if (cmp === 0) cmp = a.msgType.localeCompare(b.msgType);
        return dsc ? -cmp : cmp;
      });
      return arr.map((c) => c.msgType);
    },
    [catalog, stats],
  );

  // Seed the order once the catalog loads, then only APPEND new types (never reorder existing rows).
  useEffect(() => {
    setOrder((prev) => {
      if (prev.length === 0) {
        return Object.keys(catalog).length ? computeOrder('live', false) : prev;
      }
      const known = new Set(prev);
      const added = Object.keys(catalog).filter((k) => !known.has(k)).sort();
      return added.length ? [...prev, ...added] : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog]);

  // One-time, on startup: once some type has been seen live, re-freeze the order with live types on
  // top. The catalog-seed above runs before stats load (nothing live yet), so this is what actually
  // groups the live messages at the top on first load. Runs exactly once.
  useEffect(() => {
    if (initialLiveSortDone.current) return;
    if (Object.keys(catalog).length === 0) return;
    const anyLive = Object.values(stats).some((s) => s.seenOnWire);
    if (!anyLive) return;
    initialLiveSortDone.current = true;
    setSortKey('live');
    setDesc(false);
    setOrder(computeOrder('live', false));
  }, [catalog, stats, computeOrder]);

  const resort = (key: SortKey) => {
    initialLiveSortDone.current = true; // a manual sort satisfies (and cancels) the startup live-sort
    // Both keys default to ascending (A→Z; 'live' puts seen types first); clicking the active key flips.
    const nextDesc = key === sortKey ? !desc : false;
    setSortKey(key);
    setDesc(nextDesc);
    setOrder(computeOrder(key, nextDesc)); // one-time freeze
  };

  const visible = useMemo(() => {
    const inOrder = order.filter((t) => catalog[t]);
    const f = filter.trim().toLowerCase();
    if (!f) return inOrder;
    return inOrder.filter(
      (t) => t.toLowerCase().includes(f) || (catalog[t]?.category ?? '').toLowerCase().includes(f),
    );
  }, [order, catalog, filter]);

  const onCtx = useCallback((e: React.MouseEvent, t: string) => {
    e.preventDefault();
    setCtx({ x: e.clientX, y: e.clientY, msgType: t });
  }, []);

  const arrow = desc ? (
    <ArrowDropDownIcon sx={{ fontSize: 16, ml: -0.5 }} />
  ) : (
    <ArrowDropUpIcon sx={{ fontSize: 16, ml: -0.5 }} />
  );

  return (
    <Panel>
      <PanelHeader>
        <Box sx={{ display: 'inline-flex', alignItems: 'baseline', gap: 0.75 }}>
          <span>Messages</span>
          <Box
            component="span"
            title="active on the wire / total known message types"
            sx={{ fontSize: 11, fontWeight: 400, color: 'text.secondary' }}
          >
            {seenCount} / {totalTypes}
          </Box>
        </Box>
        <ToggleButtonGroup
          exclusive
          value={sortKey}
          size="small"
          sx={{ '& .MuiToggleButton-root': { px: 0.75, py: 0, fontSize: 10, textTransform: 'none', border: 0 } }}
        >
          <ToggleButton value="live" onClick={() => resort('live')} title="Sort live messages first, then A→Z (one-time)">
            Live{sortKey === 'live' ? arrow : null}
          </ToggleButton>
          <ToggleButton value="name" onClick={() => resort('name')} title="Sort by name A→Z (one-time)">
            Name{sortKey === 'name' ? arrow : null}
          </ToggleButton>
        </ToggleButtonGroup>
      </PanelHeader>

      <Box sx={{ p: 1, pb: 0.5 }}>
        <TextField
          fullWidth
          placeholder="Filter messages…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          inputProps={{ style: { fontSize: 12, padding: '4px 8px' } }}
        />
      </Box>

      <PanelBody>
        <List dense disablePadding>
          {visible.map((t) => {
            const c = catalog[t];
            const st = stats[t];
            return (
              <Row
                key={t}
                type={t}
                category={c.category}
                seen={!!st?.seenOnWire}
                selected={selectedType === t}
                onSelect={selectType}
                onCtx={onCtx}
              />
            );
          })}
        </List>
        {visible.length === 0 && <Empty>No messages match the filter.</Empty>}
      </PanelBody>

      <Menu
        open={ctx !== null}
        onClose={() => setCtx(null)}
        anchorReference="anchorPosition"
        anchorPosition={ctx ? { top: ctx.y, left: ctx.x } : undefined}
        MenuListProps={{ dense: true }}
      >
        <MenuItem
          onClick={() => {
            if (ctx) openLog(ctx.msgType);
            setCtx(null);
          }}
        >
          LOG — open flow tab
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (ctx) selectType(ctx.msgType);
            setCtx(null);
          }}
        >
          Inspect latest
        </MenuItem>
      </Menu>
    </Panel>
  );
}
