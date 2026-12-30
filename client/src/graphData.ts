// Bucket the rolling sample buffers into per-series time series for the IO graph.
// Unfiltered series are counted from tick samples (available for every type, system-wide);
// filtered series are counted from decoded message samples (subscribed types only).

import { parseFilter } from './filterExpr';
import type { GraphSeries, GraphYUnit, MsgSample, TickSample } from './store';

export interface SeriesPlot {
  id: string;
  name: string;
  color: string;
  style: GraphSeries['style'];
  values: number[]; // one value per bucket
  filterError: string | null;
}

export interface GraphModel {
  bucketStarts: number[]; // epoch ms at the left edge of each bucket
  intervalMs: number;
  windowStart: number; // epoch ms at left edge of the graph
  windowEnd: number; // epoch ms at right edge (≈ now)
  series: SeriesPlot[];
  maxY: number;
}

export interface GraphInputs {
  now: number;
  intervalSec: number;
  windowSec: number;
  yUnit: GraphYUnit;
  series: GraphSeries[];
  tickSamples: TickSample[];
  msgSamples: MsgSample[];
}

export function computeGraph(inp: GraphInputs): GraphModel {
  const intervalMs = Math.max(1, inp.intervalSec * 1000);
  const windowEnd = inp.now;
  // Align the left edge to an interval boundary so bars/labels sit on round times.
  const rawStart = windowEnd - inp.windowSec * 1000;
  const windowStart = Math.floor(rawStart / intervalMs) * intervalMs;
  const nBuckets = Math.max(1, Math.ceil((windowEnd - windowStart) / intervalMs));

  const bucketStarts: number[] = new Array(nBuckets);
  for (let i = 0; i < nBuckets; i++) bucketStarts[i] = windowStart + i * intervalMs;

  const bucketOf = (t: number): number => {
    if (t < windowStart || t > windowEnd) return -1;
    const idx = Math.floor((t - windowStart) / intervalMs);
    return idx >= nBuckets ? nBuckets - 1 : idx;
  };

  const weight = (size: number) => (inp.yUnit === 'bytes' ? size : 1);

  let maxY = 0;
  const series: SeriesPlot[] = inp.series
    .filter((s) => s.enabled)
    .map((s) => {
      const values = new Array<number>(nBuckets).fill(0);
      let filterError: string | null = null;
      const hasFilter = s.filter.trim().length > 0;

      if (!hasFilter) {
        // Count arrivals from tick samples: a specific type, or all types when msgType is null.
        for (const smp of inp.tickSamples) {
          if (s.msgType && smp.type !== s.msgType) continue;
          const b = bucketOf(smp.t);
          if (b >= 0) values[b] += weight(smp.size);
        }
      } else {
        const parsed = parseFilter(s.filter);
        if (!parsed.ok) {
          filterError = parsed.error;
        } else {
          for (const smp of inp.msgSamples) {
            if (s.msgType && smp.type !== s.msgType) continue;
            if (!parsed.eval(smp.json)) continue;
            const b = bucketOf(smp.t);
            if (b >= 0) values[b] += weight(smp.size);
          }
        }
      }

      for (const v of values) if (v > maxY) maxY = v;
      return { id: s.id, name: s.name, color: s.color, style: s.style, values, filterError };
    });

  return { bucketStarts, intervalMs, windowStart, windowEnd, series, maxY };
}
