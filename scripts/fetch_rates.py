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
