# Scene Rooms — build and serve the app and its documentation.
# Run `make` (or `make help`) for the list of targets.

BOOKS     := user operator tester articles
GUIDE     := docs/guide
SITE      := site
BOOK      ?= user
PORT      ?=
SITE_PORT ?= 8000

# Optional `PORT=…` passed through to Vite / mdBook.
VITE_PORT   = $(if $(PORT),-- --port $(PORT))
MDBOOK_PORT = $(if $(PORT),--port $(PORT))

.DEFAULT_GOAL := help
.PHONY: help install dev build serve test lint scene-check shots play check server server-docker bots docs docs-check docs-serve docs-site-serve intro-video all clean

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-16s %s\n", $$1, $$2}'
	@echo
	@echo "  Variables: PORT=<n> (dev, serve, docs-serve), BOOK=user|operator|tester (docs-serve), SITE_PORT=<n> (docs-site-serve, default $(SITE_PORT))"

node_modules: package.json package-lock.json
	npm install
	@touch node_modules

install: node_modules ## Install the pinned npm dependencies (only when package files changed)

dev: node_modules ## Run the app with hot reload (http://localhost:5173)
	npm run dev $(VITE_PORT)

build: node_modules ## Build the app into dist/
	npm run build

serve: build ## Build the app and serve the production build (http://localhost:4173)
	npm run preview $(VITE_PORT)

serve-dev: build
	npm run dev $(VITE_PORT)

test: node_modules ## Run the unit tests (vitest)
	npm test

lint: node_modules ## Lint the source (eslint)
	npm run lint

scene-check: node_modules ## Check scenes without a browser: config, references, positions, cameras (SCENE=name for one)
	node tools/scene.js check $(SCENE)

shots: node_modules ## Take pictures of a scene with the real viewer, on one sheet (SCENE=name; needs `npx playwright install chromium`)
	@test -n "$(SCENE)" || (echo "name the scene: make shots SCENE=loft" && exit 2)
	node tools/scene.js shots $(SCENE)

play: node_modules ## Play a scene through in the real viewer: its solution.json against brief.json › play (SCENE=name; needs `npx playwright install chromium`)
	@test -n "$(SCENE)" || { echo "name the scene: make play SCENE=escape-room"; exit 2; }
	node tools/scene.js play $(SCENE)

check: lint test scene-check build ## Lint, test, check the scenes and build — what CI runs

docs: docs-check ## Build all three books and the landing page into site/ (ready for GitHub Pages)
	rm -rf $(SITE)
	@for b in $(BOOKS); do mdbook build $(GUIDE)/$$b || exit 1; done
	rm -f $(SITE)/*/book.toml $(SITE)/*/.gitbook.yaml
	cp $(GUIDE)/index.html $(SITE)/index.html
	touch $(SITE)/.nojekyll
	@echo "Docs written to $(SITE)/ (open with: make docs-site-serve)"

docs-check: ## Check every book builds (a file missing from SUMMARY.md fails); writes nothing to site/
	@tmp=$$(mktemp -d) && trap 'rm -rf "$$tmp"' EXIT && \
		for b in $(BOOKS); do mdbook build $(GUIDE)/$$b -d "$$tmp/$$b" || exit 1; done && \
		test -f $(GUIDE)/index.html && echo "docs-check: all books build"

docs-serve: ## Live-preview one book with reload (BOOK=user|operator|tester, http://localhost:3000)
	mdbook serve $(GUIDE)/$(BOOK) --open $(MDBOOK_PORT)

docs-site-serve: docs ## Build the docs and serve the whole site, landing page included (http://localhost:8000)
	python3 -m http.server $(SITE_PORT) -d $(SITE)

all: build docs ## Build the app and the docs

clean: ## Remove build output (dist/, site/)
	rm -rf dist $(SITE)

INTRO_URL ?= http://localhost:5180/

intro-video: node_modules ## Re-render the cinema intro film (public/scenes/cinema/media/intro.mp4): needs ffmpeg, `npx playwright install chromium`, and a dev server at INTRO_URL
	node tools/intro/footage.mjs $(INTRO_URL)
	node tools/intro/render.mjs $(INTRO_URL)

SYNC_PORT ?= 8787
BOTS ?= 100

# The viewer the lobby's links open: the dev server, on PORT when one is given.
SITE_URL ?= http://localhost:$(if $(PORT),$(PORT),5173)/

server: node_modules ## Run the sync server for shared events (ws://localhost:8787, its lobby of join links at http://localhost:8787/)
	PORT=$(SYNC_PORT) SITE_URL=$(SITE_URL) npm run server

server-docker: ## Build the sync server image and run it on SYNC_PORT (needs Docker)
	docker build -f server/Dockerfile -t scene-rooms-sync .
	docker run --rm -p $(SYNC_PORT):8787 scene-rooms-sync

bots: node_modules ## Load-test a running sync server with BOTS fake visitors (default 100)
	node tools/loadtest/bots.js --url ws://localhost:$(SYNC_PORT) --clients $(BOTS) --seconds 20
