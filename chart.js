import { chartSeries, chartRange, DXY } from './calc.js';
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
const html = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ymText = m => `${m.slice(0, 4)}.${m.slice(4)}`;

// 통화가 추가·삭제돼도 남은 통화의 색은 그대로 둔다.
const slots = new Map();
export function colorOf(code, chosen) {
  for (const k of [...slots.keys()]) if (!chosen.includes(k)) slots.delete(k);
  for (const k of chosen) if (!slots.has(k)) { let i = 1; while ([...slots.values()].includes(i)) i++; slots.set(k, i); }
  return `var(--s${slots.get(code)})`;
}

function ticks(lo, hi) {
  if (hi === lo) { hi += 1; lo -= 1; } // 한 달만 고르면 모두 100
  const raw = (hi - lo) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw);
  const out = []; for (let t = Math.floor(lo / step) * step; t < hi + step; t += step) out.push(+t.toFixed(8)); return out;
}

function rangeControls(data, state, onChange) {
  const select = (key, label, opts, value, change) => {
    const e = html('select'); e.dataset.key = key; e.setAttribute('aria-label', label);
    e.append(...opts.map(([v, t]) => { const o = html('option', '', t); o.value = v; return o; })); e.value = value; e.onchange = () => change(e.value); return e;
  };
  const years = [1, 2, 3, 5]; if (/^\d$/.test(state.t) && !years.includes(+state.t)) years.push(+state.t);
  const custom = state.t.includes('-'), [from, to] = chartRange(data, state);
  const out = [select('range', '그래프 기간', [['same', '표와 같은 기간'], ...years.sort().map(n => [String(n), `최근 ${n}개년`]), ['all', '전체 기간'], ['x', '직접 선택']], custom ? 'x' : state.t, v => onChange({ t: v === 'x' ? `${from}-${to}` : v }))];
  if (custom) {
    const months = Object.keys(data.months).sort().reverse().map(m => [m, ymText(m)]);
    out.push(select('from', '그래프 시작 월', months, from, v => onChange({ t: `${v}-${v > to ? v : to}` })), '~', select('to', '그래프 끝 월', months, to, v => onChange({ t: `${v < from ? v : from}-${v}` })));
  }
  return out;
}

export function drawChart(root, data, state, nameOf, fmt, onChange, size = {}) {
  const focused = root.contains(document.activeElement) && document.activeElement.dataset.key;
  root.replaceChildren();
  const { months, indexed, basis, series } = chartSeries(data, state);
  const live = series.filter(s => s.points.some(v => v != null));
  root.hidden = !state.x || !state.g.length;
  if (root.hidden) return;
  const onlyDxy = live.length === 1 && live[0].code === DXY;
  const unit = onlyDxy ? '' : basis === 'krw' ? ' · 원화 기준' : ' · 달러 기준';
  const head = html('div', 'chart-head'); root.append(head);
  head.append(html('h2', '', !live.length ? `${series.map(s => nameOf(s.code)).join('·')}: 이 기준으로 그릴 값이 없습니다` : indexed ? `환율 추이 (${ymText(months[0])} = 100${unit})` : `${nameOf(live[0].code)} 환율 추이${unit.replace(' · ', ', ')}`));
  const tools = html('div', 'chart-tools'); head.append(tools);
  if (!onlyDxy) {
    const seg = html('div', 'seg');
    for (const [k, t] of [['krw', '원화 기준'], ['usd', '달러 기준']]) {
      const b = html('button', '', t); b.type = 'button'; b.dataset.basis = b.dataset.key = k; b.setAttribute('aria-pressed', String(k === basis)); b.onclick = () => onChange({ k }); seg.append(b);
    }
    tools.append(seg);
  }
  tools.append(...rangeControls(data, state, onChange));
  if (focused) tools.querySelector(`[data-key="${focused}"]`)?.focus();
  if (!live.length) return;
  if (live.length > 1) {
    const legend = html('div', 'legend');
    for (const s of live) {
      const item = html('span'), key = html('i', 'key'); key.style.background = colorOf(s.code, state.g);
      item.append(key, nameOf(s.code) + (s.base !== months[0] ? ` (${ymText(s.base)} = 100)` : '')); legend.append(item);
    }
    root.append(legend);
  }
  const W = size.W ?? Math.max(root.clientWidth, 300), H = size.H ?? 280, L = 52, R = 84, T = 10, B = 26;
  const all = live.flatMap(s => s.points.filter(v => v != null)), ty = ticks(Math.min(...all), Math.max(...all));
  const x = i => L + (months.length === 1 ? .5 : i / (months.length - 1)) * (W - L - R), y = v => H - B - (v - ty[0]) / (ty.at(-1) - ty[0]) * (H - T - B);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '월별 환율 추이 그래프. 같은 값이 아래 표에 있습니다.' });
  for (const t of ty) svg.append(el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), stroke: indexed && t === 100 ? '#9aa6b0' : '#e6ebee' }), el('text', { x: L - 8, y: y(t) + 4, 'text-anchor': 'end' }, t.toLocaleString('ko-KR')));
  const every = Math.ceil(months.length / Math.max(3, Math.floor((W - L - R) / 64)));
  months.forEach((m, i) => { if (i % every === 0) svg.append(el('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, ymText(m))); });
  const ends = [];
  for (const s of live) {
    let d = '', pen = false;
    s.points.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
    const color = colorOf(s.code, state.g), i = s.points.findLastIndex(v => v != null);
    svg.append(el('path', { d, fill: 'none', style: `stroke:${color}`, 'stroke-width': 2, 'stroke-linejoin': 'round' }), el('circle', { cx: x(i), cy: y(s.points[i]), r: 4, style: `fill:${color}`, stroke: '#fff', 'stroke-width': 2 }));
    ends.push({ code: s.code, y: y(s.points[i]) });
  }
  ends.sort((a, b) => a.y - b.y).forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 15); });
  for (let i = ends.length - 1, max = H - B; i >= 0; i--) { ends[i].y = Math.min(ends[i].y, max); max = ends[i].y - 15; }
  for (const e of ends) svg.append(el('text', { x: W - R + 10, y: e.y + 4, class: 'end' }, nameOf(e.code)));
  const cross = el('line', { y1: T, y2: H - B, stroke: '#9aa6b0', visibility: 'hidden' }); svg.append(cross); root.append(svg);
  const tip = html('div', 'tip'); tip.hidden = true; root.append(tip);
  svg.onpointermove = ev => {
    const box = svg.getBoundingClientRect(), px = (ev.clientX - box.left) / box.width * W;
    const i = Math.max(0, Math.min(months.length - 1, Math.round((px - L) / (W - L - R) * (months.length - 1)))) || 0;
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    tip.replaceChildren(html('small', '', ymText(months[i])));
    for (const s of live) {
      const row = html('div'), key = html('i', 'key'); key.style.background = colorOf(s.code, state.g);
      row.append(key, html('b', '', fmt(s.raw[i])), document.createTextNode(nameOf(s.code)));
      if (indexed && s.points[i] != null) row.append(html('small', '', `지수 ${s.points[i].toFixed(1)}`)); tip.append(row);
    }
    tip.hidden = false;
    const left = x(i) / W * box.width; tip.style.top = `${svg.offsetTop + 8}px`;
    tip.style.left = `${left + 14 + tip.offsetWidth > box.width ? Math.max(0, left - tip.offsetWidth - 14) : left + 14}px`;
  };
  svg.onpointerleave = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
}
