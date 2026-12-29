import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "api") not in sys.path:
    sys.path.insert(0, str(ROOT / "api"))

from fastapi.testclient import TestClient  # noqa: E402

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

SAMPLE = Path(__file__).parent / "data" / "sample.png"
SAMPLE_PDF = Path(__file__).parent / "data" / "sample.pdf"


def make_client(**settings_overrides) -> TestClient:
    return TestClient(create_app(Settings(**settings_overrides)))


def test_health_and_info() -> None:
    client = make_client()
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["models_ready"] is True
    assert body["engine"] == "ocria-nano"
    assert body["engine_version"] == "1.5.2"

    info = client.get("/info")
    assert info.status_code == 200
    info_body = info.json()
    assert info_body["backend"] == "ocria-nano"
    assert info_body["device"] == "cpu"
    assert ".png" in info_body["supported_extensions"]
    assert info_body["max_upload_mb"] == 25


def test_unsupported_extension() -> None:
    client = make_client()
    response = client.post(
        "/api/ocr", files={"file": ("notes.txt", b"hello", "text/plain")}
    )
    assert response.status_code == 415
    assert "Unsupported file type" in response.json()["detail"]


def test_empty_file() -> None:
    client = make_client()
    response = client.post("/api/ocr", files={"file": ("empty.png", b"", "image/png")})
    assert response.status_code == 400


def test_missing_weights_returns_503(tmp_path: Path) -> None:
    client = make_client(weights_dir=str(tmp_path))
    assert client.get("/health").json()["models_ready"] is False
    response = client.post(
        "/api/ocr", files={"file": ("sample.png", SAMPLE.read_bytes(), "image/png")}
    )
    assert response.status_code == 503


def test_ocr_sample_image() -> None:
    client = make_client()
    response = client.post(
        "/api/ocr", files={"file": ("sample.png", SAMPLE.read_bytes(), "image/png")}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["file_name"] == "sample.png"
    assert body["engine"] == "ocria-nano"
    assert body["page_count"] == 1
    assert body["duration_ms"] > 0
    assert "Kiri" in body["text"]
    assert len(body["markdown"]) > 0
    assert body["preview_pages"] == []

    page = body["json"]["pages"][0]
    assert page["page_num"] == 1
    assert page["width"] > 0 and page["height"] > 0
    assert len(page["text_items"]) > 0
    assert len(page["blocks"]) > 0
    item = page["text_items"][0]
    for key in ("text", "x", "y", "width", "height", "confidence"):
        assert key in item
    block = page["blocks"][0]
    assert "kind" in block
    assert set(block["bbox"].keys()) == {"x", "y", "width", "height"}

def test_ocr_pdf_returns_preview_page() -> None:
    client = make_client()
    response = client.post(
        "/api/ocr",
        files={"file": ("sample.pdf", SAMPLE_PDF.read_bytes(), "application/pdf")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["page_count"] == 1
    assert "Hello OCR" in body["text"]
    page = body["json"]["pages"][0]
    assert page["width"] == 612.0 and page["height"] == 792.0
    assert len(body["preview_pages"]) == 1
    preview = body["preview_pages"][0]
    assert preview["page_num"] == 1
    assert preview["mime"] == "image/png"
    assert preview["width"] > 0 and preview["height"] > 0
    assert len(preview["data"]) > 100
