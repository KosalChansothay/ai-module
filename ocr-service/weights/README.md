# OCR service weights

The OCR engine is [OCRia-nano](https://huggingface.co/llamaindex/OCRia-nano) (v1.5), which runs
through [LiteParse](https://github.com/run-llama/liteparse). The model files are not standalone:
LiteParse fetches the pinned model package (line detector, script router, four recognizers,
LayoutNet table/layout model) together with the matching ONNX Runtime into this folder.

## Pull / refresh weights

```bash
# from ocr-service/
uv run python scripts/pull_models.py
```

This sets `LITEPARSE_MODEL_DIR` to `weights/liteparse` and calls `models.pull("ocria-nano")`.
LiteParse verifies every file against its pinned sha256. Re-running is a no-op while the
installed version is current.

Equivalent CLI:

```powershell
$env:LITEPARSE_MODEL_DIR = (Resolve-Path .\weights\liteparse)
uv run lit models list
uv run lit models pull ocria-nano
```

## License

The weights are released under the OCRia-nano Model License (see the `LICENSE` file installed
inside `weights/liteparse`). It is free for research, personal use, and small organizations,
but a commercial license from LlamaIndex is required for competing OCR/document-parsing
products or larger companies. LiteParse itself is Apache-2.0; ONNX Runtime is MIT.

Binary weight files are git-ignored.
