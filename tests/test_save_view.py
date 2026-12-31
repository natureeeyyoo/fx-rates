import json, pathlib, sys, unittest
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from save_view import extract

CODES = {"USD", "JPY"}
OK = "c=USD,JPY&b=both&r=2&m=yoy&a=q,y&d=2&x=1&g=USD,DXY"
body = lambda v: f"### 화면 설정\n\n{v}\n"


class SaveView(unittest.TestCase):
    def test_accepts_site_format(self):
        for v in (OK, OK.replace("&d=", "&p=left&d="), OK.replace("&g=", "&k=usd&g="), OK.replace("&g=", "&k=usd&t=202401-202612&g="), "c=USD&b=krw&r=202501-202612&m=&a=&d=0&x=0&g="):
            self.assertEqual(extract(body(v), CODES), v)

    def test_current_default_is_valid(self):
        codes = {c["code"] for c in json.loads((ROOT / "data/rates.json").read_text("utf-8"))["currencies"]}
        v = json.loads((ROOT / "config/default-view.json").read_text("utf-8"))["view"]
        self.assertEqual(extract(body(v), codes), v)

    def test_rejects(self):
        for v in ("", OK + "&z=1", OK.replace("&d=", "&p=top&d="), OK.replace("&g=", "&k=eur&g="), OK.replace("&g=", "&t=x&g="), OK.replace("USD,JPY", "USD,ZZZ"), OK.replace("r=2", "r=202613-202701"), "<script>"):
            with self.assertRaises(ValueError):
                extract(body(v), CODES)


if __name__ == "__main__":
    unittest.main()
