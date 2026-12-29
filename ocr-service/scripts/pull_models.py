"""Fetch the OCRia-nano model package into ocr-service/weights/liteparse."""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEIGHTS_DIR = ROOT / "weights" / "liteparse"
MODEL_PACKAGE = os.environ.get("OCR_MODEL_PACKAGE", "ocria-nano")


def main() -> int:
    WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
    os.environ["LITEPARSE_MODEL_DIR"] = str(WEIGHTS_DIR)

    try:
        from liteparse import models
    except ImportError:
        print("liteparse is not installed. Run: uv sync", file=sys.stderr)
        return 1

    print(f"Model directory: {WEIGHTS_DIR}")
    models.pull(MODEL_PACKAGE)
    installed = models.list()
    print("Installed packages:")
    for item in installed:
        print(f"  - {item}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
