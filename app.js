import * as C from './calc.js';
import { drawChart, colorOf } from './chart.js';
import { makeXlsx } from './xlsx.js';

const REPO = 'natureeeyyoo/fx-rates';
const $ = id => document.getElementById(id);
const CMP = { mom: '전월비', qoq: 'QoQ', yoy: 'YoY' }, AVG = { q: '분기', h: '반기', y: '연' }, PLACE = { left: '왼쪽', mid: '중간', right: '오른쪽' }, BASIS = { both: '모두', usd: '달러', krw: '원화' };
let data, state, base, editing = false;

const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const k in props) k in e && k !== 'list' ? e[k] = props[k] : e.setAttribute(k, props[k]); e.append(...kids); return e; };
const info = code => data.currencies.find(c => c.code === code);
const nameOf = code => code === C.DXY ? '달러인덱스' : info(code).name;
// 달러 기준 그래프에서 USD 계열은 원/달러이므로 표와 같이 '한국'으로 부른다.
const chartName = code => code === 'USD' && state.k === 'usd' ? '한국' : nameOf(code);
const chart = size => drawChart($('chart'), data, state, chartName, fmt, k => { state.k = k; render(); }, size);
const fmt = v => v == null ? '–' : v.toLocaleString('ko-KR', { minimumFractionDigits: state.d, maximumFractionDigits: state.d });
const pct = v => v == null ? '–' : `${v >= 0.0005 ? '+' : v <= -0.0005 ? '−' : ''}${Math.abs(v * 100).toFixed(1)}%`;
const tone = v => v >= 0.0005 ? 'up' : v <= -0.0005 ? 'down' : '';
const ymText = m => `${m.slice(0, 4)}.${m.slice(4)}`;
const toast = t => { $('toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').textContent = '', 3500); };

// 메신저가 링크의 쉼표 등을 %2C로 바꿔도 읽고, 깨진 링크는 기본 화면으로 연다.
function fromHash() {
  let text = location.hash.slice(1);
  try { text = decodeURIComponent(text); } catch { text = ''; }
  return C.decodeState(text, data, base);
}

/** 표·인쇄·엑셀이 함께 쓰는 구조 */
function model(ps) {
  const cols = ps.map(p => ({ p, cmps: C.comparisonsFor(p.type, state.m) }));
  const row = (code, basis, name, sub) => ({ code, basis, name, sub, note: basis === 'usd' && code !== 'USD' && code !== C.DXY && C.tooSmall(data, code) ? '1원 미만 통화는 고시값이 소수 둘째 자리까지라 달러 기준을 계산하지 않습니다.' : '',
    cells: cols.map(({ p, cmps }) => ({ ...C.periodValue(data, code, basis, p.months), cmp: cmps.map(k => C.compare(data, code, basis, p, k)) })) });
  const groups = [{ title: '달러인덱스', rows: [row(C.DXY, '', '달러인덱스', '')] }];
  if (state.b !== 'krw') groups.push({ title: '달러 기준 (1달러당 현지 통화)', rows: state.c.map(c => c === 'USD' ? row(c, 'usd', '한국', 'KRW') : row(c, 'usd', nameOf(c), c)) });
  if (state.b !== 'usd') groups.push({ title: '원화 기준 (현지 통화 1단위당 원)', rows: state.c.map(c => row(c, 'krw', nameOf(c), info(c).unit === 100 ? `100 ${c}` : c)) });
  return { cols, groups };
}
const pending = p => p.type !== 'm' && p.months.some(m => !data.months[m]);
// 기간은 끝났는데 이 항목만 일부 달의 값이 없는 경우
const partial = (c, p) => c.v != null && !c.done && !pending(p);
const headText = p => p.label + (pending(p) ? ' (진행 중)' : '');

function tools(code) {
  const b = (cls, text, label, act) => h('button', { type: 'button', className: cls, textContent: text, title: label, 'aria-label': `${nameOf(code)} ${label}`, 'data-key': `${code}-${act}`, 'data-act': act });
  return h('span', { className: 'tools' }, b('grip', '⠿', '끌어서 이동', 'grip'), b('', '▲', '위로', 'up'), b('', '▼', '아래로', 'down'), b('', '✕', '숨기기', 'hide'));
}

function buildTable(ps, edit) {
  const { cols, groups } = model(ps), years = [];
  for (const c of cols) { const w = 1 + c.cmps.length; years.at(-1)?.y === c.p.year ? years.at(-1).w += w : years.push({ y: c.p.year, w }); }
  const top = h('tr', {}, h('th', { className: 'name', rowSpan: 2, scope: 'col', textContent: '구분' }), ...years.map(y => h("th", { colSpan: y.w }, h("span", { className: "year", textContent: `${y.y}년` }))));
  const sub = h('tr', {}, ...cols.flatMap(({ p, cmps }) => [h('th', { scope: 'col', className: p.type === 'm' ? '' : 'avg', textContent: headText(p) }), ...cmps.map(k => h('th', { scope: 'col', className: p.type === 'm' ? '' : 'avg', textContent: CMP[k] }))]));
  const width = cols.reduce((s, c) => s + 1 + c.cmps.length, 0), body = h('tbody');
  for (const g of groups) {
    if (g.rows[0]?.code !== C.DXY) body.append(h('tr', { className: 'group' }, h('th', { className: 'name', textContent: g.title }), h('th', { colSpan: width })));
    for (const r of g.rows) {
      const name = h('th', { className: 'name', scope: 'row', title: r.note });
      if (edit && r.code !== C.DXY) name.append(tools(r.code));
      name.append(r.name, h('small', { textContent: r.sub }));
      const tr = h('tr', { 'data-code': r.code, 'data-basis': r.basis }, name);
      r.cells.forEach((c, i) => {
        const avg = cols[i].p.type === 'm' ? '' : ' avg';
        tr.append(h('td', { className: 'v' + avg, textContent: fmt(c.v) + (partial(c, cols[i].p) ? '*' : ''), title: r.note }), ...c.cmp.map(v => h('td', { className: `cmp${avg} ${tone(v)}`, textContent: pct(v) })));
      });
      body.append(tr);
    }
  }
  return h('table', {}, h('thead', {}, top, sub), body);
}

function render({ toEnd = false } = {}) {
  const box = $('table'), right = box.scrollWidth - box.scrollLeft, key = document.activeElement?.dataset?.key, ps = C.periods(data, state);
  box.replaceChildren(buildTable(ps, editing));
  box.style.setProperty('--name', `${box.querySelector('th.name').offsetWidth + 8}px`);
  // 평균이 왼쪽이면 최근 연도의 첫 칸부터, 아니면 맨 오른쪽(최근)부터 보여 준다.
  const newest = [...box.querySelectorAll('.year')].at(-1).parentElement.offsetLeft - box.querySelector('th.name').offsetWidth;
  box.scrollLeft = toEnd ? (state.p === 'left' ? newest : box.scrollWidth) : box.scrollWidth - right; // 최근 달이 계속 보이도록 오른쪽 기준으로 유지
  if (key) box.querySelector(`[data-key="${key}"]`)?.focus();
  chart();
  const text = C.encodeState(state);
  history.replaceState(null, '', text === C.encodeState(base) ? location.pathname + location.search : '#' + text);
  renderPanel(); renderNotes();
}

function seg(id, options, isOn, click, opts) {
  const key = document.activeElement?.dataset?.key;
  $(id).replaceChildren(...Object.entries(options).map(([k, t]) => h('button', { type: 'button', textContent: t, 'aria-pressed': String(isOn(k)), 'data-key': `${id}-${k}`, onclick: () => { click(k); render(opts); } })));
  if (key?.startsWith(id)) $(id).querySelector(`[data-key="${key}"]`)?.focus();
}
const fill = (id, opts, value) => { $(id).replaceChildren(...opts.map(([v, t]) => h('option', { value: v, textContent: t }))); if (value != null) $(id).value = value; };
const toggle = (list, k, order) => order.filter(x => x === k ? !list.includes(k) : list.includes(x));

function renderPanel() {
  seg('f-b', BASIS, k => state.b === k, k => state.b = k);
  seg('f-m', CMP, k => state.m.includes(k), k => state.m = toggle(state.m, k, Object.keys(CMP)));
  seg('f-a', AVG, k => state.a.includes(k), k => state.a = toggle(state.a, k, Object.keys(AVG)));
  seg('f-p', PLACE, k => state.p === k, k => state.p = k, { toEnd: true });
  const custom = state.r.includes('-'), months = Object.keys(data.months).sort().reverse().map(m => [m, ymText(m)]);
  fill('f-r', [['1', '최근 1개년'], ['2', '최근 2개년'], ['3', '최근 3개년'], ['4', '최근 4개년'], ...(/^[5-9]$/.test(state.r) ? [[state.r, `최근 ${state.r}개년`]] : []), ['x', '직접 선택']], custom ? 'x' : state.r);
  const [from, to] = C.resolveRange(data, state.r);
  $('range').hidden = !custom; fill('f-from', months, from); fill('f-to', months, to);
  fill('f-d', [0, 1, 2, 3, 4].map(n => [n, `${n}자리`]), state.d);
  const rest = except => data.currencies.filter(c => !except.includes(c.code)).sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(c => [c.code, `${c.name} ${c.code}`]);
  fill('f-add', [['', '국가 선택'], ...rest(state.c)], '');
  $('f-x').checked = state.x;
  $('f-g').replaceChildren(...state.g.map(code => { const k = h('i', { className: 'key' }); k.style.background = colorOf(code, state.g); return h('button', { type: 'button', title: '그래프에서 빼기', onclick: () => { state.g = state.g.filter(c => c !== code); render(); } }, k, `${chartName(code)} ✕`); }));
  fill('f-gadd', [['', state.g.length >= C.MAX_CHART ? `최대 ${C.MAX_CHART}개` : '통화 추가'], ...(state.g.includes(C.DXY) ? [] : [[C.DXY, '달러인덱스']]), ...rest(state.g)], '');
  $('f-gadd').disabled = state.g.length >= C.MAX_CHART;
}

function renderNotes() {
  const end = C.latest(data), lines = [
    `환율: 하나은행 월평균 매매기준율(최초고시). 분기·반기·연평균은 월평균의 단순평균입니다.`,
    `달러 기준은 원화 환율로 환산한 값입니다(원/달러 ÷ 원/현지 통화).`,
    `달러인덱스: 유로·엔·파운드·캐나다달러·크로나·스위스프랑 대비 달러 가치. Yahoo Finance 일별 종가의 월평균이며, 미국 시장의 그달 거래가 끝난 뒤 채워집니다.`,
    `진행 중인 기간은 지금까지의 평균만 보여 주고 비교 수치는 비웁니다. *는 일부 달의 값이 아직 없는 평균입니다. 매월 1일 전월 값이 추가됩니다.`,
  ];
  $('notes').replaceChildren(...lines.map(t => h('p', { textContent: t })));
  $('basis-note').textContent = `하나은행 월평균 매매기준율(최초고시) · ${ymText(end)}까지 · ${data.updated.slice(0, 10)} 갱신`;
}

function bind() {
  const moveBy = (code, to) => { state.c = C.move(state.c, state.c.indexOf(code), to); render(); };
  $('adjust').onclick = () => { editing = !editing; $('panel').hidden = !editing; $('adjust').setAttribute('aria-expanded', editing); $('adjust').textContent = editing ? '조정 닫기' : '조정'; render(); };
  $('table').onclick = e => {
    const act = e.target.closest('[data-act]')?.dataset.act, code = e.target.closest('tr')?.dataset.code;
    if (!act || act === 'grip') return;
    const i = state.c.indexOf(code);
    if (act === 'up') moveBy(code, i - 1);
    if (act === 'down') moveBy(code, i + 1);
    if (act === 'hide') { if (state.c.length === 1) return toast('국가는 하나 이상 있어야 합니다.'); state.c = state.c.filter(c => c !== code); render(); }
  };
  $('table').onpointerdown = e => {
    const grip = e.target.closest('.grip'); if (!grip) return;
    e.preventDefault();
    const { code, basis } = grip.closest('tr').dataset;
    const mark = () => $('table').querySelector(`tr[data-code="${code}"][data-basis="${basis}"]`)?.classList.add('dragging');
    const onMove = ev => {
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('#table tr[data-code]');
      if (over && over.dataset.basis === basis && over.dataset.code !== code) { moveBy(code, state.c.indexOf(over.dataset.code)); mark(); }
    };
    const stop = () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); render(); };
    mark(); addEventListener('pointermove', onMove); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  };
  $('f-r').onchange = e => { state.r = e.target.value === 'x' ? C.resolveRange(data, state.r).join('-') : e.target.value; render({ toEnd: true }); };
  const range = moved => { let a = $('f-from').value, b = $('f-to').value; if (a > b) moved === 'from' ? b = a : a = b; state.r = `${a}-${b}`; render({ toEnd: true }); };
  $('f-from').onchange = () => range('from'); $('f-to').onchange = () => range('to');
  $('f-d').onchange = e => { state.d = +e.target.value; render(); };
  $('f-add').onchange = e => { if (e.target.value) { state.c = [...state.c, e.target.value]; render(); toast(`${nameOf(state.c.at(-1))}을(를) 표 맨 아래에 추가했습니다.`); } };
  $('f-gadd').onchange = e => { if (e.target.value) { state.g = [...state.g, e.target.value]; state.x = true; render(); } };
  $('f-x').onchange = e => { state.x = e.target.checked; render(); };
  $('reset').onclick = () => { state = structuredClone(base); render({ toEnd: true }); };
  $('save').onclick = () => open(`https://github.com/${REPO}/issues/new?template=default-view.yml&view=${encodeURIComponent(C.encodeState(state))}`, '_blank', 'noopener');
  $('share').onclick = async () => {
    const url = `${location.origin}${location.pathname}#${C.encodeState(state)}`;
    try { await navigator.clipboard.writeText(url); toast('지금 화면의 링크를 복사했습니다.'); } catch { prompt('아래 링크를 복사하세요.', url); }
  };
  $('excel').onclick = () => {
    const a = h('a', { href: URL.createObjectURL(excel()), download: `주요 통화 환율 추이_${C.latest(data)}.xlsx` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('print').onclick = () => print();
  addEventListener('beforeprint', () => {
    const box = $('print-tables'); box.replaceChildren();
    const ps = C.periods(data, state);
    for (const y of new Set(ps.map(p => p.year))) box.append(buildTable(ps.filter(p => p.year === y), false));
    box.style.cssText = 'display:block;position:absolute;visibility:hidden';
    const w = Math.max(...[...box.children].map(t => t.offsetWidth)); box.style.cssText = '';
    for (const t of box.children) t.style.zoom = Math.min(1, 1040 / w);
    chart({ W: 1040, H: 200 });
  });
  addEventListener('afterprint', () => chart());
  addEventListener('hashchange', () => { state = fromHash(); render({ toEnd: true }); });
  let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; chart(); } });
}

export function excel() {
  const { cols, groups } = model(C.periods(data, state)), rows = [];
  const cell = (v, s) => v == null ? { v: '–', s: 'num' } : { v, s };
  rows.push([{ v: '주요 통화 환율 추이', s: 'title' }], [{ v: $('basis-note').textContent, s: 'text' }]);
  let year = ''; const top = [{ v: '구분', s: 'head' }], sub = [{ v: '', s: 'head' }];
  for (const { p, cmps } of cols) {
    top.push({ v: p.year === year ? '' : `${p.year}년`, s: 'head' }, ...cmps.map(() => ({ v: '', s: 'head' }))); year = p.year;
    sub.push({ v: headText(p), s: 'head' }, ...cmps.map(k => ({ v: CMP[k], s: 'head' })));
  }
  rows.push(top, sub);
  for (const g of groups) {
    if (g.rows[0]?.code !== C.DXY) rows.push([{ v: g.title, s: 'group' }]);
    for (const r of g.rows) rows.push([{ v: r.sub ? `${r.name} (${r.sub})` : r.name, s: 'text' }, ...r.cells.flatMap((c, i) => [cell(c.v, cols[i].p.type === 'm' ? 'num' : partial(c, cols[i].p) ? 'part' : 'avg'), ...c.cmp.map(v => cell(v, 'pct'))])]);
  }
  rows.push([], ...[...$('notes').children].map(p => [{ v: p.textContent, s: 'text' }]));
  return makeXlsx(rows, { decimals: state.d, freezeRow: 4, sheet: '환율 추이' });
}

try {
  const get = async p => { const r = await fetch(p, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); };
  let view; [data, view] = await Promise.all([get('data/rates.json'), get('config/default-view.json').catch(() => ({ view: '' }))]);
  base = C.decodeState(view.view, data);
  state = fromHash();
  bind(); $('status').textContent = ''; render({ toEnd: true });
} catch (e) {
  console.error(e); $('status').textContent = '환율 자료를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.';
}
