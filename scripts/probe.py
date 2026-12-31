import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from fetch_rates import fetch_month
r = fetch_month("202611"); print(len(r), r["USD"]); assert r["USD"] == 1340.60
