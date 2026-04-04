---
name: code-outline-tools
description: Use code-outline MCP tools for efficient source file exploration
---

For source files (.java, .py, .js, .jsx, .ts, .tsx, .go) over 200 lines, ALWAYS use code-outline tools instead of reading entire files:

- **get_outline** before Read — returns classes, methods, fields with line numbers at ~2% token cost
- **extract_lines** instead of Read with offset/limit — fetches only the lines you need
- **search_code** instead of Grep for finding methods/classes within a specific file
- **analyze_calls** to find callers and callees of a function/method
- **get_call_chain** to trace execution flow through nested calls

Workflow: get_outline → identify lines of interest → extract_lines for details.
Never read an entire large source file when you can outline it first.
