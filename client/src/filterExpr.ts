// A small filter expression language for the LOG rows.
//   temperature > 180 && mode == "OVEN_MODE_BAKE" || temperature == 0
//   trays[0].name == "A"        (array elements via [index])
// Grammar (precedence low→high): ||  →  &&  →  !  →  ( )  →  comparison
//   comparison := <field-path> <op> <value>
//   field-path := key ( "." key | "[" number "]" )*   e.g.  a.b[2].c
//   op         := == | != | > | < | >= | <= | ~=   (~= means "contains", case-insensitive)
//   value      := number | "string" | 'string' | bareword | true | false
// parseFilter() returns either a validated evaluator or a human-readable error.

import { getByPath } from './path';

type Node =
  | { t: 'or'; l: Node; r: Node }
  | { t: 'and'; l: Node; r: Node }
  | { t: 'not'; e: Node }
  | { t: 'cmp'; field: string; op: string; value: string | number | boolean };

interface Tok {
  k: string;
  v: string;
  pos: number;
}

function errAt(msg: string, pos: number): Error {
  return Object.assign(new Error(`${msg} (col ${pos + 1})`), { pos });
}

function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const push = (k: string, v: string, pos: number) => toks.push({ k, v, pos });
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '&' && s[i + 1] === '&') { push('and', '&&', i); i += 2; continue; }
    if (c === '|' && s[i + 1] === '|') { push('or', '||', i); i += 2; continue; }
    if (c === '(') { push('lp', '(', i); i++; continue; }
    if (c === ')') { push('rp', ')', i); i++; continue; }
    if (c === '=' && s[i + 1] === '=') { push('op', '==', i); i += 2; continue; }
    if (c === '!' && s[i + 1] === '=') { push('op', '!=', i); i += 2; continue; }
    if (c === '>' && s[i + 1] === '=') { push('op', '>=', i); i += 2; continue; }
    if (c === '<' && s[i + 1] === '=') { push('op', '<=', i); i += 2; continue; }
    if (c === '~' && s[i + 1] === '=') { push('op', '~=', i); i += 2; continue; }
    if (c === '>') { push('op', '>', i); i++; continue; }
    if (c === '<') { push('op', '<', i); i++; continue; }
    if (c === '!') { push('not', '!', i); i++; continue; }
    if (c === '"' || c === "'") {
      const q = c;
      let j = i + 1;
      let val = '';
      while (j < s.length && s[j] !== q) {
        val += s[j];
        j++;
      }
      if (j >= s.length) throw errAt('Unterminated string', i);
      push('str', val, i);
      i = j + 1;
      continue;
    }
    if (/\d/.test(c) || (c === '-' && /\d/.test(s[i + 1] ?? ''))) {
      const m = /^-?\d+(\.\d+)?/.exec(s.slice(i))!;
      push('num', m[0], i);
      i += m[0].length;
      continue;
    }
    // Field path: starts with a letter/underscore, then keys (dotted) and/or [n] array indices.
    const id = /^[A-Za-z_][\w.[\]]*/.exec(s.slice(i));
    if (id) {
      push('ident', id[0], i);
      i += id[0].length;
      continue;
    }
    throw errAt(`Unexpected character "${c}"`, i);
  }
  push('eof', '', s.length);
  return toks;
}

function parse(toks: Tok[]): Node {
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const expect = (k: string, what: string) => {
    if (peek().k !== k) throw errAt(`Expected ${what}`, peek().pos);
    return next();
  };

  function parseOr(): Node {
    let l = parseAnd();
    while (peek().k === 'or') {
      next();
      l = { t: 'or', l, r: parseAnd() };
    }
    return l;
  }
  function parseAnd(): Node {
    let l = parseNot();
    while (peek().k === 'and') {
      next();
      l = { t: 'and', l, r: parseNot() };
    }
    return l;
  }
  function parseNot(): Node {
    if (peek().k === 'not') {
      next();
      return { t: 'not', e: parseNot() };
    }
    return parsePrimary();
  }
  function parsePrimary(): Node {
    if (peek().k === 'lp') {
      next();
      const e = parseOr();
      expect('rp', '")"');
      return e;
    }
    return parseCmp();
  }
  function parseCmp(): Node {
    const f = peek();
    if (f.k !== 'ident') throw errAt('Expected a field name', f.pos);
    next();
    const opTok = peek();
    if (opTok.k !== 'op')
      throw errAt('Expected a comparison operator (==, !=, >, <, >=, <=, ~=)', opTok.pos);
    next();
    const vTok = peek();
    let value: string | number | boolean;
    if (vTok.k === 'num') value = Number(vTok.v);
    else if (vTok.k === 'str') value = vTok.v;
    else if (vTok.k === 'ident') value = vTok.v === 'true' ? true : vTok.v === 'false' ? false : vTok.v;
    else throw errAt('Expected a value (number, "string", or word)', vTok.pos);
    next();
    return { t: 'cmp', field: f.v, op: opTok.v, value };
  }

  const node = parseOr();
  if (peek().k !== 'eof') throw errAt('Unexpected token', peek().pos);
  return node;
}

function looseEq(lv: unknown, rv: string | number | boolean): boolean {
  if (typeof rv === 'number') return Number(lv) === rv;
  if (typeof rv === 'boolean') return Boolean(lv) === rv || String(lv) === String(rv);
  return String(lv) === rv;
}

function evalNode(n: Node, obj: unknown): boolean {
  switch (n.t) {
    case 'or':
      return evalNode(n.l, obj) || evalNode(n.r, obj);
    case 'and':
      return evalNode(n.l, obj) && evalNode(n.r, obj);
    case 'not':
      return !evalNode(n.e, obj);
    case 'cmp': {
      const lv = getByPath(obj, n.field);
      const rv = n.value;
      switch (n.op) {
        case '==':
          return looseEq(lv, rv);
        case '!=':
          return !looseEq(lv, rv);
        case '>':
          return Number(lv) > Number(rv);
        case '<':
          return Number(lv) < Number(rv);
        case '>=':
          return Number(lv) >= Number(rv);
        case '<=':
          return Number(lv) <= Number(rv);
        case '~=':
          return String(lv ?? '').toLowerCase().includes(String(rv).toLowerCase());
      }
      return false;
    }
  }
}

export type ParsedFilter =
  | { ok: true; eval: (obj: unknown) => boolean }
  | { ok: false; error: string };

export function parseFilter(expr: string): ParsedFilter {
  try {
    const ast = parse(tokenize(expr));
    return {
      ok: true,
      eval: (obj) => {
        try {
          return evalNode(ast, obj);
        } catch {
          return false;
        }
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid expression' };
  }
}
