"""'기본 화면 저장' 이슈의 설정을 검사해 config/default-view.json에 저장한다."""
import json
import os
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MONTH = r"\d{4}(?:0[1-9]|1[0-2])"
SHAPE = re.compile(
    rf"c=(?P<c>[A-Z]{{3}}(?:,[A-Z]{{3}})*)&b=(?:both|usd|krw)&r=(?:[1-9]|{MONTH}-{MONTH})"
    rf"&m=(?:(?:mom|qoq|yoy)(?:,(?:mom|qoq|yoy))*)?&a=(?:[qhy](?:,[qhy])*)?(?:&p=(?:mid|left|right))?&d=[0-4]&x=[01](?:&k=(?:krw|usd))?(?:&t=(?:same|all|[1-9]|{MONTH}-{MONTH}))?&g=(?P<g>(?:[A-Z]{{3}}(?:,[A-Z]{{3}})*)?)")


def extract(body, codes):
    m = re.search(r"^### 화면 설정\s+(\S+)\s*$", body or "", re.M)
    view = m and SHAPE.fullmatch(m[1])
    if not view:
        raise ValueError("화면 설정을 읽을 수 없습니다. 사이트의 버튼으로 다시 열어 주세요.")
    unknown = set(view["c"].split(",")) - codes | set(filter(None, view["g"].split(","))) - codes - {"DXY"}
    if unknown:
        raise ValueError(f"없는 통화입니다: {', '.join(sorted(unknown))}")
    return m[1]


if __name__ == "__main__":
    issue = json.loads(pathlib.Path(os.environ["GITHUB_EVENT_PATH"]).read_text("utf-8"))["issue"]
    if issue["user"]["login"] != os.environ["GITHUB_REPOSITORY_OWNER"]:
        sys.exit("저장소 주인이 올린 이슈가 아닙니다.")
    codes = {c["code"] for c in json.loads((ROOT / "data/rates.json").read_text("utf-8"))["currencies"]}
    try:
        view = extract(issue["body"], codes)
    except ValueError as e:
        sys.exit(f"::error::{e}")
    (ROOT / "config/default-view.json").write_text(json.dumps({"view": view}) + "\n", "utf-8", newline="\n")
    print("저장:", view)
