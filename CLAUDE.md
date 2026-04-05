# Code Outline MCP

For source files (.java, .py, .js, .jsx, .ts, .tsx, .go) over 200 lines, MUST use code-outline tools instead of Read (10-100x token savings):

## Tools
- **get_outline**: returns structural map (classes, methods, fields, functions) with line numbers. Use as FIRST STEP when exploring a file.
- **search_code**: finds classes/methods/functions by name (case-insensitive). Use when you already know the name — faster and smaller than get_outline.
- **extract_lines**: reads a specific line range with numbered output. Use AFTER get_outline or search_code — replaces Read with offset/limit.
- **analyze_calls**: returns callers and callees of a function. For methods in classes/structs, use ClassName.methodName.
- **get_call_chain**: traces recursive call tree from a function. For methods in classes/structs, use ClassName.methodName.

## Workflow
1. Know the name? → search_code(file, name) → use lineStart/lineEnd from results → extract_lines(file, lineStart, lineEnd)
2. Exploring? → get_outline(file) → scan output for line numbers → extract_lines(file, lineStart, lineEnd)
3. Call graph? → search_code(file, name) to get ClassName.methodName → analyze_calls or get_call_chain
- get_outline and search_code always output line numbers — pass those to extract_lines to read the actual code.
- Never call extract_lines without first getting line numbers from get_outline or search_code.

## Rules
- All file_path args MUST be absolute paths.
- Prefer search_code over get_outline when you know the method/class name — much smaller output.
- get_outline output can be large — scan it for line numbers, don't try to re-read or store the full output.
- Never read entire large files when outline + targeted extraction achieves the goal.
- These tools are **single-file only**. For cross-file or codebase-wide search, use whatever search tool is most appropriate. Then use code-outline tools to efficiently read the matching files.

## Development

- `src/index.js` — MCP server entry, tool definitions
- `src/outline-generator.js` — outline, line extraction, search
- `src/call-graph-analyzer.js` — call graph analysis (Java, Python, JS/TS, Go)
- `scripts/` — setup.sh, uninstall.sh, start.sh
- `start.sh` must NOT change cwd — the server resolves file paths from `process.cwd()`
- Tree-sitter 0.21.x has a 32KB parse limit — `safeParse()` handles this via callback parsing
