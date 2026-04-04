#!/usr/bin/env node

/**
 * Code Outline MCP Server
 *
 * Provides compact code structure outlines to Claude,
 * reducing token usage by 10-100x when working with large files.
 *
 * Tools provided:
 * 1. get_outline - Get structural outline of a file
 * 2. extract_lines - Get specific line range from a file
 * 3. search_code - Search for methods/classes by name
 * 4. analyze_calls - Analyze function call relationships (callers/callees)
 * 5. get_call_chain - Trace function execution flow recursively
 * 6. cache_stats - Get caching statistics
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

const SERVER_INSTRUCTIONS = `For source files (.java, .py, .js, .jsx, .ts, .tsx, .go) over 200 lines, ALWAYS use code-outline tools:
- Use get_outline BEFORE reading large files to understand structure (classes, methods, fields, line numbers)
- Use extract_lines instead of Read with offset/limit for targeted line ranges
- Use search_code instead of Grep when looking for methods/classes within a specific file
- Use analyze_calls to find callers/callees of a method
- Use get_call_chain when tracing how a method is used
Workflow: get_outline → find line numbers → extract_lines for details. Never read an entire large source file when you can outline it first.`;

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
          'Get structural outline of a source file — classes, methods, functions, fields, interfaces with line numbers. ' +
          'Supports .java/.py/.js/.jsx/.ts/.tsx/.go. Use BEFORE reading large files (>200 lines). ' +
          'Returns compact JSON (2-5% of file size). Follow up with extract_lines for implementation details.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file.',
            },
            use_cache: {
              type: 'boolean',
              description: 'Use cached outline if file unchanged (default: true)',
              default: true,
            },
          },
          required: ['file_path'],
        },
      },
      {
        name: 'extract_lines',
        description:
          'Extract a specific line range from a file. Use after get_outline or search_code to read only the lines you need ' +
          'instead of the entire file. Set context=5 to include surrounding lines.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file.',
            },
            start_line: {
              type: 'number',
              description: 'Start line number (1-indexed)',
            },
            end_line: {
              type: 'number',
              description: 'End line number (1-indexed)',
            },
            context: {
              type: 'number',
              description: 'Additional lines before/after (default: 0)',
              default: 0,
            },
          },
          required: ['file_path', 'start_line', 'end_line'],
        },
      },
      {
        name: 'search_code',
        description:
          'Find methods, classes, or functions by name in a source file. Supports partial matching. ' +
          'Returns matching items with line numbers. Follow up with extract_lines for implementation.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file.',
            },
            search_name: {
              type: 'string',
              description: 'Name to search for (partial match supported)',
            },
          },
          required: ['file_path', 'search_name'],
        },
      },
      {
        name: 'cache_stats',
        description: 'Show supported file extensions, cache statistics, and total files processed. Diagnostic tool.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'analyze_calls',
        description:
          'Analyze function/method call relationships within a file — who calls this function (callers) and what it calls (callees). ' +
          'Supports .java/.js/.jsx/.ts/.tsx/.py/.go. For Java, use ClassName.methodName format.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file.',
            },
            function_name: {
              type: 'string',
              description: 'Function/method name (e.g. "saveUser" or "UserService.saveUser" for Java)',
            },
          },
          required: ['file_path', 'function_name'],
        },
      },
      {
        name: 'get_call_chain',
        description:
          'Trace function call chain recursively — shows a tree of what the function calls, what those call, etc. ' +
          'Supports .java/.js/.jsx/.ts/.tsx/.py/.go. For Java, use ClassName.methodName format.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute path to the source file.',
            },
            function_name: {
              type: 'string',
              description: 'Starting function/method name (e.g. "processOrder" or "MyService.run" for Java)',
            },
            max_depth: {
              type: 'number',
              description: 'Maximum depth to traverse (default: 3, max: 5)',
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
          text: `# Code Outline MCP

For .java/.py/.js/.jsx/.ts/.tsx/.go files >200 lines, use get_outline before Read.

**Workflow:** get_outline → extract_lines (with line numbers from outline) → done.
**Search:** search_code to find methods by name → extract_lines for implementation.
**Call graph:** analyze_calls for callers/callees, get_call_chain for execution flow.
`,
        },
      ],
    };
  }

  throw new Error(`Unknown resource: ${uri}`);
});

/**
 * Handle tool calls
 */
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'get_outline': {
        const { file_path, use_cache = true } = args;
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
        const { file_path, start_line, end_line, context = 0 } = args;
        const result = await generator.extractLines(
          file_path,
          start_line,
          end_line,
          context
        );

        // Format output with line numbers for easy reference
        const numberedLines = result.lines.map((line, idx) => {
          const lineNum = result.actualRange.start + idx;
          return `${lineNum.toString().padStart(5, ' ')}│ ${line}`;
        });

        const output = {
          ...result,
          numberedContent: numberedLines.join('\n'),
        };

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(output, null, 2),
            },
          ],
        };
      }

      case 'search_code': {
        const { file_path, search_name } = args;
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
        const { file_path, function_name } = args;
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
        const { file_path, function_name, max_depth = 3 } = args;
        const clampedDepth = Math.min(Math.max(max_depth, 1), 5); // Clamp between 1-5
        const chain = await callGraphAnalyzer.getCallChain(file_path, function_name, clampedDepth);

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
        throw new Error(`Unknown tool: ${name}`);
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
        const path = await import('path');
        errorInfo.resolvedPath = path.default.resolve(args.file_path.trim());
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
