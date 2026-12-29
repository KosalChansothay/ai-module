from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool

from ..engine import SUPPORTED_EXTENSIONS, EngineUnavailableError
from ..schemas import OcrResponse

router = APIRouter(tags=["ocr"])


@router.post("/api/ocr", response_model=OcrResponse)
async def run_ocr(
    request: Request,
    file: UploadFile = File(...),
    include_blocks: bool = Form(True),
) -> OcrResponse:
    settings = request.app.state.settings
    engine = request.app.state.engine

    file_name = file.filename or "upload"
    extension = Path(file_name).suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=(
                f"Unsupported file type '{extension or 'unknown'}'. "
                f"Supported: {', '.join(SUPPORTED_EXTENSIONS)}"
            ),
        )

    data = await file.read(settings.max_upload_bytes + 1)
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Files must be {settings.max_upload_mb} MB or smaller.",
        )

    if not engine.models_ready():
        raise HTTPException(
            status_code=503,
            detail="OCRia-nano weights are missing. Run `uv run python scripts/pull_models.py`.",
        )

    try:
        result = await run_in_threadpool(
            engine.process, data, file_name, include_blocks=include_blocks
        )
    except EngineUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - runtime failure
        raise HTTPException(status_code=500, detail=f"OCR failed: {exc}") from exc

    return OcrResponse(**result)
