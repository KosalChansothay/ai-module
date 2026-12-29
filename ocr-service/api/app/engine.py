from __future__ import annotations

import base64
import dataclasses
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

from .config import Settings, get_settings

SUPPORTED_EXTENSIONS = [
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".bmp",
    ".tif",
    ".tiff",
    ".gif",
    ".pdf",
]

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff", ".gif"}


class EngineUnavailableError(RuntimeError):
    pass


def _to_jsonable(value: Any) -> Any:
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return _to_jsonable(dataclasses.asdict(value))
    if isinstance(value, dict):
        return {str(key): _to_jsonable(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_jsonable(item) for item in value]
    if isinstance(value, float):
        return round(value, 3)
    if isinstance(value, bytes):
        return base64.b64encode(value).decode("ascii")
    return value


class OcrEngine:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.settings.liteparse_model_dir.mkdir(parents=True, exist_ok=True)
        os.environ["LITEPARSE_MODEL_DIR"] = str(self.settings.liteparse_model_dir)
        self._lock = threading.Lock()
        self._json_parser: Any = None
        self._markdown_parser: Any = None
        self._screenshot_parser: Any = None
        self._version: str | None = None
        self._ready_checked = False
        self._ready = False

    def _load_liteparse(self) -> Any:
        try:
            import liteparse
        except ImportError as exc:  # pragma: no cover - environment issue
            raise EngineUnavailableError(
                "liteparse is not installed. Run `uv sync` in ocr-service."
            ) from exc
        return liteparse

    def models_ready(self) -> bool:
        if self._ready_checked:
            return self._ready
        self._ready_checked = True
        self._load_liteparse()
        try:
            from liteparse import models

            installed = models.list()
        except Exception:
            installed = []
        for model in installed:
            if model.name == self.settings.model_package and model.complete:
                self._version = getattr(model, "version", None)
                self._ready = True
                break
        return self._ready

    def version(self) -> str | None:
        if not self._ready_checked:
            self.models_ready()
        return self._version

    def _ensure_parsers(self) -> None:
        if self._json_parser is not None:
            return
        if not self.models_ready():
            raise EngineUnavailableError(
                "OCRia-nano weights are missing. Run `uv run python scripts/pull_models.py`."
            )
        liteparse = self._load_liteparse()
        common = dict(
            ocr_backend=self.settings.backend,
            max_pages=self.settings.max_pages,
            num_workers=1,
            quiet=True,
        )
        self._json_parser = liteparse.LiteParse(
            output_format="json", extract_blocks=True, **common
        )
        self._markdown_parser = liteparse.LiteParse(output_format="markdown", **common)
        self._screenshot_parser = liteparse.LiteParse(quiet=True, dpi=150)

    def process(
        self,
        data: bytes,
        file_name: str,
        *,
        include_blocks: bool = True,
    ) -> dict[str, Any]:
        suffix = Path(file_name).suffix.lower() or ".bin"
        tmp_path: Path | None = None
        started = time.perf_counter()
        with self._lock:
            self._ensure_parsers()
            try:
                with tempfile.NamedTemporaryFile(
                    prefix="ocr-", suffix=suffix, delete=False
                ) as handle:
                    handle.write(data)
                    tmp_path = Path(handle.name)

                json_result = self._json_parser.parse(tmp_path)
                pages: list[dict[str, Any]] = []
                for page in json_result.pages:
                    pages.append(
                        {
                            "page_num": page.page_num,
                            "page_label": page.page_label,
                            "width": round(float(page.width), 3),
                            "height": round(float(page.height), 3),
                            "text": page.text,
                            "blocks": _to_jsonable(page.blocks or [])
                            if include_blocks
                            else [],
                            "text_items": _to_jsonable(page.text_items or []),
                        }
                    )

                markdown_result = self._markdown_parser.parse(tmp_path)
                page_count = len(pages) or int(json_result.total_pages or 0)

                preview_pages: list[dict[str, Any]] = []
                if suffix == ".pdf" and page_count > 0:
                    numbers = list(range(1, min(page_count, self.settings.max_pages) + 1))
                    shots = self._screenshot_parser.screenshot(
                        tmp_path, page_numbers=numbers
                    )
                    for shot in shots:
                        preview_pages.append(
                            {
                                "page_num": shot.page_num,
                                "width": int(shot.width),
                                "height": int(shot.height),
                                "mime": "image/png",
                                "data": base64.b64encode(shot.image_bytes).decode("ascii"),
                            }
                        )
            finally:
                if tmp_path is not None:
                    try:
                        tmp_path.unlink(missing_ok=True)
                    except OSError:
                        pass

        duration_ms = int(round((time.perf_counter() - started) * 1000))
        version = self.version()
        return {
            "file_name": file_name,
            "engine": self.settings.model_package,
            "engine_version": version,
            "duration_ms": duration_ms,
            "page_count": page_count,
            "text": json_result.text or "",
            "markdown": markdown_result.text or "",
            "json": {
                "engine": self.settings.model_package,
                "engine_version": version,
                "backend": self.settings.backend,
                "page_count": page_count,
                "pages": pages,
            },
            "preview_pages": preview_pages,
        }
