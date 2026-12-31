import * as c from '../calc.js';
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const near = (a, b, t = 1e-9) => { if (!(Math.abs(a - b) <= t)) throw new Error(`${a} !~ ${b}`); };
const months = {};
for (let m = '202401', i = 0; m <= '202611'; m = c.shift(m, 1), i++) months[m] = { USD: 1000 + i * 10, JPY: 800, EUR: 1250, UZS: 0.11 };
const data = { currencies: [{ code: 'USD', unit: 1 }, { code: 'JPY', unit: 100 }, { code: 'EUR', unit: 1 }, { code: 'UZS', unit: 1 }], months, dxy: { 202611: 103 } };
const st = t => c.decodeState(t, data);
const per = (type, ms) => ({ type, months: ms });
export default {
  '월 이동은 연도를 넘긴다': () => { eq(c.shift('202601', -1), '202512'); eq(c.shift('202512', 1), '202601'); },
  '원화 기준은 고시값 그대로': () => eq(c.monthValue(data, 'JPY', 'krw', '202401'), 800),
  '달러 기준은 100단위를 반영한다': () => { eq(c.monthValue(data, 'JPY', 'usd', '202401'), 125); eq(c.monthValue(data, 'EUR', 'usd', '202401'), 0.8); },
  '달러 기준의 USD 행은 원/달러': () => eq(c.monthValue(data, 'USD', 'usd', '202401'), 1000),
  '1원 미만 통화는 달러 기준을 내지 않는다': () => { eq(c.monthValue(data, 'UZS', 'usd', '202401'), null); eq(c.monthValue(data, 'UZS', 'krw', '202401'), 0.11); },
  '분기 평균은 월평균의 단순평균': () => eq(c.periodValue(data, 'USD', 'krw', ['202401', '202402', '202403']), { v: 1010, done: true }),
  'YoY·QoQ·전월비': () => {
    near(c.compare(data, 'USD', 'krw', per('m', ['202501']), 'yoy'), 0.12);
    near(c.compare(data, 'USD', 'krw', per('m', ['202402']), 'mom'), 0.01);
    near(c.compare(data, 'USD', 'krw', per('q', ['202404', '202405', '202406']), 'qoq'), 1040 / 1010 - 1);
  },
  '진행 중인 분기는 비교하지 않는다': () => {
    const q4 = ['202610', '202611', '202612'];
    eq(c.periodValue(data, 'USD', 'krw', q4).done, false);
    eq(c.compare(data, 'USD', 'krw', per('q', q4), 'yoy'), null);
  },
  '비교 대상이 없으면 비운다': () => eq(c.compare(data, 'USD', 'krw', per('m', ['202401']), 'yoy'), null),
  '비교는 맞는 칸에만': () => { eq(c.comparisonsFor('m', ['mom', 'qoq', 'yoy']), ['mom', 'yoy']); eq(c.comparisonsFor('y', ['mom', 'qoq', 'yoy']), ['yoy']); },
  '열 순서와 진행 중 기간': () => eq(c.periods(data, st('r=202610-202611&a=q,h,y')).map(p => p.key), ['202610', '202611', '2026q4', '2026h2', '2026y1']),
  '평균 칸을 각 연도의 왼쪽·오른쪽에 모은다': () => {
    const keys = p => c.periods(data, st(`r=202511-202602&a=q,y&p=${p}`)).map(x => x.key);
    eq(keys('mid'), ['202511', '202512', '2025q4', '2025y1', '202601', '202602', '2026q1', '2026y1']);
    eq(keys('left'), ['2025q4', '2025y1', '202511', '202512', '2026q1', '2026y1', '202601', '202602']);
    eq(keys('right'), ['202511', '202512', '2025q4', '2025y1', '202601', '202602', '2026q1', '2026y1']);
    eq(c.periods(data, st('r=202501-202506&a=q,h&p=right')).map(x => x.key).slice(-3), ['2025q1', '2025q2', '2025h1']);
  },
  '그래프 기준은 표와 따로 고른다': () => {
    const s = c.chartSeries(data, st('b=krw&k=usd&g=JPY&r=202401-202401'));
    eq([s.basis, s.series[0].points], ['usd', [125]]);
    eq(c.chartSeries(data, st('b=usd&k=krw&g=JPY&r=202401-202401')).series[0].points, [800]);
  },
  '그래프 기준이 없는 예전 링크는 표 기준을 따른다': () => { eq(st('b=usd').k, 'usd'); eq(st('b=both').k, 'krw'); eq(st('k=x').k, 'krw'); },
  '그래프 기간은 표와 따로 고른다': () => {
    const ms = t => c.chartSeries(data, st(t)).months;
    eq(ms('r=202501-202502&t=same'), ['202501', '202502']);
    eq(ms('r=202501-202502&t=202401-202403'), ['202401', '202402', '202403']);
    eq(ms('r=1&t=all').length, 35);
    eq(ms('r=2&t=1')[0], '202601');
    eq(st('r=1').t, 'same'); eq(st('t=209901-209902').t, 'same');
  },
  '위치가 없는 예전 링크는 기본 위치로 열린다': () => eq(st('c=USD&a=q').p, 'mid'),
  '분기 평균은 표시 기간과 무관하게 석 달 전체': () => eq(c.periods(data, st('r=202603-202603&a=q'))[1].months, ['202601', '202602', '202603']),
  '최근 2년은 달력 기준': () => eq(c.resolveRange(data, '2'), ['202501', '202611']),
  '링크 왕복': () => { const t = 'c=JPY,USD&b=krw&r=202501-202606&m=&a=h&p=left&d=3&x=0&k=usd&t=202402-202403&g=DXY,USD'; eq(c.encodeState(st(t)), t); },
  '손상된 링크는 기본값': () => {
    eq(st('c=ZZZ,<b>&b=x&r=202613-202601&m=foo&a=zz&p=top&d=99&g=NOPE'), st(''));
    eq(st('r=202701-202702').r, '2'); eq(st('c=USD,ZZZ,USD').c, ['USD']);
  },
  '순서 이동': () => { eq(c.move(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']); eq(c.move(['a', 'b'], 0, -1), ['a', 'b']); },
  '그래프는 하나면 실제 값, 여럿이면 100 기준': () => {
    eq(c.chartSeries(data, st('g=USD&r=202401-202402')).series[0].points, [1000, 1010]);
    const s = c.chartSeries(data, st('g=USD,EUR&r=202401-202402')); eq(s.indexed, true); near(s.series[0].points[1], 101);
  },
};
