.PHONY: dev web install test build

dev:
	cd ocr-service && $(MAKE) dev

web:
	cd demo-service && npm run dev

install:
	cd ocr-service && $(MAKE) install
	cd demo-service && npm install

test:
	cd ocr-service && $(MAKE) test

build:
	cd demo-service && $(MAKE) build
