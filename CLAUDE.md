# Code Outline MCP — Developer Guide

This project is an MCP server that provides AST-based code structure analysis.

## Architecture

- `src/index.js` — MCP server entry point, tool definitions
- `src/outline-generator.js` — Outline generation, line extraction, search
- `src/call-graph-analyzer.js` — Call graph analysis (multi-language)
- `src/parsers/` — Language-specific tree-sitter parsers (Java, Python, JS, TS, Go)
- `config/apply_config.cjs` — Setup/uninstall config helper (CommonJS for compatibility)
- `config/templates/` — JSON templates with `{{VAR}}` placeholders for setup
- `scripts/` — setup.sh, uninstall.sh, start.sh, hooks/

## Key constraints

- `start.sh` must NOT change cwd — the MCP server uses `process.cwd()` to resolve file paths from AI clients.
- Tree-sitter 0.21.x has a 32KB string parse limit — `safeParse()` in base-parser.js handles this via callback-based parsing.
- `apply_config.cjs` uses `.cjs` extension because `package.json` has `"type": "module"`.
- Runtime detection in scripts must check well-known paths (e.g. `~/.aisuite/bin/bun`) since bash scripts don't inherit zsh PATH.
