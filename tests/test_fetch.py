import datetime as dt, json, pathlib, sys, tempfile, unittest
from unittest import mock
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "scripts"))
import fetch_rates as f

NOW = dt.datetime(2027, 1, 1, 9, 10)
FULL = {"USD": 1330.79, "JPY": 824.22, **{f"A{chr(65+i//26)}{chr(65+i%26)}": 10.0 + i for i in range(56)}}


def page(rates, head="기준일 : 2026년12월01일 &nbsp;~&nbsp; 2026년12월31일 고시회차 : 최초"):
    rows = "".join(f"<tr><td><a>나라 {c}</a></td>" + "<td>1.00</td>" * 5 + f"<td>{v:,.2f}</td><td>1.0</td><td>1.0</td></tr>" for c, v in rates.items())
    return f"<p>{head}</p><table><tr><th>통화</th></tr>{rows}</table>"


class Dates(unittest.TestCase):
    def test_month_end(self):
        self.assertEqual(f.month_range("202609"), ("20260901", "20260930"))
        self.assertEqual(f.month_range("202402"), ("20240201", "20240229"))

    def test_january_gets_december(self):
        self.assertEqual(f.target_month(dt.date(2027, 1, 1)), "202612")
        self.assertEqual(f.months_between("202611", "202702"), ["202611", "202612", "202701", "202702"])


class Parse(unittest.TestCase):
    def test_reads_base_rate(self):
        rates, names = f.parse(page({"USD": 1330.79}), "202612")
        self.assertEqual((rates, names), ({"USD": 1330.79}, {"USD": "나라"}))

    def test_rejects_empty_wrong_month_or_final_quote(self):
        for bad in ("", page({"USD": 1.0}).replace("최초", "최종"), page({"USD": 1.0}).replace("12월", "11월")):
            with self.assertRaises(f.DataError):
                f.parse(bad, "202612")


class Validate(unittest.TestCase):
    def test_missing_currency(self):
        with self.assertRaises(f.DataError):
            f.validate("202612", {k: v for k, v in FULL.items() if k != "JPY"}, FULL)

    def test_big_move_needs_accept(self):
        new = {**FULL, "USD": 2000.0}
        with self.assertRaises(f.DataError):
            f.validate("202612", new, FULL)
        f.validate("202612", new, FULL, accept_moves=True)

    def test_rounding_of_tiny_values_is_not_a_move(self):
        f.validate("202612", {**FULL, "UZS": 0.15}, {**FULL, "UZS": 0.11})


class Update(unittest.TestCase):
    def setUp(self):
        self.path = pathlib.Path(tempfile.mkdtemp()) / "rates.json"
        months = {m: FULL for m in f.months_between(f.FIRST, "202611")}
        self.path.write_text(json.dumps({"updated": "x", "currencies": [], "months": months,
                                         "dxy": {m: 100.0 for m in months}}), "utf-8")

    def run_update(self, body, dxy=None):
        with mock.patch.object(f, "fetch_page", return_value=body), \
             mock.patch.object(f, "fetch_dxy", side_effect=dxy or OSError("down")):
            return f.update(self.path, NOW.date(), NOW)

    def test_adds_month_then_idempotent_and_dxy_filled_later(self):
        self.assertTrue(self.run_update(page(FULL)))
        data = json.loads(self.path.read_text("utf-8"))
        self.assertEqual(data["months"]["202612"]["USD"], 1330.79)
        self.assertNotIn("202612", data["dxy"])
        before = self.path.read_bytes()
        self.assertFalse(self.run_update(page(FULL)))
        self.assertEqual(before, self.path.read_bytes())
        self.assertTrue(self.run_update(page(FULL), lambda a, b: {b: 105.8}))
        self.assertEqual(json.loads(self.path.read_text("utf-8"))["dxy"]["202612"], 105.8)

    def test_failure_leaves_file(self):
        before = self.path.read_bytes()
        with self.assertRaises(f.DataError):
            self.run_update("")
        self.assertEqual(before, self.path.read_bytes())

    def test_partial_dxy_month_dropped(self):
        t = [int(dt.datetime(2026, 12, d, tzinfo=dt.timezone.utc).timestamp()) for d in range(1, 11)]
        self.assertEqual(f.dxy_monthly(t, [100.0] * 10, "202612", "202612"), {})


if __name__ == "__main__":
    unittest.main()
