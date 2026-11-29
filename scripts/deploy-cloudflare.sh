#!/usr/bin/env bash
# 部署到 Cloudflare Pages（GitHub Pages 的備援）：https://isaiah-hub.pages.dev 。需要 wrangler 已登入。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
tar -C "$ROOT" --exclude=./.git --exclude=./node_modules --exclude=./tests --exclude=./test-results --exclude=./playwright.config.js --exclude=./package.json --exclude=./package-lock.json -cf - . | tar -C "$STAGE" -xf -
npx wrangler pages deploy "$STAGE" --project-name "${CF_PROJECT:-isaiah-hub}" --branch main --commit-dirty=true
