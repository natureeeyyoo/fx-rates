// 화면과 무관한 계산과 상태 처리. data = data/rates.json 내용.
export const DXY = 'DXY';
export const MAX_CHART = 6;
export const DEFAULT_VIEW = 'c=TRY,USD,BRL,CNY,JPY,EUR,CZK,CHF,RUB,INR,MXN&b=both&r=2&m=yoy&a=q,y&p=mid&d=2&x=1&k=krw&t=same&g=USD,EUR,JPY,CNY';
const BASES = ['both', 'usd', 'krw'], CMPS = ['mom', 'qoq', 'yoy'], AVGS = ['q', 'h', 'y'], PLACES = ['mid', 'left', 'right'];

export function shift(ym, n) {
  const i = +ym.slice(0, 4) * 12 + +ym.slice(4) - 1 + n;
  return `${Math.floor(i / 12)}${String(i % 12 + 1).padStart(2, '0')}`;
}
const span = (first, n) => Array.from({ length: n }, (_, i) => shift(first, i));
export const latest = data => Object.keys(data.months).sort().at(-1);
export const first = data => Object.keys(data.months).sort()[0];
const unitOf = (data, code) => data.currencies.find(c => c.code === code)?.unit ?? 1;

/** 월 값. basis: 'krw'(원/해당통화) | 'usd'(해당통화/달러, USD는 원/달러). 없으면 null */
export function monthValue(data, code, basis, ym) {
  if (code === DXY) return data.dxy[ym] ?? null;
  const row = data.months[ym], v = row?.[code];
  if (v == null) return null;
  if (basis === 'krw' || code === 'USD') return v;
  if (v < 1) return null; // 소수 둘째 자리까지만 고시되어 환산 오차가 큼
  return row.USD / v * unitOf(data, code);
}
export const tooSmall = (data, code) => {
  const v = data.months[latest(data)]?.[code];
  return v != null && v < 1;
};

/** 여러 달의 단순평균 {v, done}. done=false면 아직 다 차지 않은 기간 */
export function periodValue(data, code, basis, months) {
  const got = months.map(m => monthValue(data, code, basis, m)).filter(v => v != null);
  return { v: got.length ? got.reduce((a, b) => a + b, 0) / got.length : null, done: got.length === months.length };
}

const BACK = { mom: { m: 1 }, qoq: { q: 3 }, yoy: { m: 12, q: 12, h: 12, y: 12 } };
/** 해당 기간에 의미가 있는 비교만 고른다: 전월비는 월, QoQ는 분기, YoY는 전부 */
export const comparisonsFor = (type, chosen) => CMPS.filter(k => chosen.includes(k) && BACK[k][type]);

export function compare(data, code, basis, period, kind) {
  const back = BACK[kind][period.type];
  const now = periodValue(data, code, basis, period.months);
  const old = periodValue(data, code, basis, period.months.map(m => shift(m, -back)));
  return now.done && old.done ? now.v / old.v - 1 : null;
}

export function resolveRange(data, r) {
  const end = latest(data), start = first(data);
  if (/^\d$/.test(r)) {
    const from = `${+end.slice(0, 4) - r + 1}01`;
    return [from < start ? start : from, end];
  }
  return r.split('-');
}

/** 표의 열이 되는 기간 목록. 평균 칸은 state.p에 따라 해당 월 뒤(mid) 또는 각 연도의 맨 왼쪽·오른쪽에 모은다 */
export function periods(data, state) {
  const [from, to] = resolveRange(data, state.r), out = [];
  for (let m = from; m <= to; m = shift(m, 1)) {
    const y = m.slice(0, 4), n = +m.slice(4), last = m === to;
    out.push({ type: 'm', key: m, year: y, label: `${n}월`, months: [m] });
    const add = (type, size, label) => {
      if (!state.a.includes(type) || !(n % size === 0 || last)) return;
      const no = Math.ceil(n / size);
      out.push({ type, key: `${y}${type}${no}`, year: y, label: label(no), months: span(shift(`${y}01`, (no - 1) * size), size) });
    };
    add('q', 3, no => `${no}분기`);
    add('h', 6, no => no === 1 ? '상반기' : '하반기');
    add('y', 12, () => '연평균');
  }
  if (state.p === 'mid') return out;
  const rank = p => p.type === 'm' ? 0 : (state.p === 'left' ? -4 : 1) + AVGS.indexOf(p.type);
  return out.sort((a, b) => a.year - b.year || rank(a) - rank(b)); // 같은 순위는 시간 순서 유지
}

export function encodeState(s) {
  return `c=${s.c.join(',')}&b=${s.b}&r=${s.r}&m=${s.m.join(',')}&a=${s.a.join(',')}&p=${s.p}&d=${s.d}&x=${s.x ? 1 : 0}&k=${s.k}&t=${s.t}&g=${s.g.join(',')}`;
}

/** 잘못된 항목은 버리고 base 값으로 채운다 */
export function decodeState(text, data, base = null) {
  const q = new URLSearchParams(text || ''), fb = base ?? (text === DEFAULT_VIEW ? null : decodeState(DEFAULT_VIEW, data));
  const known = new Set(data.currencies.map(c => c.code));
  const list = (key, ok, allowEmpty) => {
    if (!q.has(key)) return fb?.[key] ?? [];
    const raw = q.get(key).split(',').filter(Boolean), got = [...new Set(raw)].filter(ok);
    return got.length || (allowEmpty && !raw.length) ? got : fb?.[key] ?? [];
  };
  const one = (key, ok) => ok(q.get(key) ?? '') ? q.get(key) : fb?.[key];
  const okRange = r => {
    if (/^[1-9]$/.test(r)) return true;
    const m = /^(\d{4}(?:0[1-9]|1[0-2]))-(\d{4}(?:0[1-9]|1[0-2]))$/.exec(r);
    return !!m && m[1] <= m[2] && m[1] >= first(data) && m[2] <= latest(data);
  };
  const okChart = t => t === 'same' || t === 'all' || okRange(t);
  return {
    c: list('c', c => known.has(c), false),
    b: one('b', v => BASES.includes(v)),
    r: one('r', okRange),
    m: list('m', v => CMPS.includes(v), true),
    a: list('a', v => AVGS.includes(v), true),
    p: one('p', v => PLACES.includes(v)),
    d: +one('d', v => /^[0-4]$/.test(v)),
    x: q.has('x') ? q.get('x') === '1' : fb?.x ?? true,
    // k = 그래프 기준. k가 없던 때의 링크는 표 기준을 따라가던 동작을 유지한다.
    k: ['krw', 'usd'].includes(q.get('k')) ? q.get('k') : q.has('b') ? (q.get('b') === 'usd' ? 'usd' : 'krw') : fb?.k,
    // t = 그래프 기간. same이면 표와 같은 기간. t가 없던 때의 링크도 same으로 본다.
    t: okChart(q.get('t') ?? '') ? q.get('t') : q.has('r') ? 'same' : fb?.t,
    g: list('g', c => known.has(c) || c === DXY, true).slice(0, MAX_CHART),
  };
}

export function move(list, from, to) {
  const out = [...list];
  if (to < 0 || to >= out.length) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

export const chartRange = (data, s) => s.t === 'all' ? [first(data), latest(data)] : resolveRange(data, s.t === 'same' ? s.r : s.t);

/** 그래프 계열. 2개 이상이면 첫 값=100 지수 */
export function chartSeries(data, state) {
  const [from, to] = chartRange(data, state), basis = state.k, months = [];
  for (let m = from; m <= to; m = shift(m, 1)) months.push(m);
  const indexed = state.g.length > 1;
  const series = state.g.map(code => {
    const raw = months.map(m => monthValue(data, code, basis, m)), i = raw.findIndex(v => v != null);
    return { code, raw, base: i < 0 ? null : months[i], points: raw.map(v => v == null ? null : indexed ? v / raw[i] * 100 : v) };
  });
  return { months, indexed, basis, series };
}
