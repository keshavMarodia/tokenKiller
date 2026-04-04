# Code Outline MCP

For source files (.java, .py, .js, .jsx, .ts, .tsx, .go) over 200 lines, ALWAYS prefer code-outline tools over reading entire files:

- **get_outline** before Read — returns classes, methods, fields with line numbers at ~2% token cost
- **extract_lines** instead of Read with offset/limit — fetches only the lines you need
- **search_code** instead of Grep when searching within a specific file
- **analyze_calls** to find callers and callees of a function/method
- **get_call_chain** to trace execution flow through nested calls

Workflow: `get_outline` → identify lines of interest → `extract_lines` for details.

## Development

- `src/index.js` — MCP server entry, tool definitions
- `src/outline-generator.js` — outline, line extraction, search
- `src/call-graph-analyzer.js` — call graph analysis (Java, Python, JS/TS, Go)
- `scripts/` — setup.sh, uninstall.sh, start.sh
- `start.sh` must NOT change cwd — the server resolves file paths from `process.cwd()`
- Tree-sitter 0.21.x has a 32KB parse limit — `safeParse()` handles this via callback parsing
