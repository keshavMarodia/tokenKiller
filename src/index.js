#!/usr/bin/env node

/**
 * Code Outline MCP Server
 *
 * Provides compact code structure outlines to Claude,
 * reducing token usage by 3-100x when working with large files.
 *
 * Tools provided:
 * 1. get_outline - Get structural outline of a file
 * 2. extract_lines - Get specific line range from a file
 * 3. search_code - Search for methods/classes by name in a single file
 * 4. search_code_in_directory - Search across multiple files in a directory
 * 5. analyze_calls - Analyze function call relationships (callers/callees)
 * 6. get_call_chain - Trace function execution flow recursively
 * 7. cache_stats - Get caching statistics
 *
 * Usage:
 *   node src/index.js
 *
 * Claude Configuration:
 *   Add to claude_desktop_config.json:
 *   {
 *     "mcpServers": {
 *       "code-outline": {
 *         "command": "node",
 *         "args": ["/absolute/path/to/claude-code-outline-mcp/src/index.js"]
 *       }
 *     }
 *   }
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  InitializeRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { OutlineGenerator } from './outline-generator.js';
import { CallGraphAnalyzer } from './call-graph-analyzer.js';

// Initialize outline generator and call graph analyzer
const generator = new OutlineGenerator();
const callGraphAnalyzer = new CallGraphAnalyzer();

const SERVER_INSTRUCTIONS = `For source files (.java, .py, .js, .jsx, .ts, .tsx, .go) over 200 lines, MUST use code-outline tools instead of Read (3-100x token savings):

## Tools
- get_outline: returns structural map (classes, methods, fields, functions) with line numbers. Use as FIRST STEP when exploring a file.
- search_code: finds classes/methods/functions by name in a single file (case-insensitive). Use when you already know the name — faster and smaller than get_outline.
- search_code_in_directory: finds classes/methods/functions by name across multiple files in a directory. Use when you need to locate where something is defined in the codebase.
- extract_lines: reads specific line range(s) with numbered output. Supports single range (start_line, end_line) or multiple ranges (ranges=[{start_line,end_line},...]) in one call. Use AFTER get_outline or search_code — replaces Read with offset/limit.
- analyze_calls: returns callers and callees of a function. For methods in classes/structs, use ClassName.methodName.
- get_call_chain: traces recursive call tree from a function. For methods in classes/structs, use ClassName.methodName.

## Workflow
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
- get_outline, search_code, and search_code_in_directory always output line numbers — pass those to extract_lines.
- Never call extract_lines without first getting line numbers from outline or search tools.
- Use multiple ranges to extract several methods in one call (saves tool calls and time).

## Rules
- NEVER call Read on a source file > 200 lines without first trying search_code or get_outline.
- NEVER use Read with offset/limit as a substitute for extract_lines.
- All file_path args MUST be absolute paths.
- Prefer search_code over get_outline when you know the method/class name — much smaller output.
- get_outline output can be large — scan it for line numbers, don't try to re-read or store the full output.
- Never read entire large files when outline + targeted extraction achieves the goal.`;

// Keep instructions consistent — CLAUDE.md, rules/code-outline-tools.md,
// config/templates/cursor-rule.mdc all use the same text as SERVER_INSTRUCTIONS.

// Create MCP server
const server = new Server(
  {
    name: 'code-outline-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
      resources: {},
    },
  }
);

// Inject `instructions` into the MCP initialize response.
// The MCP protocol supports this field but SDK 0.5.0 doesn't expose it.
// Override the initialize handler to include it — clients that understand
// `instructions` (AI Suite, Claude, Cursor) will use it automatically.
server.setRequestHandler(InitializeRequestSchema, async (request) => {
  server._clientCapabilities = request.params.capabilities;
  server._clientVersion = request.params.clientInfo;
  return {
    protocolVersion: request.params.protocolVersion,
    capabilities: server.getCapabilities(),
    serverInfo: { name: 'code-outline-mcp', version: '1.0.0' },
    instructions: SERVER_INSTRUCTIONS,
  };
});

/**
 * List available tools
 */
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'get_outline',
        description:
          'Returns a structural map of a source file: classes, methods, fields, functions with line numbers. ' +
          'Use as FIRST STEP to understand file structure before reading code. ' +
          'Output is compact JSON — scan it directly for line numbers, then call extract_lines to read specific sections. ' +
          'If you already know the method/class name, prefer search_code instead (faster, smaller output). ' +
          'Supports .java/.py/.js/.jsx/.ts/.tsx/.go.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file. MUST be absolute (e.g. /Users/.../File.java), not relative.',
            },
            use_cache: {
              type: 'boolean',
              description: 'Return cached outline if file is unchanged (default: true)',
              default: true,
            },
          },
          required: ['file_path'],
        },
      },
      {
        name: 'extract_lines',
        description:
          'Returns specific line range(s) from a file with line numbers. Supports single or multiple ranges. ' +
          'Use AFTER get_outline or search_code to read only the code you need. ' +
          'Replaces Read with offset/limit — far more token-efficient. ' +
          'Single range: extract_lines(file, start_line, end_line, context). ' +
          'Multiple ranges: extract_lines(file, ranges=[{start_line:100,end_line:150},{start_line:200,end_line:250}], context). ' +
          'Output includes numbered lines ready for code review. ' +
          'Works on any text file, not just source code.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the file. MUST be absolute.',
            },
            ranges: {
              type: 'array',
              description:
                'Array of line ranges to extract: [{start_line: 100, end_line: 150}, {start_line: 200, end_line: 250}]. ' +
                'Use this to extract multiple methods/sections in one call. ' +
                'If provided, start_line and end_line parameters are ignored.',
              items: {
                type: 'object',
                properties: {
                  start_line: {
                    type: 'number',
                    description: 'Start line number (1-indexed)',
                  },
                  end_line: {
                    type: 'number',
                    description: 'End line number (1-indexed)',
                  },
                },
                required: ['start_line', 'end_line'],
              },
            },
            start_line: {
              type: 'number',
              description: 'Start line number (1-indexed). Ignored if ranges is provided. Get from get_outline or search_code results.',
            },
            end_line: {
              type: 'number',
              description: 'End line number (1-indexed). Ignored if ranges is provided. Get from get_outline or search_code results.',
            },
            context: {
              type: 'number',
              description: 'Extra lines to include before and after each range (default: 0). Use 3-5 for surrounding context.',
              default: 0,
            },
          },
          required: ['file_path'],
        },
      },
      {
        name: 'search_code',
        description:
          'Finds classes, methods, or functions by name within one source file. Case-insensitive partial match. ' +
          'Use INSTEAD OF get_outline when you know what you\'re looking for — returns only matching items with line numbers. ' +
          'Next step: call extract_lines with the returned lineStart/lineEnd to read the implementation. ' +
          'Supports .java/.py/.js/.jsx/.ts/.tsx/.go.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file. MUST be absolute.',
            },
            search_name: {
              type: 'string',
              description:
                'Name to search for (case-insensitive partial match). ' +
                'Examples: "save" matches saveUser, save, handleSave. "UserService" matches the class.',
            },
          },
          required: ['file_path', 'search_name'],
        },
      },
      {
        name: 'search_code_in_directory',
        description:
          'Finds classes, methods, or functions by name across multiple files in a directory. Case-insensitive partial match. ' +
          'Use when you need to find where a class or method is defined across the codebase. ' +
          'Returns matching items from all files with relative paths and line numbers. ' +
          'Supports .java/.py/.js/.jsx/.ts/.tsx/.go. Skips node_modules, build, dist, target, and .git directories.',
        inputSchema: {
          type: 'object',
          properties: {
            directory_path: {
              type: 'string',
              description: 'Absolute path to the directory to search in. MUST be absolute.',
            },
            search_name: {
              type: 'string',
              description:
                'Name to search for (case-insensitive partial match). ' +
                'Examples: "RecordProcessor" finds the class across all files. "saveRecord" finds all methods with that name.',
            },
            file_pattern: {
              type: 'string',
              description:
                'Optional glob pattern to filter files (default: **/*.{java,py,js,jsx,ts,tsx,go}). ' +
                'Examples: "**/*.java" for Java only, "src/**/*.ts" for TypeScript in src/',
            },
            max_results: {
              type: 'number',
              description: 'Maximum number of results to return (default: 50). Use to limit output on large codebases.',
              default: 50,
            },
          },
          required: ['directory_path', 'search_name'],
        },
      },
      {
        name: 'cache_stats',
        description: 'Returns supported file extensions, parse-cache statistics, and total files processed. Diagnostic tool.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'analyze_calls',
        description:
          'Returns callers (who calls this function) and callees (what this function calls) within one file. ' +
          'Use to understand dependencies before refactoring or debugging. ' +
          'Output includes function names with defined/external status and line numbers. ' +
          'Supports .java/.js/.jsx/.ts/.tsx/.py/.go. ' +
          'For Java: MUST use ClassName.methodName format (e.g. "UserService.save", not just "save").',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file. MUST be absolute.',
            },
            function_name: {
              type: 'string',
              description:
                'Function or method name to analyze. ' +
                'Java: MUST be ClassName.methodName (e.g. "UserService.save"). ' +
                'Python: use function_name or ClassName.method_name. ' +
                'JS/TS/Go: use function_name.',
            },
          },
          required: ['file_path', 'function_name'],
        },
      },
      {
        name: 'get_call_chain',
        description:
          'Traces the call tree from one function recursively: what it calls, what those call, etc. ' +
          'Use to understand execution flow or find all downstream effects of a function. ' +
          'Output is a nested tree with defined/external status for each call. ' +
          'Supports .java/.js/.jsx/.ts/.tsx/.py/.go. ' +
          'For Java: MUST use ClassName.methodName format (e.g. "OrderService.process").',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file. MUST be absolute.',
            },
            function_name: {
              type: 'string',
              description:
                'Starting function or method name. ' +
                'Java: MUST be ClassName.methodName (e.g. "OrderService.process"). ' +
                'Python: use function_name or ClassName.method_name. ' +
                'JS/TS/Go: use function_name.',
            },
            max_depth: {
              type: 'number',
              description: 'Maximum recursion depth (default: 3, max: 5). Use 1-2 for quick overview, 3-5 for deep analysis.',
              default: 3,
            },
          },
          required: ['file_path', 'function_name'],
        },
      },
    ],
  };
});

/**
 * List available resources (usage instructions)
 */
server.setRequestHandler(ListResourcesRequestSchema, async () => {
  return {
    resources: [
      {
        uri: 'instructions://code-outline',
        name: 'Code Outline Usage Instructions',
        mimeType: 'text/markdown',
        description: 'Instructions for when and how to use code-outline tools effectively',
      },
    ],
  };
});

/**
 * Read resource content (usage instructions)
 */
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const { uri } = request.params;

  if (uri === 'instructions://code-outline') {
    return {
      contents: [
        {
          uri: 'instructions://code-outline',
          mimeType: 'text/markdown',
          text: SERVER_INSTRUCTIONS,
        },
      ],
    };
  }

  throw new Error(`Unknown resource: ${uri}`);
});

// --- Input validation helpers ---
// Produce clear, actionable error messages so agents can auto-correct and retry.

function requireString(args, paramName, toolName) {
  const val = args?.[paramName];
  if (val === undefined || val === null) {
    throw new Error(
      `Missing required parameter "${paramName}" for ${toolName}. ` +
      `Received arguments: ${JSON.stringify(args || {})}`
    );
  }
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(
      `"${paramName}" must be a non-empty string for ${toolName}, got ${JSON.stringify(val)}.`
    );
  }
  return val.trim();
}

function requireNumber(args, paramName, toolName) {
  const val = args?.[paramName];
  if (val === undefined || val === null) {
    throw new Error(
      `Missing required parameter "${paramName}" for ${toolName}. ` +
      `Received arguments: ${JSON.stringify(args || {})}`
    );
  }
  const num = Number(val);
  if (isNaN(num)) {
    throw new Error(
      `"${paramName}" must be a number for ${toolName}, got ${JSON.stringify(val)}.`
    );
  }
  return num;
}

function validateFunctionName(filePath, functionName, toolName) {
  const isJava = typeof filePath === 'string' && filePath.trim().endsWith('.java');
  if (isJava && !functionName.includes('.')) {
    throw new Error(
      `For Java files, function_name MUST be "ClassName.methodName" (e.g. "UserService.save"), ` +
      `got "${functionName}". Use search_code to find the correct class and method names first.`
    );
  }
}

/**
 * Handle tool calls
 */
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'get_outline': {
        const file_path = requireString(args, 'file_path', 'get_outline');
        const use_cache = args.use_cache !== false;
        const outline = await generator.generateOutline(file_path, use_cache);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(outline, null, 2),
            },
          ],
        };
      }

      case 'extract_lines': {
        const file_path = requireString(args, 'file_path', 'extract_lines');
        const context = typeof args.context === 'number' ? args.context : 0;

        // Check if using new API (ranges) or old API (start_line, end_line)
        if (args.ranges && Array.isArray(args.ranges)) {
          // NEW API: Multiple ranges
          const ranges = args.ranges;

          // Validate ranges
          for (let i = 0; i < ranges.length; i++) {
            const range = ranges[i];
            if (!range.start_line || !range.end_line) {
              throw new Error(
                `Range ${i} is missing start_line or end_line. Each range must have {start_line: number, end_line: number}.`
              );
            }
            if (range.start_line < 1) {
              throw new Error(`Range ${i}: start_line must be >= 1 (lines are 1-indexed)`);
            }
            if (range.end_line < range.start_line) {
              throw new Error(
                `Range ${i}: end_line (${range.end_line}) must be >= start_line (${range.start_line})`
              );
            }
          }

          const result = await generator.extractLines(file_path, ranges, null, context);

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        } else {
          // OLD API: Single range (backward compatible)
          const start_line = requireNumber(args, 'start_line', 'extract_lines');
          const end_line = requireNumber(args, 'end_line', 'extract_lines');

          if (start_line < 1) {
            throw new Error('start_line must be >= 1 (lines are 1-indexed)');
          }
          if (end_line < start_line) {
            throw new Error(
              `end_line (${end_line}) must be >= start_line (${start_line}). ` +
              'Hint: get line numbers from get_outline or search_code first.'
            );
          }

          const result = await generator.extractLines(file_path, start_line, end_line, context);

          const numberedLines = result.lines.map((line, idx) => {
            const lineNum = result.actualRange.start_line + idx;
            return `${lineNum.toString().padStart(5, ' ')}│ ${line}`;
          });

          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  file: result.file,
                  range: `${result.actualRange.start_line}-${result.actualRange.end_line}`,
                  totalLines: result.totalLines,
                  content: numberedLines.join('\n'),
                }, null, 2),
              },
            ],
          };
        }
      }

      case 'search_code': {
        const file_path = requireString(args, 'file_path', 'search_code');
        const search_name = requireString(args, 'search_name', 'search_code');
        const results = await generator.searchByName(file_path, search_name);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(results, null, 2),
            },
          ],
        };
      }

      case 'search_code_in_directory': {
        const directory_path = requireString(args, 'directory_path', 'search_code_in_directory');
        const search_name = requireString(args, 'search_name', 'search_code_in_directory');
        const file_pattern = args.file_pattern ? String(args.file_pattern).trim() : null;
        const max_results = typeof args.max_results === 'number' ? Math.max(1, args.max_results) : 50;

        const results = await generator.searchInDirectory(
          directory_path,
          search_name,
          file_pattern,
          max_results
        );

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(results, null, 2),
            },
          ],
        };
      }

      case 'cache_stats': {
        const stats = generator.getCacheStats();

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(stats, null, 2),
            },
          ],
        };
      }

      case 'analyze_calls': {
        const file_path = requireString(args, 'file_path', 'analyze_calls');
        const function_name = requireString(args, 'function_name', 'analyze_calls');
        validateFunctionName(file_path, function_name, 'analyze_calls');
        const analysis = await callGraphAnalyzer.analyzeFile(file_path, function_name);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(analysis, null, 2),
            },
          ],
        };
      }

      case 'get_call_chain': {
        const file_path = requireString(args, 'file_path', 'get_call_chain');
        const function_name = requireString(args, 'function_name', 'get_call_chain');
        validateFunctionName(file_path, function_name, 'get_call_chain');
        const max_depth = Math.min(Math.max(typeof args.max_depth === 'number' ? args.max_depth : 3, 1), 5);
        const chain = await callGraphAnalyzer.getCallChain(file_path, function_name, max_depth);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(chain, null, 2),
            },
          ],
        };
      }

      default:
        throw new Error(
          `Unknown tool: "${name}". Available tools: get_outline, extract_lines, search_code, search_code_in_directory, analyze_calls, get_call_chain, cache_stats.`
        );
    }
  } catch (error) {
    log('Tool error:', error);

    const errorInfo = {
      error: error.message,
      tool: name,
    };

    if (args?.file_path) {
      errorInfo.receivedPath = args.file_path;
      try {
        const pathMod = await import('path');
        errorInfo.resolvedPath = pathMod.default.resolve(String(args.file_path).trim());
      } catch { /* ignore */ }
      errorInfo.cwd = process.cwd();
    }

    if (DEBUG) {
      errorInfo.stack = error.stack;
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(errorInfo, null, 2),
        },
      ],
      isError: true,
    };
  }
});

// Debug logging (only when DEBUG env var is set)
const DEBUG = process.env.DEBUG === 'true' || process.env.DEBUG === '1';
const log = DEBUG ? (...args) => console.error(...args) : () => {};

/**
 * Start server
 */
async function main() {
  // Set process title for easy identification in ps/top
  process.title = 'code-outline-mcp';

  const transport = new StdioServerTransport();
  await server.connect(transport);

  log('Code Outline MCP Server started');
  log(`Supported extensions: ${generator.getCacheStats().supportedExtensions.join(', ')}`);
}

main().catch((error) => {
  // Always log critical errors
  console.error('Server error:', error);
  process.exit(1);
});
