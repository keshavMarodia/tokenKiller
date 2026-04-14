# Code Outline MCP

For source files (.java, .py, .js, .jsx, .ts, .tsx, .go) over 200 lines, MUST use code-outline tools instead of Read (3-100x token savings):

## Tools
- **get_outline**: returns structural map (classes, methods, fields, functions) with line numbers. Use as FIRST STEP when exploring a file. Now includes full inner class structure with methods and fields.
- **search_code**: finds classes/methods/functions by name in a single file (case-insensitive). Use when you already know the name — faster and smaller than get_outline. Now finds inner/nested classes too.
- **search_code_in_directory**: finds classes/methods/functions by name across multiple files in a directory. Use when you need to locate where something is defined in the codebase.
- **extract_lines**: reads specific line range(s) with numbered output. Supports single range (start_line, end_line) or multiple ranges (ranges=[{start_line,end_line},...]) in one call. Use AFTER get_outline or search_code — replaces Read with offset/limit.
- **analyze_calls**: returns callers and callees of a function. For methods in classes/structs, use ClassName.methodName.
- **get_call_chain**: traces recursive call tree from a function. For methods in classes/structs, use ClassName.methodName.

## Workflow

```
Need to read source code?
  ├─ File < 200 lines → Read is fine
  ├─ Know the method/class name AND file?
  │   → search_code(file_path, search_name) → extract_lines(file_path, start_line, end_line)
  ├─ Know the method/class name but NOT which file?
  │   → search_code_in_directory(directory_path, search_name) → extract_lines(file_path, start_line, end_line)
  ├─ Exploring unfamiliar file?
  │   → get_outline(file_path) → scan for line numbers → extract_lines(file_path, start_line, end_line)
  ├─ Need multiple methods from same file?
  │   → get_outline or search_code → extract_lines(file_path, ranges=[{start_line,end_line},{start_line,end_line},...])
  ├─ Need call graph?
  │   → search_code(file_path, search_name) → analyze_calls(file_path, function_name) or get_call_chain(file_path, function_name)
  └─ Cross-file search?
      → search_code_in_directory(directory_path, search_name) → extract_lines on matching files
```

- get_outline, search_code, and search_code_in_directory always output line numbers — pass those to extract_lines.
- Never call extract_lines without first getting line numbers from outline or search tools.
- Use multiple ranges to extract several methods in one call (saves tool calls and time).

## Rules
- NEVER call Read on a source file > 200 lines without first trying search_code or get_outline.
- NEVER use Read with offset/limit as a substitute for extract_lines.
- All file_path args MUST be absolute paths.
- Prefer search_code over get_outline when you know the method/class name — much smaller output.
- get_outline output can be large — scan it for line numbers, don't try to re-read or store the full output.
- Never read entire large files when outline + targeted extraction achieves the goal.

## Development

- `src/index.js` — MCP server entry, tool definitions
- `src/outline-generator.js` — outline, line extraction, search, cross-file search
- `src/call-graph-analyzer.js` — call graph analysis (Java, Python, JS/TS, Go)
- `scripts/` — setup.sh, uninstall.sh, start.sh
- `start.sh` must NOT change cwd — the server resolves file paths from `process.cwd()`
- Tree-sitter 0.21.x has a 32KB parse limit — `safeParse()` handles this via callback parsing
