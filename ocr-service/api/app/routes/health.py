from __future__ import annotations

from fastapi import APIRouter, Request

from ..schemas import HealthResponse, InfoResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health(request: Request) -> HealthResponse:
    engine = request.app.state.engine
    ready = engine.models_ready()
    return HealthResponse(
        status="ok" if ready else "degraded",
        engine=request.app.state.settings.model_package,
        engine_version=engine.version(),
        models_ready=ready,
    )


@router.get("/info", response_model=InfoResponse)
def info(request: Request) -> InfoResponse:
    settings = request.app.state.settings
    engine = request.app.state.engine
    from ..engine import SUPPORTED_EXTENSIONS

    return InfoResponse(
        engine=settings.model_package,
        engine_version=engine.version(),
        backend=settings.backend,
        model_package=settings.model_package,
        weights_dir=str(settings.weights_path),
        models_ready=engine.models_ready(),
        max_upload_mb=settings.max_upload_mb,
        max_pages=settings.max_pages,
        supported_extensions=list(SUPPORTED_EXTENSIONS),
        device="cpu",
    )
