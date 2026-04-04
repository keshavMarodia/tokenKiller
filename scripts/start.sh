#!/bin/bash
# Resolve the project root (parent of scripts/) without changing cwd.
# Preserving the caller's cwd is critical — the MCP server uses it
# to resolve relative file paths provided by the AI client.
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# Detect runtime — check PATH first, then well-known install locations.
# Bash scripts don't inherit .zshrc PATH, so user-installed runtimes
# (nvm, bun, volta, etc.) may not be on PATH.
detect_runtime() {
    if command -v node &> /dev/null; then echo "node"; return; fi
    if command -v bun  &> /dev/null; then echo "bun";  return; fi
    local candidates=(
        "$HOME/.aisuite/bin/bun"
        "$HOME/.bun/bin/bun"
        "/opt/homebrew/bin/node"
        "/usr/local/bin/node"
        "$HOME/.nvm/current/bin/node"
        "$HOME/.fnm/current/bin/node"
        "$HOME/.volta/bin/node"
    )
    for cmd in "${candidates[@]}"; do
        if [ -x "$cmd" ]; then echo "$cmd"; return; fi
    done
    return 1
}

NODE_CMD="$(detect_runtime)" || {
    echo "Error: Neither node nor bun found" >&2
    exit 1
}

exec "$NODE_CMD" "$PROJECT_ROOT/src/index.js"
