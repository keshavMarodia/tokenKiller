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
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { OutlineGenerator } from './outline-generator.js';
import { CallGraphAnalyzer } from './call-graph-analyzer.js';

// Initialize outline generator and call graph analyzer
const generator = new OutlineGenerator();
const callGraphAnalyzer = new CallGraphAnalyzer();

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

/**
 * List available tools
 */
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'get_outline',
        description:
          '🎯 PRIMARY TOOL: Use this FIRST for ANY Java/Python/JavaScript/TypeScript/Go file interaction. ' +
          'Returns structural outline: classes, methods, functions, fields, interfaces, line numbers. ' +
          'CRITICAL: Reduces token usage by 10-100x vs reading full file. ' +
          'When to use: (1) User asks about file structure/methods, ' +
          '(2) Before reading ANY .java/.py/.js/.ts/.jsx/.tsx/.go file >200 lines, ' +
          '(3) Finding specific methods/classes/functions, ' +
          '(4) Understanding code organization. ' +
          'Workflow: get_outline → identify line numbers → extract_lines for details. ' +
          'ALWAYS prefer this over Read tool for initial file exploration.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Absolute or relative path to the source file',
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
          '🎯 STEP 2: Extract specific line ranges after using get_outline. ' +
          'Use when: (1) You know the line numbers from outline, ' +
          '(2) User asks about specific method/class/function implementation, ' +
          '(3) Need to see actual code details for a section. ' +
          'Benefits: Read 10-50 lines instead of 1000+ lines. Massive token savings. ' +
          'Pro tip: Use context parameter (5-10 lines) to see surrounding code. ' +
          'Example: outline shows method at lines 1200-1215 → extract_lines(1200, 1215) ' +
          'instead of Read tool which loads entire 6000-line file. ' +
          'ALWAYS use this instead of Read when you have line numbers.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Path to the source file',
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
              description: 'Additional lines before/after for context (default: 0)',
              default: 0,
            },
          },
          required: ['file_path', 'start_line', 'end_line'],
        },
      },
      {
        name: 'search_code',
        description:
          '🔍 QUICK SEARCH: Find methods/classes by name when you know what you\'re looking for. ' +
          'Use when: (1) User mentions specific method/class name, ' +
          '(2) Looking for functions matching a pattern (e.g., "process", "handle"), ' +
          '(3) Need to quickly locate code without scanning full outline. ' +
          'Returns: Matching items with exact line numbers. ' +
          'Supports partial matching: search "process" finds "processData", "preProcessInput". ' +
          'Fast alternative to get_outline when target name is known. ' +
          'Follow up with extract_lines to see the actual implementation.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Path to the source file',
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
        description:
          '📊 DIAGNOSTICS: Show MCP server statistics and capabilities. ' +
          'Use when: (1) User asks what file types are supported, ' +
          '(2) Debugging why outlines aren\'t working, ' +
          '(3) Checking cache performance (hits/misses). ' +
          'Returns: Supported extensions (.java, .py, .js, .ts, .tsx, .go), cache statistics, total files processed. ' +
          'Rarely needed unless troubleshooting or user asks "what can this do?"',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'analyze_calls',
        description:
          '🔗 CALL GRAPH: Analyze function/method call relationships. ' +
          'Use when: (1) User asks "what calls this function?", ' +
          '(2) User asks "what does this function call?", ' +
          '(3) Understanding dependencies and execution flow, ' +
          '(4) Tracing code execution paths. ' +
          'Returns: Callers (who calls this), callees (what it calls), line numbers. ' +
          'HUGE token savings: Find call relationships without reading multiple files. ' +
          'Example: "What calls saveUser?" → shows all callers with line numbers → extract_lines for details.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Path to the source file (currently supports .js/.jsx/.ts/.tsx)',
            },
            function_name: {
              type: 'string',
              description: 'Function/method name to analyze (e.g., "saveUser" or "UserService.saveUser")',
            },
          },
          required: ['file_path', 'function_name'],
        },
      },
      {
        name: 'get_call_chain',
        description:
          '🌲 CALL CHAIN: Trace function execution recursively to visualize call flow. ' +
          'Use when: (1) User asks "what happens when X is called?", ' +
          '(2) Understanding execution path and cascading calls, ' +
          '(3) Finding deep dependencies. ' +
          'Returns: Tree structure showing function → calls → nested calls (up to max depth). ' +
          'Example: processOrder → validateOrder → checkInventory → queryDatabase. ' +
          'Perfect for understanding complex workflows without reading entire codebase.',
        inputSchema: {
          type: 'object',
          properties: {
            file_path: {
              type: 'string',
              description: 'Path to the source file',
            },
            function_name: {
              type: 'string',
              description: 'Starting function name',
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
          text: `# Code Outline - LLM Usage Guide

**CRITICAL**: Use these tools BEFORE Read for .java/.py/.js/.ts/.tsx/.go files >200 lines. Saves 10-100x tokens.

## Decision Tree
\`\`\`
Source file (.java/.py/.js/.ts/.tsx/.go)?
  ├─ YES → >200 lines OR structure unknown?
  │   └─ Use get_outline first (2K tokens vs 150K)
  └─ NO → Use Read
\`\`\`

## 4 Workflows

**1. Explore unknown file**
\`\`\`
get_outline(file) → see structure → extract_lines(start, end, context=5)
\`\`\`

**2. Find specific code**
\`\`\`
search_code(file, "methodName") → extract_lines(start, end)
\`\`\`

**3. Understand structure**
\`\`\`
get_outline(file) → Done (often sufficient)
\`\`\`

**4. Trace function calls**
\`\`\`
analyze_calls(file, "functionName") → see callers/callees
get_call_chain(file, "functionName") → see execution flow tree
\`\`\`

## Tools

**get_outline**(file_path, use_cache=true)
- Returns: classes, methods, functions, line numbers, interfaces, types
- Use: FIRST for any supported file
- Output: Compact JSON (2-5% of file tokens)

**extract_lines**(file_path, start_line, end_line, context=0)
- Returns: Specific lines with numbers
- Use: When you have line numbers from outline/search
- Tip: context=5 for surrounding code

**search_code**(file_path, search_name)
- Returns: Matches with line numbers
- Use: When you know the name
- Supports: Partial matching ("process" finds "processData")

**cache_stats**()
- Returns: Supported extensions, cache info
- Use: Diagnostics only

**analyze_calls**(file_path, function_name)
- Returns: Callers (who calls this), callees (what it calls), line numbers
- Use: Understanding function dependencies
- Supports: .js/.jsx/.ts/.tsx files (JavaScript/TypeScript)

**get_call_chain**(file_path, function_name, max_depth=3)
- Returns: Tree of nested function calls
- Use: Trace execution flow, understand complex workflows
- Supports: .js/.jsx/.ts/.tsx files (JavaScript/TypeScript)

## Examples

❌ Read(6K-line file) → 150K tokens
✅ get_outline → extract_lines → 2.5K tokens (60x savings)

❌ Read entire file to find method
✅ search_code("methodName") → extract_lines

❌ Read multiple files to trace "what calls this?"
✅ analyze_calls("saveUser") → see all callers with line numbers

❌ Manually follow execution through nested calls
✅ get_call_chain("processOrder") → see full call tree

## Key Rules

1. ALWAYS use get_outline first for .java/.py/.js/.ts/.tsx/.go files
2. NEVER use Read for files >200 lines without outline first
3. Use extract_lines (not Read) when you have line numbers
4. Use analyze_calls for "what calls this?" or "what does this call?" questions
5. Combine: get_outline → search_code → extract_lines → analyze_calls

**Token savings: 10-100x per file. Use proactively.**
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
    // Log error details for debugging (doesn't go to Claude/Cursor)
    log('Tool error:', error);

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              error: error.message,
              ...(DEBUG && { stack: error.stack }), // Only include stack in debug mode
            },
            null,
            2
          ),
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
