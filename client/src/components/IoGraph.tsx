import { useEffect, useRef } from 'react';
import { useTheme } from '@mui/material/styles';
import type { GraphModel } from '../graphData';
import type { GraphYUnit } from '../store';

interface Props {
  model: GraphModel;
  yUnit: GraphYUnit;
  yMax: number; // fixed axis maximum; 0 = auto-scale to the data
  xTickSec: number; // fixed time-tick spacing (seconds); 0 = auto
  logScale: boolean;
}

const M = { top: 10, right: 12, bottom: 22, left: 52 }; // plot margins for axis labels

function pad2(n: number) {
  return String(n).padStart(2, '0');
}
function hms(t: number) {
  const d = new Date(t);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** Smallest "nice" number (1/2/5 × 10ⁿ) ≥ target. */
function niceNum(target: number): number {
  if (target <= 0) return 1;
  const exp = Math.floor(Math.log10(target));
  const base = Math.pow(10, exp);
  const f = target / base;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nice * base;
}

/** Nice time-axis step in ms, aiming for ~7 divisions across the window. */
function niceTimeStepMs(spanMs: number): number {
  const targetSec = spanMs / 1000 / 7;
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  for (const s of steps) if (s >= targetSec) return s * 1000;
  return 3600 * 1000;
}

/** Y tick values (bottom→top). Linear: even steps. Log: 0,1,10,100,… */
function yTicks(maxY: number, logScale: boolean): number[] {
  if (maxY <= 0) return [0, 1];
  if (logScale) {
    const ticks = [0];
    for (let p = 1; p <= maxY * 10; p *= 10) {
      ticks.push(p);
      if (p >= maxY) break;
    }
    return ticks;
  }
  const step = niceNum(maxY / 4);
  const top = Math.ceil(maxY / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) out.push(v);
  return out;
}

export function IoGraph({ model, yUnit, yMax, xTickSec, logScale }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const chart = useTheme().palette.chart;

  useEffect(() => {
    const COL_GRID = chart.grid;
    const COL_AXIS = chart.axis;
    const COL_LABEL = chart.label;
    const canvas = ref.current;
    if (!canvas) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.font = '10px Consolas, "Cascadia Code", monospace';
      ctx.textBaseline = 'middle';

      const plotL = M.left;
      const plotR = w - M.right;
      const plotT = M.top;
      const plotB = h - M.bottom;
      const plotW = Math.max(1, plotR - plotL);
      const plotH = Math.max(1, plotB - plotT);

      const { windowStart, windowEnd, bucketStarts, series } = model;
      const nB = bucketStarts.length;
      const span = Math.max(1, windowEnd - windowStart);

      const effectiveMax = yMax > 0 ? yMax : model.maxY;
      const ticks = yTicks(effectiveMax, logScale);
      const yTop = ticks[ticks.length - 1] || 1;
      const fpos = (v: number) => {
        const f = logScale
          ? Math.log10(1 + Math.max(0, v)) / Math.log10(1 + yTop)
          : v / yTop;
        return f < 0 ? 0 : f > 1 ? 1 : f; // clamp so a fixed scale clips instead of overflowing
      };
      const yPix = (v: number) => plotB - fpos(v) * plotH;
      const xPixTime = (t: number) => plotL + ((t - windowStart) / span) * plotW;
      const bucketW = plotW / nB;

      // --- Y gridlines + labels ---
      ctx.textAlign = 'right';
      for (const tv of ticks) {
        const y = yPix(tv);
        ctx.strokeStyle = COL_GRID;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(plotL, y);
        ctx.lineTo(plotR, y);
        ctx.stroke();
        ctx.fillStyle = COL_LABEL;
        ctx.fillText(String(tv), plotL - 6, y);
      }

      // --- X gridlines + time labels ---
      ctx.textAlign = 'center';
      // Fixed spacing when requested; otherwise auto (~7 divisions). Guard against a too-dense
      // fixed step producing a wall of lines by falling back to auto past ~400 ticks.
      let stepMs = xTickSec > 0 ? xTickSec * 1000 : niceTimeStepMs(span);
      if (span / stepMs > 400) stepMs = niceTimeStepMs(span);
      const firstTick = Math.ceil(windowStart / stepMs) * stepMs;
      // Thin labels so they never overlap, even when gridlines are close together.
      const pxPerStep = (stepMs / span) * plotW;
      const labelEvery = Math.max(1, Math.ceil(46 / pxPerStep));
      let k = 0;
      for (let t = firstTick; t <= windowEnd; t += stepMs, k++) {
        const x = xPixTime(t);
        ctx.strokeStyle = COL_GRID;
        ctx.beginPath();
        ctx.moveTo(x, plotT);
        ctx.lineTo(x, plotB);
        ctx.stroke();
        if (k % labelEvery === 0) {
          ctx.fillStyle = COL_LABEL;
          ctx.fillText(hms(t), x, plotB + 11);
        }
      }

      // --- Axes ---
      ctx.strokeStyle = COL_AXIS;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotL, plotT);
      ctx.lineTo(plotL, plotB);
      ctx.lineTo(plotR, plotB);
      ctx.stroke();

      // Y unit caption (top-left)
      ctx.fillStyle = COL_LABEL;
      ctx.textAlign = 'left';
      ctx.fillText(yUnit === 'bytes' ? 'bytes/iv' : 'pkts/iv', plotL + 2, plotT + 6);

      if (model.maxY <= 0) {
        ctx.fillStyle = COL_LABEL;
        ctx.textAlign = 'center';
        ctx.fillText('no data in window…', (plotL + plotR) / 2, (plotT + plotB) / 2);
        return;
      }

      // Bar series share each bucket, drawn side by side.
      const barSeries = series.filter((s) => s.style === 'bar');
      const barCount = Math.max(1, barSeries.length);
      const barSlot = bucketW / barCount;

      for (const s of series) {
        const cx = (i: number) => plotL + (i + 0.5) * bucketW;
        if (s.style === 'bar') {
          const k = barSeries.indexOf(s);
          ctx.fillStyle = s.color;
          ctx.globalAlpha = 0.75;
          for (let i = 0; i < nB; i++) {
            const v = s.values[i];
            if (v <= 0) continue;
            const x = plotL + i * bucketW + k * barSlot;
            const y = yPix(v);
            ctx.fillRect(x + 0.5, y, Math.max(1, barSlot - 1), plotB - y);
          }
          ctx.globalAlpha = 1;
        } else if (s.style === 'dots') {
          ctx.fillStyle = s.color;
          for (let i = 0; i < nB; i++) {
            const v = s.values[i];
            if (v <= 0) continue;
            ctx.beginPath();
            ctx.arc(cx(i), yPix(v), 2, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // line
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i < nB; i++) {
            const x = cx(i);
            const y = yPix(s.values[i]);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [model, yUnit, logScale, chart]);

  return <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
