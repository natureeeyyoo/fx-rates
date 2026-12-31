"""하나은행 월평균(최초고시) 매매기준율과 달러인덱스 월평균을 data/rates.json에 쌓는다."""
import calendar
import datetime as dt
import html
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "rates.json"
HANA = "https://www.kebhana.com/cms/rate/wpfxd651_06i_01.do"
REFERER = "https://www.kebhana.com/cms/rate/index.do?contentUrl=/cms/rate/wpfxd651_06i.do"
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB"
UA = "Mozilla/5.0"
FIRST = "201901"
PER_100 = {"JPY", "IDR", "VND"}
MAX_MOVE = 0.30
KST = dt.timezone(dt.timedelta(hours=9))


class DataError(Exception):
    pass


def month_range(ym):
    y, m = int(ym[:4]), int(ym[4:])
    return ym + "01", f"{ym}{calendar.monthrange(y, m)[1]:02d}"


def target_month(today):
    """오늘 기준으로 이미 끝난 가장 최근 달."""
    last = today.replace(day=1) - dt.timedelta(days=1)
    return last.strftime("%Y%m")


def months_between(first, last):
    y, m, out = int(first[:4]), int(first[4:]), []
    while f"{y}{m:02d}" <= last:
        out.append(f"{y}{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _text(cell):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", cell))).strip()


def parse(page, ym):
    """조회 결과에서 ({코드: 매매기준율}, {코드: 이름})을 꺼낸다. 기간·회차가 다르면 거부한다."""
    text = _text(page).replace(" ", "")
    start, end = month_range(ym)
    ko = lambda d: f"{d[:4]}년{d[4:6]}월"
    m = re.search(r"기준일:(\d{4}년\d{2}월)\d{2}일~(\d{4}년\d{2}월)\d{2}일고시회차:(\S\S)", text)
    if not m or m.groups() != (ko(start), ko(end), "최초"):
        raise DataError(f"{ym}: 조회 기간 또는 고시회차를 확인할 수 없음")
    rates, names = {}, {}
    for row in re.findall(r"<tr.*?</tr>", page, re.S):
        cells = [_text(c) for c in re.findall(r"<td.*?</td>", row, re.S)]
        if len(cells) != 9:
            continue
        hit = re.fullmatch(r"(.+?) ([A-Z]{3})(?: ?\(100\))?", cells[0])
        if not hit or not re.fullmatch(r"[\d,]+\.\d+", cells[6]):
            raise DataError(f"{ym}: 읽을 수 없는 행 {cells[0]!r} {cells[6]!r}")
        rates[hit[2]] = float(cells[6].replace(",", ""))
        names[hit[2]] = hit[1]
    return rates, names


def _open(req):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except OSError:
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))


def fetch_page(ym):
    start, end = month_range(ym)
    form = dict(ajax="true", curCd="", tmpInqStrDt=start, pbldDvCd="1", pbldSqn="", inqStrDt=start,
                inqEndDt=end, inqKindCd="2", inqDvCd="2", tmpInqStrDtY_m=ym[:4], tmpInqStrDtM_m=ym[4:],
                tmpPbldDvCd="1", hid_key_data="", requestTarget="searchContentDiv")
    return _open(urllib.request.Request(HANA, urllib.parse.urlencode(form).encode(), {
        "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", "Referer": REFERER}))


def fetch_month(ym):
    return parse(fetch_page(ym), ym)[0]


def fetch_dxy(first, last):
    """일별 종가의 월평균. 끝까지 채워진 달만 돌려준다."""
    p1 = dt.datetime.strptime(first, "%Y%m").replace(tzinfo=dt.timezone.utc)
    p2 = dt.datetime.strptime(month_range(last)[1], "%Y%m%d").replace(tzinfo=dt.timezone.utc) + dt.timedelta(days=1)
    url = f"{YAHOO}?interval=1d&period1={int(p1.timestamp())}&period2={int(p2.timestamp())}"
    result = json.loads(_open(urllib.request.Request(url, headers={"User-Agent": UA})))["chart"]["result"][0]
    return dxy_monthly(result["timestamp"], result["indicators"]["quote"][0]["close"], first, last)


def dxy_monthly(stamps, closes, first, last):
    days = {}
    for t, c in zip(stamps, closes):
        if c is not None:
            days[dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y%m%d")] = c
    out = {}
    for ym in months_between(first, last):
        got = [v for d, v in days.items() if d.startswith(ym)]
        if len(got) >= 17:
            out[ym] = round(sum(got) / len(got), 2)
    return out


def validate(ym, new, prev, accept_moves=False):
    """이상하면 DataError. prev는 직전 달의 {코드: 값}."""
    missing = sorted(set(prev) - set(new))
    if len(new) < 40 or (missing and not accept_moves):
        raise DataError(f"{ym}: 통화 누락 {missing} (받은 통화 {len(new)}개). 고시가 중단된 통화라면 accept_moves로 다시 실행")
    if any(v <= 0 for v in new.values()):
        raise DataError(f"{ym}: 0 이하 환율")
    moves = [f"{c} {prev[c]}→{v}" for c, v in new.items()
             if c in prev and abs(v / prev[c] - 1) > MAX_MOVE and abs(v - prev[c]) > 0.05]
    if moves and not accept_moves:
        raise DataError(f"{ym}: 전월 대비 {MAX_MOVE:.0%} 초과 변동 {moves}. 맞는 값이면 accept_moves로 다시 실행")


def merge(data, months, names, dxy, now):
    """바뀐 것이 있을 때만 updated를 고친다. (새 data, 변경 여부)"""
    out = {**data, "months": dict(sorted({**data["months"], **months}.items())),
           "dxy": dict(sorted({**dxy, **data["dxy"]}.items()))}
    if names:
        out["currencies"] = [{"code": c, "name": n, "unit": 100 if c in PER_100 else 1} for c, n in names.items()]
    changed = any(out[k] != data[k] for k in ("months", "dxy", "currencies"))
    if changed:
        out["updated"] = now.strftime("%Y-%m-%d %H:%M")
    return out, changed


def update(path, today, now, last=None, accept_moves=False):
    data = json.loads(path.read_text("utf-8")) if path.exists() else \
        {"updated": None, "currencies": [], "months": {}, "dxy": {}}
    last = last or target_month(today)
    first_run = not data["months"]
    todo = [m for m in months_between(FIRST, last) if m not in data["months"]]
    if last not in todo:
        todo.append(last)  # 이미 받은 달도 다시 확인한다
    with ThreadPoolExecutor(4) as pool:
        got = dict(zip(todo, pool.map(lambda m: parse(fetch_page(m), m), todo)))
    months = {}
    for ym in todo:
        prev_keys = [m for m in {**data["months"], **months} if m < ym]
        prev = {**data["months"], **months}[max(prev_keys)] if prev_keys else {}
        validate(ym, got[ym][0], prev, accept_moves or first_run)
        months[ym] = got[ym][0]
    dxy, need = {}, [m for m in months_between(FIRST, target_month(today)) if m not in data["dxy"]]
    if need:
        try:
            dxy = fetch_dxy(need[0], need[-1])
        except Exception as e:  # 달러인덱스 실패가 환율 갱신을 막지 않는다
            print(f"::warning::달러인덱스 수집 실패, 다음 실행 때 다시 시도: {e}")
    data, changed = merge(data, months, got[last][1], dxy, now)
    if changed:
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace('},"', '},\n"') + "\n", "utf-8", newline="\n")
    print(f"{last} 확인, 변경 {'있음' if changed else '없음'}, 환율 {len(data['months'])}개월, 달러인덱스 {len(data['dxy'])}개월")
    return changed


if __name__ == "__main__":
    now = dt.datetime.now(KST)
    through = next((a.split("=")[1] for a in sys.argv if a.startswith("--through=")), None)
    try:
        update(DATA, now.date(), now, through, "--accept-moves" in sys.argv)
    except DataError as e:
        sys.exit(f"::error::{e}")
