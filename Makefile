PNPM ?= pnpm

.PHONY: install build lint typecheck test check

install:
	$(PNPM) install

build:
	$(PNPM) build

lint:
	$(PNPM) lint

typecheck:
	$(PNPM) typecheck

test:
	$(PNPM) test

check: lint typecheck test build
