"""Write the static demo's canned API responses into frontend/public/demo/.

The public demo (GitHub Pages, `npm run build:demo`) has no backend. Its data comes from here:
the real API, run in-process on the two synthetic sources only (INPUTS), with the shipped
synthetic model. It never reads data/raw, data/labels or models/, and ignores MODEL_PATH.

For each sample it writes the classify response (rows, summary and insights) in English and
Indonesian, and the reports the demo serves for download (CSV once, Excel and PDF per language).
The output is deterministic: the reports' "generated" date is GENERATED, the PDF and Excel
timestamps are fixed, and floats are rounded, so re-running gives no diff.
Run after changing the classifier, insights or reports (a test fails until you do):
    .venv\\Scripts\\python backend/scripts/export_demo_fixtures.py
"""

import datetime
import importlib.util
import io
import json
import os
import re
import sys
import zipfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

SAMPLE_CSV = ROOT / "data" / "sample_transactions.csv"
BCA_FIXTURE = BACKEND_DIR / "tests" / "bca_fixture.py"  # builds the synthetic BCA PDF in memory
# The only files this script reads. A test checks every file it opens against this list.
INPUTS = (SAMPLE_CSV, BCA_FIXTURE)
OUT = ROOT / "frontend" / "public" / "demo"

GENERATED = datetime.date(2026, 9, 30)  # the reports' "generated" date, fixed for a stable output
LANGS = ("en", "id")
REPORT_FORMATS = ("csv", "xlsx", "pdf")
THRESHOLD = 0.6  # REVIEW_THRESHOLD in frontend/src/lib/api.ts
FLOAT_DIGITS = 6  # model confidences can differ in the last bits between machines


def load_bca_fixture():
    spec = importlib.util.spec_from_file_location("demo_bca_fixture", BCA_FIXTURE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def samples() -> dict[str, tuple[bytes, str]]:
    """{sample name: (file bytes, content type)}, the names the frontend's lib/demo.ts uses."""
    return {
        "sample-csv": (SAMPLE_CSV.read_bytes(), "text/csv"),
        "sample-pdf": (load_bca_fixture().make_bca_pdf(), "application/pdf"),
    }


def rounded(value):
    if isinstance(value, float):
        return round(value, FLOAT_DIGITS)
    if isinstance(value, dict):
        return {k: rounded(v) for k, v in value.items()}
    if isinstance(value, list):
        return [rounded(v) for v in value]
    return value


def dump_json(data) -> bytes:
    return (json.dumps(data, ensure_ascii=False, indent=1) + "\n").encode("utf-8")


class _FixedDate(datetime.date):
    @classmethod
    def today(cls):
        return GENERATED


def _fixed_xlsx(content: bytes) -> bytes:
    """The workbook with fixed zip entry times and document dates (openpyxl stamps the time of saving)."""
    stamp = f"{GENERATED.isoformat()}T00:00:00Z"
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            data = src.read(info.filename)
            if info.filename == "docProps/core.xml":
                data = re.sub(rb"(<dcterms:(created|modified)[^>]*>)[^<]*", rb"\g<1>" + stamp.encode(), data)
            dst.writestr(zipfile.ZipInfo(info.filename, date_time=(1980, 1, 1, 0, 0, 0)), data,
                         compress_type=zipfile.ZIP_DEFLATED)
    return out.getvalue()


def classify_samples(client) -> dict[str, bytes]:
    """{file name: JSON bytes} with the classify response for each sample and language."""
    files = {}
    for name, (raw, content_type) in samples().items():
        for lang in LANGS:
            res = client.post(f"/api/classify?threshold={THRESHOLD}&lang={lang}", content=raw,
                              headers={"Content-Type": content_type})
            res.raise_for_status()
            files[f"{name}.{lang}.json"] = dump_json(rounded(res.json()))
    return files


def build_reports(client, classified: dict[str, bytes]) -> dict[str, bytes]:
    """{file name: bytes} with the reports for each sample, built from the rows in `classified`.
    Pure formatting of those rows, so the same JSON always gives the same files on any machine."""
    from reportlab import rl_config

    import app.reports

    files = {}
    original_date, original_invariant = app.reports.date, rl_config.invariant
    app.reports.date, rl_config.invariant = _FixedDate, 1  # no timestamps or random IDs in the PDF
    try:
        for name in sorted({key.split(".")[0] for key in classified}):
            for lang in LANGS:
                rows = json.loads(classified[f"{name}.{lang}.json"])["rows"]
                for fmt in REPORT_FORMATS:
                    if fmt == "csv" and lang != "en":
                        continue  # the CSV report is a machine format, English in every language
                    res = client.post(f"/api/report?format={fmt}&lang={lang}", json={"rows": rows})
                    res.raise_for_status()
                    content = _fixed_xlsx(res.content) if fmt == "xlsx" else res.content
                    files[f"{name}.report.csv" if fmt == "csv" else f"{name}.report.{lang}.{fmt}"] = content
    finally:
        app.reports.date, rl_config.invariant = original_date, original_invariant
    return files


def render() -> dict[str, bytes]:
    """Every demo file, {file name: bytes}, built in memory."""
    os.environ.pop("MODEL_PATH", None)  # the shipped synthetic model only
    from fastapi.testclient import TestClient

    import app.main

    assert app.main.SAMPLE_CSV == SAMPLE_CSV, "the API trains on a different sample than INPUTS lists"
    with TestClient(app.main.app) as client:
        assert client.app.state.model_kind == "synthetic"
        classified = classify_samples(client)
        return {**classified, **build_reports(client, classified)}


def write(files: dict[str, bytes], out: Path = OUT) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for stale in out.iterdir():
        if stale.is_file() and stale.name not in files:
            stale.unlink()
    for name, content in files.items():
        (out / name).write_bytes(content)


def main() -> int:
    files = render()
    write(files)
    print(f"Wrote {len(files)} files to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
