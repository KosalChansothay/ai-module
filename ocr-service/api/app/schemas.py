from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    engine: str
    engine_version: str | None = None
    models_ready: bool


class InfoResponse(BaseModel):
    engine: str
    engine_version: str | None = None
    backend: str
    model_package: str
    weights_dir: str
    models_ready: bool
    max_upload_mb: int
    max_pages: int
    supported_extensions: list[str]
    device: str


class PreviewPage(BaseModel):
    page_num: int
    width: int
    height: int
    mime: str
    data: str


class OcrResponse(BaseModel):
    file_name: str
    engine: str
    engine_version: str | None = None
    duration_ms: int
    page_count: int
    text: str
    markdown: str
    json: dict[str, Any]
    preview_pages: list[PreviewPage]
