// 기존 보고용 엑셀과 같은 서식으로 시트를 만든다.
import { makeXlsx, col } from './xlsx.js';
const NAVY = '153D64', YELLOW = 'FFFF00', GRAY = 'F2F2F2', SKY = 'DAE9F8', RED = 'C00000', LINE = '7F7F7F', HAIR = 'BFBFBF';
const PCT = '[Blue]0%;[Red]\\-0%;0%', CMP = { mom: '전월비', qoq: 'QoQ', yoy: 'YoY' };
const LEFT = 3; // A: 여백, B: 구분, C: 국가

export function numberFormat(decimals, mark = '') {
  const n = '#,##0' + (decimals ? '.' + '0'.repeat(decimals) : '');
  return `_-* ${n}${mark}_-;\\-* ${n}${mark}_-;_-* "-"_-;_-@_-`;
}
/** 원본의 행별 자릿수: 달러 기준 10 미만 2자리·1,000 미만 1자리, 원화 기준 100 미만 1자리(10 미만은 2자리), 그 외 0자리 */
export function decimalsFor(basis, v) {
  if (basis === '') return 1;
  if (v == null || v < 10) return 2;
  return v < (basis === 'usd' ? 1000 : 100) ? 1 : 0;
}
/** 세로로 한 글자씩 적는 구분 이름의 줄 위치 */
export function letterRows(n) {
  if (n >= 7) { const s = Math.floor((n - 7) / 2); return [0, 1, 2, 3, 5].map(i => s + i); }
  return n >= 5 ? [0, 1, 2, 3, 4] : null;
}
const label = p => p.type === 'm' ? p.label : p.type === 'y' ? `${p.year}평균` : p.type === 'q' ? `${p.key.slice(-1)}Q` : `${p.key.slice(-1)}H평균`;

/** m = { cols: [{p, cmps}], groups }, opt = { latest, pending(p), partial(cell, p), decimals|null } */
export function reportSheet(m, opt) {
  // 두 기준을 함께 볼 때 원화 표의 미국 행은 위의 한국 행과 같은 값이라 원본처럼 뺀다.
  const both = m.groups.length === 3;
  const groups = m.groups.map(g => ({ rows: both ? g.rows.filter(r => !(r.basis === 'krw' && r.code === 'USD')) : g.rows })).filter(g => g.rows.length);
  const lastYear = opt.latest.slice(0, 4), cells = [];
  m.cols.forEach(({ p, cmps }, i) => [null, ...cmps].forEach((k, j) => cells.push({ p, i, j, k,
    yearStart: !j && (!i || m.cols[i - 1].p.year !== p.year), end: j === cmps.length,
    box: p.type === 'y' && p.year === lastYear, now: p.type === 'm' && !k && p.months[0] === opt.latest })));
  const total = LEFT + cells.length, lastCol = col(total - 1), merges = [], heights = { 1: 33, 2: 16.15, 4: 34.9, 5: 34.9 };
  const blank = () => Array(total).fill(null), rows = [blank(), blank(), blank(), blank(), blank()];
  const edge = c => ({
    ...(c.yearStart ? { left: c.p.year === lastYear ? ['medium', RED] : ['thin', LINE] } : {}),
    ...(c.p.type === 'h' && !c.k && c.p.key.endsWith('1') ? { left: ['medium', '0E2841'] } : {}),
    ...(c.box && !c.k ? { left: ['thick', '000000'] } : {}), ...(c.box && c.end ? { right: ['thick', '000000'] } : {}),
  });
  rows[0][2] = { v: '주요 통화 환율 추이', st: { sz: 24, b: 1, u: 1, h: 'center' } }; merges.push(`C1:${col(Math.max(total, 8) - 1)}1`); // 열이 적어도 제목이 잘리지 않게
  const noteFrom = Math.max(LEFT, total - 6);
  rows[2][noteFrom] = { v: '(기간평균환율, 하나은행)', st: { h: 'right' } }; if (noteFrom < total - 1) merges.push(`${col(noteFrom)}3:${lastCol}3`);
  const head = { b: 1, color: 'FFFFFF', fill: NAVY, h: 'center' };
  for (const r of [3, 4]) { for (const j of [1, 2]) rows[r][j] = { st: { ...head, bd: { left: j === 1 ? ['thin', LINE] : undefined } } }; merges.push(`B${r + 1}:C${r + 1}`); }
  let from = 0;
  cells.forEach((c, j) => {
    rows[3][LEFT + j] = { v: c.yearStart ? `${c.p.year}년` : '', st: { ...head, sz: 13, bd: c.yearStart ? edge(c) : {} } };
    if (c.yearStart) from = j;
    if ((!cells[j + 1] || cells[j + 1].yearStart) && j > from) merges.push(`${col(LEFT + from)}4:${col(LEFT + j)}4`);
    rows[4][LEFT + j] = { v: c.k ? CMP[c.k] : label(c.p) + (opt.pending(c.p) ? '\n(진행중)' : ''),
      st: { ...head, sz: 12, ...(opt.pending(c.p) && !c.k ? { wrap: 1 } : { shrink: 1 }), ...(c.now ? { fill: YELLOW, color: '000000' } : {}), bd: { ...edge(c), top: c.box ? ['thick', '000000'] : ['hair', 'F2F2F2'], bottom: ['thin', '000000'] } } };
  });
  const widths = cells.map(() => 8.75); // 자릿수를 늘려 넘치는 열만 넓힌다
  groups.forEach((g, gi) => {
    const start = rows.length, n = g.rows.length, last = gi === groups.length - 1, basis = g.rows[0].basis;
    g.rows.forEach((r, ri) => {
      const row = blank(), strong = r.basis !== 'usd' || r.code === 'USD', accent = r.basis === 'krw' || (r.basis === 'usd' && r.code === 'USD');
      const values = r.cells.map(c => c.v).filter(v => v != null), dec = opt.decimals ?? decimalsFor(r.basis, values.at(-1));
      const line = { top: ri ? ['hair', HAIR] : ['thin', LINE], bottom: ri < n - 1 ? ['hair', HAIR] : ['thin', LINE] };
      const name = r.basis === 'krw' && r.sub.startsWith('100 ') ? `${r.name}(${r.code === 'JPY' ? '100엔' : '100'})` : r.name;
      row[1] = { v: '', st: { sz: 12, b: 1, h: 'center', bd: { left: ['thin', LINE], ...(ri ? {} : { top: line.top }), ...(ri === n - 1 ? { bottom: line.bottom } : {}) } } };
      row[2] = { v: name, st: { sz: 12, b: 1, shrink: 1, bd: { left: ['thin', LINE], right: ['hair', HAIR], ...line } } };
      if (r.basis === '') { row[1].v = name; row[1].st.bd = line; row[2] = { st: row[1].st }; merges.push(`B${start + ri + 1}:C${start + ri + 1}`); }
      cells.forEach((c, j) => {
        const cell = r.cells[c.i], v = c.k ? cell.cmp[c.j - 1] : cell.v;
        if (!c.k && v != null) { const len = v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }).length; if (len > 6) widths[j] = Math.max(widths[j], +(len * 1.35 + 0.8).toFixed(2)); }
        const fill = c.now ? YELLOW : c.p.type === 'y' ? (accent ? YELLOW : null) : c.k ? GRAY : c.p.type === 'h' && accent ? SKY : null;
        const bd = { left: ['hair', HAIR], right: ['hair', HAIR], ...line, ...edge(c) };
        if (last && ri === n - 1 && c.p.year === lastYear) bd.bottom = c.box ? ['thick', '000000'] : ['medium', RED];
        if (j === cells.length - 1 && !bd.right[0].startsWith('thi')) bd.right = ['thin', LINE];
        row[LEFT + j] = { v: v ?? '–', st: { sz: 12, b: strong || c.p.type === 'y' ? 1 : 0, fill, bd, h: 'right', nf: c.k ? PCT : numberFormat(dec, !c.k && opt.partial(cell, c.p) ? '"*"' : '') } };
      });
      heights[rows.length + 1] = r.basis === '' ? 34.9 : accent ? 33 : 30;
      rows.push(row);
    });
    const text = { usd: '각국/달러', krw: '원화/각국' }[basis], at = text && letterRows(n);
    if (at) at.forEach((o, i) => rows[start + o][1].v = text[i]);
    else if (text) { rows[start][1].v = n > 1 ? text.replace('/', '\n/\n') : text.replace('/', '/\n'); rows[start][1].st = { ...rows[start][1].st, sz: n > 1 ? 10 : 7, wrap: 1 }; if (n > 1) merges.push(`B${start + 1}:B${start + n}`); }
  });
  const note = v => { const r = blank(); r[1] = { v, st: {} }; rows.push(r); };
  note('*달러인덱스 : 주요 6개국 통화(EUR, JPY, GBP, CAD, SEK, CHF) 대비 미국달러의 가치 (Yahoo Finance 일별 종가의 월평균)');
  if (m.groups.some(g => g.rows.some(r => r.cells.some((c, i) => opt.partial(c, m.cols[i].p))))) note('*숫자 뒤 * 표시 : 일부 달의 값이 아직 없는 평균');
  return { name: `${lastYear} 주요 통화 환율 추이(${+opt.latest.slice(4)}월)`, tab: 'FBE3D6', zoom: 90, freeze: [3, 5], widths: [2, 4.12, 13.62, ...widths], heights, merges, rows };
}
export const reportXlsx = (m, opt) => makeXlsx(reportSheet(m, opt));
