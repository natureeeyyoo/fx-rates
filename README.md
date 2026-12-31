# 주요 통화 환율 추이

https://natureeeyyoo.github.io/fx-rates/

- **환율:** 하나은행 평균환율 조회 > 월평균 > 최초고시 > 매매기준율(58개 통화, 2019년 1월부터).
- **달러인덱스:** Yahoo Finance DX-Y.NYB 일별 종가의 월평균.
- **갱신:** 매월 1일 09:10(KST) 자동. 2~5일에 빠진 값을 다시 확인한다. 직접 돌리려면 Actions > Update and deploy > Run workflow.
- **전월 대비 30% 초과 변동으로 멈췄을 때:** 하나은행에서 값을 확인한 뒤 `accept_moves`를 켜고 다시 실행한다.
- **기본 화면 바꾸기:** 사이트에서 조정 > "기본 화면으로 저장(관리자)" > 열린 양식을 제출. 저장소 주인이 올린 것만 반영된다.

## 파일
`scripts/fetch_rates.py` 수집·검사, `calc.js` 계산·링크, `app.js` 화면, `chart.js` 그래프, `report.js` 엑셀 받기 양식, `xlsx.js` 엑셀 파일 작성

테스트: `python -m unittest discover -s tests`, `node --test tests/calc.test.mjs`
