"""The static demo's fixtures (backend/scripts/export_demo_fixtures.py): synthetic sources only, and up to date."""

import csv
import importlib.util
import io
import json
import math
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "backend" / "scripts" / "export_demo_fixtures.py"
DEMO_DIR = ROOT / "frontend" / "public" / "demo"


def load_script():
    spec = importlib.util.spec_from_file_location("export_demo_fixtures", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def script():
    return load_script()


@pytest.fixture(scope="module")
def rendered(script):
    return script.render()


def test_inputs_are_only_the_two_synthetic_sources(script):
    assert script.INPUTS == (ROOT / "data" / "sample_transactions.csv", ROOT / "backend" / "tests" / "bca_fixture.py")
    assert script.OUT == DEMO_DIR


def test_script_opens_no_other_project_file(script, monkeypatch):
    """Every file opened while rendering (audit hook: catches pandas, pathlib and C-level opens) is
    an INPUT, backend code, or outside the project (the venv, the standard library)."""
    monkeypatch.setenv("MODEL_PATH", str(ROOT / "models" / "personal.joblib"))  # must be ignored
    opened: list[Path] = []
    active = [True]

    def hook(event, args):
        if active[0] and event == "open" and isinstance(args[0], (str, bytes, Path)):
            path = args[0].decode() if isinstance(args[0], bytes) else str(args[0])
            opened.append(Path(path).resolve())

    sys.addaudithook(hook)  # audit hooks cannot be removed; `active` switches this one off
    try:
        script.render()
    finally:
        active[0] = False

    venv = ROOT / ".venv"
    in_project = [p for p in opened if p.is_relative_to(ROOT) and not p.is_relative_to(venv)]
    assert set(script.INPUTS) <= set(in_project), "the script no longer reads its inputs; is the hook working?"
    for path in in_project:
        is_code = path.is_relative_to(ROOT / "backend") and path.suffix in {".py", ".pyc"}
        assert path in script.INPUTS or is_code, f"opened a non-synthetic project file: {path}"
    for private in ("data/raw", "data/labels", "models"):
        assert not any(p.is_relative_to(ROOT / private) for p in opened)


def _close(a, b, path="$"):
    """JSON values equal, floats within 1e-6 (model confidences can differ in the last bits by machine)."""
    if isinstance(a, float) or isinstance(b, float):
        assert isinstance(a, (int, float)) and isinstance(b, (int, float)), path
        assert math.isclose(a, b, rel_tol=1e-6, abs_tol=1e-6), f"{path}: {a} != {b}"
    elif isinstance(a, dict):
        assert isinstance(b, dict) and a.keys() == b.keys(), path
        for key in a:
            _close(a[key], b[key], f"{path}.{key}")
    elif isinstance(a, list):
        assert isinstance(b, list) and len(a) == len(b), path
        for i, (x, y) in enumerate(zip(a, b)):
            _close(x, y, f"{path}[{i}]")
    else:
        assert a == b, f"{path}: {a!r} != {b!r}"


def test_committed_fixtures_are_up_to_date(script, rendered):
    """Fails after a classifier, insights or report change until the script is re-run."""
    committed = {p.name: p.read_bytes() for p in DEMO_DIR.iterdir() if p.is_file()}
    assert set(committed) == set(rendered), "re-run backend/scripts/export_demo_fixtures.py"
    for name, content in rendered.items():
        if name.endswith(".json"):
            _close(json.loads(content), json.loads(committed[name]), name)


def test_committed_reports_match_the_committed_rows(script):
    """The reports are pure formatting of the fixture rows, so they must be byte-identical when
    rebuilt from the committed JSON (no model involved, so this holds on any machine)."""
    from fastapi.testclient import TestClient

    import app.main

    classified = {p.name: p.read_bytes() for p in DEMO_DIR.glob("*.json")}
    with TestClient(app.main.app) as client:
        reports = script.build_reports(client, classified)
    for name, content in reports.items():
        assert (DEMO_DIR / name).read_bytes() == content, f"{name} is out of date"


def test_render_is_deterministic(script, rendered):
    assert script.render() == rendered


def test_write_replaces_the_folder_contents(script, rendered, tmp_path):
    (tmp_path / "old.json").write_text("{}")
    script.write(rendered, tmp_path)
    assert sorted(p.name for p in tmp_path.iterdir()) == sorted(rendered)


def test_fixtures_cover_both_samples_languages_and_formats(rendered):
    for sample in ("sample-csv", "sample-pdf"):
        for lang in ("en", "id"):
            data = json.loads(rendered[f"{sample}.{lang}.json"])
            assert data["rows"] and data["summary"]["total_rows"] == len(data["rows"])
            assert data["insights"]["disclaimer"]
            assert rendered[f"{sample}.report.{lang}.pdf"].startswith(b"%PDF-")
            assert rendered[f"{sample}.report.{lang}.xlsx"].startswith(b"PK")
        report = list(csv.reader(io.StringIO(rendered[f"{sample}.report.csv"].decode("utf-8"))))
        assert len(report) > 1
    # The PDF sample has money in (a salary), so the demo shows a full 50/30/20 with income.
    pdf = json.loads(rendered["sample-pdf.en.json"])
    assert pdf["summary"]["money_in_total"] > 0
    assert json.loads(rendered["sample-csv.id.json"])["insights"]["disclaimer"] != pdf["insights"]["disclaimer"]


def test_reports_carry_the_fixed_date_not_today(script, rendered):
    import zipfile

    for name, content in rendered.items():
        if name.endswith(".xlsx"):
            with zipfile.ZipFile(io.BytesIO(content)) as z:
                core = z.read("docProps/core.xml").decode()
                assert script.GENERATED.isoformat() in core
                assert all(info.date_time == (1980, 1, 1, 0, 0, 0) for info in z.infolist())
