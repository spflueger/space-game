#!/usr/bin/env bash
set -euo pipefail

echo "==> Running devcontainer post-create setup..."

# 1. Install global coding agents and CLI tools
echo "==> Installing global agent tools and ast-grep..."
npm install -g \
  @earendil-works/pi-coding-agent@1.5.2 \
  @anthropic-ai/claude-code \
  @ast-grep/cli

# 2. Make the persisted Pi agent dir (named Docker volume, created root-owned) writable
if [ -d "$HOME/.pi" ]; then
  echo "==> Fixing ownership of ~/.pi..."
  sudo chown -R "$(id -u):$(id -g)" "$HOME/.pi"
fi

# 3. Install repository dependencies if package.json exists
if [ -f "package.json" ]; then
  echo "==> Installing project dependencies..."
  npm install
fi

# 4. Configure git hooks if .githooks directory exists
if [ -d ".githooks" ]; then
  echo "==> Configuring git hooks..."
  git config core.hooksPath .githooks || true
fi

echo "==> Devcontainer post-create setup complete."
