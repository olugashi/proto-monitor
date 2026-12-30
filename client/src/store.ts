import { create } from 'zustand';
import type { CatalogEntry, MessageEnvelope, MessageTick, TypeStat } from './types';

const FLOW_BUFFER = 500; // per-type log flow cap on the client

const GRAPH_TICK_CAP = 60000; // system-wide arrival samples (all types) kept for the IO graph
const GRAPH_MSG_CAP = 15000; // decoded-message samples (subscribed types) kept for filtered series
const GRAPH_PRUNE_MARGIN_MS = 5000;

/** Parse a server timestamp as UTC. Timezone-less strings (Kind=Unspecified on the server)
 *  would otherwise be read as browser-local time and fall outside the graph window. */
function parseUtc(s: string): number {
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(s);
  return Date.parse(hasTz ? s : s + 'Z');
}

export type GraphStyle = 'line' | 'bar' | 'dots';
export type GraphYUnit = 'packets' | 'bytes';

/** One overlaid series in the IO graph. */
export interface GraphSeries {
  id: string;
  name: string;
  enabled: boolean;
  msgType: string | null; // null = all message types
  filter: string; // optional field-path expression; requires a concrete msgType
  color: string;
  style: GraphStyle;
}

/** Lightweight arrival sample from a tick — available for every type, system-wide. */
export interface TickSample {
  t: number; // epoch ms
  type: string;
  size: number; // bytes
}

/** Decoded-message sample — only for subscribed types; carries json for filter evaluation. */
export interface MsgSample {
  t: number;
  type: string;
  size: number;
  json: unknown;
}

const GRAPH_PALETTE = ['#4ec9b0', '#569cd6', '#ce9178', '#c586c0', '#dcdcaa', '#f14c4c', '#9cdcfe', '#b5cea8'];

let seriesSeq = 0;
function newSeries(index: number, patch: Partial<GraphSeries> = {}): GraphSeries {
  return {
    id: `g${Date.now().toString(36)}-${seriesSeq++}`,
    name: `Graph ${index + 1}`,
    enabled: true,
    msgType: null,
    filter: '',
    color: GRAPH_PALETTE[index % GRAPH_PALETTE.length],
    style: 'line',
    ...patch,
  };
}

/**
 * Append a sample to a rolling buffer, dropping anything older than the graph window (plus a
 * margin) and capping the length. Always returns a fresh array (zustand needs a new reference).
 */
function pushSample<T extends { t: number }>(arr: T[], sample: T, windowSec: number, cap: number): T[] {
  const minT = Date.now() - (windowSec * 1000 + GRAPH_PRUNE_MARGIN_MS);
  let out = arr[0] && arr[0].t < minT ? arr.filter((s) => s.t >= minT) : arr.slice();
  out.push(sample);
  if (out.length > cap) out = out.slice(out.length - cap);
  return out;
}

interface MonitorState {
  connection: 'connecting' | 'connected' | 'disconnected';
  catalog: Record<string, CatalogEntry>;
  stats: Record<string, TypeStat>;

  // Center-top IO graph (system-wide)
  tickSamples: TickSample[]; // arrivals for all types
  msgSamples: MsgSample[]; // decoded samples for subscribed types (filter evaluation)
  graphSeries: GraphSeries[];
  graphIntervalSec: number; // bucket width
  graphWindowSec: number; // visible time span
  graphXTickSec: number; // fixed X-axis tick spacing (seconds); 0 = auto
  graphYUnit: GraphYUnit;
  graphYMax: number; // fixed Y-axis maximum; 0 = auto-scale
  graphLogScale: boolean;

  // Inspector (right): ICD structure + live content
  selectedType: string | null;
  liveMode: boolean; // true = follow latest, false = show pinnedEnvelope
  liveEnvelopes: Record<string, MessageEnvelope>; // latest full content per type
  pinnedEnvelope: MessageEnvelope | null;

  // Center-bottom LOG tabs
  logTabs: string[];
  activeTab: string | null;
  flows: Record<string, MessageEnvelope[]>; // per-type message flow (LOG)

  // filter
  filter: string;

  setConnection: (c: MonitorState['connection']) => void;
  applyCatalog: (entries: CatalogEntry[]) => void;
  applyStats: (stats: TypeStat[]) => void;
  onTick: (tick: MessageTick) => void;
  onMessage: (env: MessageEnvelope) => void;
  seedLive: (env: MessageEnvelope) => void;

  addSeries: () => void;
  updateSeries: (id: string, patch: Partial<GraphSeries>) => void;
  removeSeries: (id: string) => void;
  setGraphIntervalSec: (s: number) => void;
  setGraphWindowSec: (s: number) => void;
  setGraphXTickSec: (s: number) => void;
  setGraphYUnit: (u: GraphYUnit) => void;
  setGraphYMax: (v: number) => void;
  setGraphLogScale: (v: boolean) => void;

  selectType: (t: string | null) => void;
  setLiveMode: (live: boolean) => void;
  pinEnvelope: (env: MessageEnvelope | null) => void;

  openLog: (t: string) => void;
  closeLog: (t: string) => void;
  clearLog: (t: string) => void;
  setActiveTab: (t: string | null) => void;
  seedFlow: (t: string, envs: MessageEnvelope[]) => void;

  setFilter: (f: string) => void;
}

export const useMonitor = create<MonitorState>((set) => ({
  connection: 'connecting',
  catalog: {},
  stats: {},

  tickSamples: [],
  msgSamples: [],
  graphSeries: [newSeries(0, { name: 'All packets' })],
  graphIntervalSec: 1,
  graphWindowSec: 180,
  graphXTickSec: 0,
  graphYUnit: 'packets',
  graphYMax: 0,
  graphLogScale: false,

  selectedType: null,
  liveMode: true,
  liveEnvelopes: {},
  pinnedEnvelope: null,

  logTabs: [],
  activeTab: null,
  flows: {},

  filter: '',

  setConnection: (connection) => set({ connection }),

  applyCatalog: (entries) =>
    set((s) => {
      const catalog = { ...s.catalog };
      for (const e of entries) catalog[e.msgType] = e;
      return { catalog };
    }),

  applyStats: (statsArr) =>
    set((s) => {
      const stats = { ...s.stats };
      for (const st of statsArr) stats[st.msgType] = st;
      return { stats };
    }),

  onTick: (tick) =>
    set((s) => {
      const stats = {
        ...s.stats,
        [tick.msgType]: {
          msgType: tick.msgType,
          category: tick.category,
          totalCount: tick.totalCount,
          rateHz: tick.rateHz,
          lastSeenUtc: tick.timestampUtc,
          lastSizeBytes: tick.sizeBytes,
          seenOnWire: true,
        },
      };
      const catalog = s.catalog[tick.msgType]
        ? s.catalog
        : { ...s.catalog, [tick.msgType]: { msgType: tick.msgType, category: tick.category, hasSchema: false } };

      const tickSamples = pushSample(
        s.tickSamples,
        { t: parseUtc(tick.timestampUtc), type: tick.msgType, size: tick.sizeBytes },
        s.graphWindowSec,
        GRAPH_TICK_CAP,
      );

      return { stats, catalog, tickSamples };
    }),

  onMessage: (env) =>
    set((s) => {
      const liveEnvelopes = { ...s.liveEnvelopes, [env.msgType]: env };
      let flows = s.flows;
      if (s.logTabs.includes(env.msgType)) {
        const cur = s.flows[env.msgType] ?? [];
        // Dedupe: skip a re-delivered envelope (same seqNo already at the tail). seqNo is unique
        // per message, so an equal seqNo means the exact same message arrived twice (e.g. a
        // reconnect re-push), which would otherwise create duplicate rows and duplicate React keys.
        if (cur.length > 0 && cur[cur.length - 1].seqNo === env.seqNo) {
          return { liveEnvelopes };
        }
        const next = [...cur, env];
        if (next.length > FLOW_BUFFER) next.splice(0, next.length - FLOW_BUFFER);
        flows = { ...s.flows, [env.msgType]: next };
      }
      // Feed the IO graph so filtered series can be evaluated against decoded fields.
      const msgSamples = pushSample(
        s.msgSamples,
        { t: parseUtc(env.timestampUtc), type: env.msgType, size: env.sizeBytes, json: env.json },
        s.graphWindowSec,
        GRAPH_MSG_CAP,
      );
      return { liveEnvelopes, flows, msgSamples };
    }),

  // Seed ONLY the Live viewer for a type (from api.latest on selection). Unlike onMessage this must
  // not touch the LOG flows or the graph samples — otherwise selecting a type would inject a
  // duplicate of the latest envelope into its LOG tab on every selection.
  seedLive: (env) =>
    set((s) => ({ liveEnvelopes: { ...s.liveEnvelopes, [env.msgType]: env } })),

  addSeries: () =>
    set((s) => ({ graphSeries: [...s.graphSeries, newSeries(s.graphSeries.length)] })),
  updateSeries: (id, patch) =>
    set((s) => ({ graphSeries: s.graphSeries.map((g) => (g.id === id ? { ...g, ...patch } : g)) })),
  removeSeries: (id) => set((s) => ({ graphSeries: s.graphSeries.filter((g) => g.id !== id) })),
  setGraphIntervalSec: (graphIntervalSec) => set({ graphIntervalSec }),
  setGraphWindowSec: (graphWindowSec) => set({ graphWindowSec }),
  setGraphXTickSec: (graphXTickSec) => set({ graphXTickSec }),
  setGraphYUnit: (graphYUnit) => set({ graphYUnit }),
  setGraphYMax: (graphYMax) => set({ graphYMax }),
  setGraphLogScale: (graphLogScale) => set({ graphLogScale }),

  selectType: (selectedType) => set({ selectedType, liveMode: true, pinnedEnvelope: null }),
  setLiveMode: (liveMode) => set({ liveMode }),
  pinEnvelope: (pinnedEnvelope) => set({ pinnedEnvelope, liveMode: false }),

  openLog: (t) =>
    set((s) => ({
      logTabs: s.logTabs.includes(t) ? s.logTabs : [...s.logTabs, t],
      activeTab: t,
      flows: s.flows[t] ? s.flows : { ...s.flows, [t]: [] },
    })),

  closeLog: (t) =>
    set((s) => {
      const logTabs = s.logTabs.filter((x) => x !== t);
      const activeTab = s.activeTab === t ? logTabs[logTabs.length - 1] ?? null : s.activeTab;
      return { logTabs, activeTab };
    }),

  clearLog: (t) => set((s) => ({ flows: { ...s.flows, [t]: [] } })),

  setActiveTab: (activeTab) => set({ activeTab }),

  seedFlow: (t, envs) =>
    set((s) => ({ flows: { ...s.flows, [t]: envs.slice(-FLOW_BUFFER) } })),

  setFilter: (filter) => set({ filter }),
}));

// Set of message types that need full content pushed from the hub.
export function typesNeedingContent(s: MonitorState): string[] {
  const set = new Set<string>();
  if (s.selectedType) set.add(s.selectedType);
  for (const t of s.logTabs) set.add(t);
  // Filtered graph series need decoded envelopes to evaluate their filter.
  for (const g of s.graphSeries) {
    if (g.enabled && g.msgType && g.filter.trim()) set.add(g.msgType);
  }
  return [...set];
}
