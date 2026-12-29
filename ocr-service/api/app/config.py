from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT / ".env",
        env_file_encoding="utf-8",
        env_prefix="OCR_",
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = 8791
    weights_dir: str = "weights"
    model_package: str = "ocria-nano"
    backend: str = "ocria-nano"
    max_upload_mb: int = 25
    max_pages: int = 20
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def weights_path(self) -> Path:
        path = Path(self.weights_dir)
        return path if path.is_absolute() else (ROOT / path)

    @property
    def liteparse_model_dir(self) -> Path:
        return self.weights_path / "liteparse"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
