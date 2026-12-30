// Resolve dotted/bracketed field paths against a decoded message object.
//   batch.trays[0].name   →   ["batch", "trays", 0, "name"]
// Bracket indices select array elements; bare words select object keys.

export function pathSegments(path: string): (string | number)[] {
  const segs: (string | number)[] = [];
  const re = /\[(\d+)\]|([^.[\]]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path))) {
    if (m[1] !== undefined) segs.push(Number(m[1])); // [n] → array index
    else segs.push(m[2]); // object key
  }
  return segs;
}

export function getByPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const seg of pathSegments(path)) {
    if (cur == null) return undefined;
    cur = (cur as Record<string | number, unknown>)[seg];
  }
  return cur;
}

// Elements of an array that are searched for fields. An optional field can be missing in the first one.
const SAMPLE_ELEMENTS = 20;

/**
 * Collect selectable leaf field paths from a decoded message object. All elements of an array share
 * one path, with the index 0: "trays[0].name". The user can then choose another index.
 * Used by the column picker and the filter autocomplete.
 */
export function leafPaths(obj: unknown, prefix = ''): string[] {
  if (obj == null || typeof obj !== 'object') return prefix ? [prefix] : [];
  if (Array.isArray(obj)) {
    if (obj.length === 0) return prefix ? [prefix] : [];
    return [...new Set(obj.slice(0, SAMPLE_ELEMENTS).flatMap((e) => leafPaths(e, `${prefix}[0]`)))];
  }
  const out: string[] = [];
  for (const k of Object.keys(obj as Record<string, unknown>)) {
    const p = prefix ? `${prefix}.${k}` : k;
    const v = (obj as Record<string, unknown>)[k];
    if (v != null && typeof v === 'object') out.push(...leafPaths(v, p));
    else out.push(p);
  }
  return out;
}

/** Replace the index at position n (counted from 0): setIndex("a[0].b[0]", 1, 5) → "a[0].b[5]". */
export function setIndex(path: string, n: number, index: number): string {
  let i = 0;
  return path.replace(/\[\d+\]/g, (old) => (i++ === n ? `[${index}]` : old));
}

/** Short name of a column. It keeps the index, so that two elements of an array can be told apart. */
export function shortPath(path: string): string {
  const array = path.lastIndexOf('[');
  return path.slice(path.lastIndexOf('.', array < 0 ? undefined : array) + 1);
}

/**
 * Paths that match what the user typed so far. The typed indices are kept: "trays[3].na" gives
 * "trays[3].name", although the known path is "trays[0].name".
 */
export function suggestPaths(paths: string[], typed: string, max = 12): string[] {
  const token = typed.trim();
  if (!token) return [];
  const indices = [...token.matchAll(/\[(\d*)(\]|$)/g)].map((m) => m[1]);
  // An index that is not closed yet, such as "trays[3", matches every index.
  const q = token.replace(/\[\d*\]/g, '[0]').replace(/\[\d*$/, '[').toLowerCase();

  const starts: string[] = [];
  const contains: string[] = [];
  for (const p of paths) {
    const at = p.toLowerCase().indexOf(q);
    if (at < 0 || p.length === q.length) continue; // no match, or already fully typed
    const before = p.slice(0, at).split('[').length - 1;
    const path = indices.reduce((r, index, i) => (index ? setIndex(r, before + i, Number(index)) : r), p);
    (at === 0 ? starts : contains).push(path);
  }
  return [...starts, ...contains].slice(0, max);
}
