.PHONY: dev web install pull test

dev:
	uv run uvicorn app.main:app --app-dir api --host 127.0.0.1 --port 8791 --reload

web:
	cd ../demo-service && npm run dev

install:
	uv sync

pull:
	uv run python scripts/pull_models.py

test:
	uv run pytest
