# Claude Code Outline MCP Server

[License: MIT](https://opensource.org/licenses/MIT)
[Node.js](https://nodejs.org/)
[MCP](https://modelcontextprotocol.io/)

**Reduce AI token usage by 3-100x when working with large codebases.**

This Model Context Protocol (MCP) server provides compact structural outlines of source code files, allowing AI assistants to understand code organization without reading entire files. Instead of consuming ~28,000 tokens to read a 2,500-line file, get a ~3,000-token outline and then request only the specific lines needed.

**Compatible with:** AI Suite • Claude CLI • Cursor • Claude Desktop • Any MCP-compatible client

## 🎯 Problem Solved

**Before:**

```
Claude: "Let me find getActivePartitionName in DataProcessor.java"
→ Reads entire 2,500-line file: ~28,000 tokens
→ Scans all lines to find method at line 1,200
→ Cost: ~28,000 tokens
```

**After (with this tool):**

```
Claude: "Let me get an outline of DataProcessor.java"
→ Tool returns compact outline: ~3,000 tokens
→ Finds: getActivePartitionName at lines 1200-1215
→ Tool extracts just those lines: ~500 tokens
→ Total cost: ~3,500 tokens
→ Savings: ~8x reduction!
```

## 🔍 Token Savings Examples


| Scenario                                            | Without Tool | With Tool    | Savings  |
| --------------------------------------------------- | ------------ | ------------ | -------- |
| **Typical (3-100x)**                                |              |              |          |
| Find one method in 500-line file                    | ~6K tokens   | ~1.5K tokens | **~4x**  |
| Find one method in 2,500-line file                  | ~28K tokens  | ~3.5K tokens | **~8x**  |
| Explore file structure only (2,500 lines)           | ~28K tokens  | ~3K tokens   | **~9x**  |
| Survey structure of 5 files (~1K lines avg)         | ~50K tokens  | ~5K tokens   | **~10x** |
| **High-gain (10x+)**                                |              |              |          |
| Search + extract in 6,000-line file                 | ~68K tokens  | ~1K tokens   | **~68x** |
| Read entire 6,000-line file to understand structure | ~68K tokens  | ~1000 tokens | **~68x** |
| Survey structure of 10 large files (2.5K avg)       | ~280K tokens | ~30K tokens  | **~9x**  |


## 🚀 Features

- **Compact Outlines**: Generate structural summaries of Java, Python, JavaScript, TypeScript, and Go files with full inner class support
- **Inner Class Detection**: Recursively parses nested classes with complete method and field visibility
- **Line-Range Extraction**: Read single or multiple line ranges in one call (3-10x fewer tool calls)
- **Cross-File Search**: Find classes/methods across entire directories without manual iteration
- **Smart Caching**: Avoid re-parsing unchanged files
- **Method Search**: Find methods/classes/functions by name, including inner classes
- **Call Graph Analysis**: Bidirectional call graph showing both callers and callees
- **Token Metrics**: Built-in token usage tracking
- **Multi-Language Support**: Java, Python, JavaScript/JSX, TypeScript/TSX, Go

## 📁 Project Structure

```
claude-code-outline-mcp/
├── README.md                    # This file
├── package.json                 # Node.js dependencies
├── config/
│   ├── apply_config.cjs        # Config helper (vanilla Node.js, no deps)
│   └── templates/              # JSON config templates per platform
│       ├── aisuite-plugin.json
│       ├── aisuite-hooks.json
│       ├── claude-cli-plugin.json
│       ├── claude-cli-mcp.json
│       ├── claude-cli-settings.json
│       ├── cursor-mcp.json
│       └── claude-desktop-mcp.json
├── scripts/
│   ├── setup.sh                # Automated setup for all platforms
│   ├── uninstall.sh            # Clean removal from all platforms
│   └── start.sh                # MCP server launcher
├── src/
│   ├── index.js                # MCP server entry point
│   ├── outline-generator.js    # Main orchestrator
│   └── parsers/
│       ├── base-parser.js      # Parser interface
│       ├── java-parser.js      # Java AST parser
│       ├── python-parser.js    # Python AST parser
│       ├── javascript-parser.js # JavaScript AST parser
│       ├── typescript-parser.js # TypeScript AST parser
│       └── go-parser.js        # Go AST parser
└── examples/
    └── example-outline.json    # Sample output
```

## 📦 Installation

### Quick Install (Recommended)

```bash
git clone git@git.soma.salesforce.com:priyanshusingh/claude-code-outline-mcp.git
cd claude-code-outline-mcp
chmod +x ./scripts/setup.sh
./scripts/setup.sh
```

The setup script:

- ✅ Installs dependencies and tests the server
- ✅ Auto-configures whichever platforms you have — AI Suite, Claude CLI, Cursor, Claude Desktop
- ✅ Installs usage rules for Cursor (`~/.cursor/rules/`) and Claude (`~/.claude/rules/`)
- ✅ Sets up eager tool loading, auto-approval, and pre-execution hooks
- ✅ Creates backups of any config files it modifies
- ✅ Skips platforms that aren't installed

**Then restart your platform(s) and you're done!** ✨

**🎯 Usage:** Most AI agents (Claude, Cursor, etc.) use these tools automatically. If not, simply say: *"Please prefer using code-outline MCP tools to optimize token usage for large files."*

### Pro tip: Add project-level rules

The global rules are installed automatically, but adding a project-level rule makes agents use code-outline tools more consistently in that project.

**For Cursor** — copy into your project:

```bash
cp config/templates/cursor-rule.mdc <your-project>/.cursor/rules/code-outline.mdc
```

**For Claude Code** — copy into your project root:

```bash
cp rules/code-outline-tools.md <your-project>/CLAUDE.md
```

If you already have a `CLAUDE.md`, append the contents instead.

### Uninstall

To remove the plugin:

```bash
./scripts/uninstall.sh
```

This will:

- Remove all code-outline configuration from installed platforms
- Create backup files (`.uninstall-backup` extension)
- Provide instructions for restarting platforms

### Manual Installation

See [docs/QUICKSTART.md](docs/QUICKSTART.md) for detailed manual installation instructions for each platform.

### Prerequisites

**Choose ONE of:**

- **Node.js** ≥ 18.0.0 OR **Bun** ≥ 1.0.0 - Native installation

**Plus:**

- One or more of: AI Suite, Claude CLI, Cursor, or Claude Desktop

## 🔧 Configuration

The setup script handles basic configuration automatically. For manual setup, see [docs/QUICKSTART.md](docs/QUICKSTART.md).

> **📝 Important:** The setup script modifies platform configuration files. Backups are automatically created with `.backup` extension. To uninstall, run `./scripts/uninstall.sh`.

**Supported Platforms:**

- ✅ **AI Suite** - `~/.aisuite/registry.json`
- ✅ **Claude CLI** - Automatically configured via AI Suite registry, or standalone via local plugins
- ✅ **Cursor** - `~/.cursor/mcp.json`
- ✅ **Claude Desktop** - `~/Library/Application Support/Claude/claude_desktop_config.json`

### 🚀 Advanced Configuration (Auto-Applied!)

**The setup script automatically configures:**

- ✅ **Eager tool loading** - Tools appear immediately (not deferred)
- ✅ **Auto-approval** - No permission prompts for tool usage
- ✅ **Pre-execution hooks** - Automatic suggestions for large files (AI Suite)
- ✅ **MCP instructions** - Built-in usage guidelines for AI assistants

**Result:** AI assistants automatically discover and use these tools without manual intervention, achieving 3-100x token savings on code interactions.

**For manual configuration or troubleshooting:**  
📖 [Configuration Guide](docs/CONFIGURATION_GUIDE.md) - Detailed setup instructions

## 🚀 Usage

**Most AI agents use these tools automatically** after installation. If your agent doesn't, simply say:

> "Please prefer using code-outline MCP tools to optimize token usage for large files."

That's it! The agent will then use `get_outline`, `extract_lines`, `search_code`, `search_code_in_directory`, `analyze_calls`, `get_call_chain`, and `cache_stats` automatically.

## 🤖 How AI Agents (Claude, Cursor) Discover and Use These Tools

Once the MCP server is running, **AI agents automatically see and use these tools** without any extra prompting:

### Automatic Tool Discovery

1. **At Startup**: AI agents query the MCP server and discover all available tools
2. **Sees Descriptions**: Enhanced tool descriptions guide agents on when to use each tool
3. **Smart Selection**: Agents choose tools based on context and efficiency

### Usage Patterns

**Explicit requests:**

```
User: "Get an outline of DataProcessor.java"
→ Agent uses get_outline tool directly
```

**Implicit/automatic usage:**

```
User: "Find the processData method in DataProcessor.java"
→ Agent automatically uses get_outline to find it
→ Then uses extract_lines to show the implementation
```

**Natural language:**

```
User: "What methods are in this file?"
→ Agent uses get_outline

User: "Show me how validateInput works"
→ Agent uses search_code → extract_lines
```

### Verify Tools Are Available

Ask your AI agent (Claude, Cursor, etc.) in any conversation:

```
"What MCP tools are available?"
```

Expected response should include:

- ✅ `get_outline` - Get structural outline of files (includes full inner class structure)
- ✅ `extract_lines` - Extract single or multiple line ranges in one call
- ✅ `search_code` - Search for methods/classes by name in a single file (finds inner classes too)
- ✅ `search_code_in_directory` - Search across multiple files in a directory
- ✅ `analyze_calls` - Analyze function call relationships (bidirectional: callers + callees)
- ✅ `get_call_chain` - Trace function execution flow
- ✅ `cache_stats` - View MCP server statistics

### Tool Selection Logic

The enhanced tool descriptions (in `src/index.js`) guide AI agents to:

- **Always** use `get_outline` first for Java/Python files >200 lines
- **Prefer** these tools over the built-in Read tool for code navigation
- **Follow** the workflow: outline → identify → extract
- **Save** 3-100x tokens on every file interaction

**Note:** The actual guidance AI agents see is embedded in the MCP server's instruction resource and tool descriptions.

## 📖 Usage Guide

### Tool 1: get_outline

**Purpose:** Get a compact structural outline of a file

**When to use:** ALWAYS use this FIRST before reading large files

**Parameters:**

- `file_path` (required): Path to source file
- `use_cache` (optional): Use cached outline if file unchanged (default: true)

**Example:**

```javascript
// Claude calls this tool:
{
  "tool": "get_outline",
  "arguments": {
    "file_path": "src/main/java/com/example/myproject/DataProcessor.java"
  }
}
```

**Output:**

```json
{
  "file": "DataProcessor.java",
  "language": "java",
  "package": "com.example.myproject.data",
  "totalLines": 2500,
  "estimatedTokens": 28000,
  "outlineTokens": 3000,
  "tokenReduction": 9,
  "classes": [{
    "name": "DataProcessor",
    "type": "class",
    "lineStart": 50,
    "lineEnd": 2500,
    "fields": [
      {
        "name": "dataSource",
        "type": "DataSource",
        "modifiers": ["private", "final"],
        "line": 100
      }
    ],
    "methods": [
      {
        "name": "getActivePartitionName",
        "type": "method",
        "modifiers": ["private"],
        "parameters": [
          {"name": "timestamp", "type": "long"},
          {"name": "rotationIntervalMs", "type": "long"},
          {"name": "offsetMs", "type": "long"}
        ],
        "returnType": "String",
        "lineStart": 1200,
        "lineEnd": 1215
      }
    ]
  }]
}
```

**Key Insight:** AI agents now know exactly where each method is without reading 2,500 lines!

### Tool 2: extract_lines

**Purpose:** Extract specific line range(s) from a file

**When to use:** AFTER get_outline to read only the code you need. Supports extracting multiple ranges in one call.

**Parameters:**

**Single range (original API):**
- `file_path` (required): Path to source file
- `start_line` (required): Start line number (1-indexed)
- `end_line` (required): End line number (1-indexed)
- `context` (optional): Extra lines before/after for context (default: 0)

**Multiple ranges (new API):**
- `file_path` (required): Path to source file
- `ranges` (required): Array of `{start_line, end_line}` objects
- `context` (optional): Extra lines before/after for each range (default: 0)

**Example (single range):**

```javascript
// After seeing the outline, the agent extracts just the method:
{
  "tool": "extract_lines",
  "arguments": {
    "file_path": "DataProcessor.java",
    "start_line": 1200,
    "end_line": 1215,
    "context": 2
  }
}
```

**Example (multiple ranges):**

```javascript
// Extract 3 methods in one call (saves 2 tool calls):
{
  "tool": "extract_lines",
  "arguments": {
    "file_path": "DataProcessor.java",
    "ranges": [
      {"start_line": 1200, "end_line": 1215},
      {"start_line": 1500, "end_line": 1550},
      {"start_line": 2000, "end_line": 2100}
    ],
    "context": 2
  }
}
```

**Output:**

```json
{
  "file": "DataProcessor.java",
  "requestedRange": {"start": 1200, "end": 1215},
  "actualRange": {"start": 1198, "end": 1217},
  "contextLines": 2,
  "totalLines": 2500,
  "estimatedTokens": 500,
  "numberedContent":
   "1198│ \n 1199│     /**\n 1200│      * Calculate the active partition based on timestamp and rotation interval.\n 1201│      * Uses offset to handle delayed processing scenarios.\n 1202│      */\n 1203│     private String getActivePartitionName(long timestamp, long rotationIntervalMs, long offsetMs) {\n 1204│         final long adjustedTime = timestamp + offsetMs;\n 1205│         final long partitionIndex = adjustedTime / rotationIntervalMs;\n 1206│         final int index = (int) (partitionIndex % 4);\n 1207│ \n 1208│         // Select partition based on index\n 1209│         final String partition = \"data_partition_\" + index;\n 1210│ \n 1211│         logger.info(\"Active partition: {} (index={}, offset={}ms)\", partition, partitionIndex, offsetMs);\n 1212│         return partition;\n 1213│     }\n 1214│ \n 1215│     private void processNextBatch(final String batchId) throws Exception {\n 1216│         logger.info(\"[batch] {}: Starting batch processing\", batchId);\n 1217│"
}
```

**Result:** ~500 tokens instead of ~28,000 - perfect for understanding just this method!

### Tool 3: search_code

**Purpose:** Find methods/classes by name in a single file

**When to use:** When you know the name but not the location within a specific file. Now also finds inner/nested classes!

**Parameters:**

- `file_path` (required): Path to source file
- `search_name` (required): Name to search for (partial match)

**Example:**

```javascript
{
  "tool": "search_code",
  "arguments": {
    "file_path": "DataProcessor.java",
    "search_name": "Partition"
  }
}
```

**Output:**

```json
{
  "file": "DataProcessor.java",
  "searchName": "Partition",
  "count": 2,
  "matches": [
    {
      "type": "method",
      "name": "DataProcessor.getActivePartitionName",
      "lineStart": 1200,
      "lineEnd": 1215
    },
    {
      "type": "method",
      "name": "DataProcessor.rotatePartition",
      "lineStart": 2400,
      "lineEnd": 2450
    }
  ]
}
```

### Tool 4: search_code_in_directory

**Purpose:** Find methods/classes by name across multiple files in a directory

**When to use:** When you know the name but not which file it's in. Perfect for exploring large codebases.

**Parameters:**

- `directory_path` (required): Absolute path to directory to search in
- `search_name` (required): Name to search for (partial match)
- `file_pattern` (optional): Glob pattern to filter files (default: `**/*.{java,py,js,jsx,ts,tsx,go}`)
- `max_results` (optional): Maximum results to return (default: 50)

**Example:**

```javascript
{
  "tool": "search_code_in_directory",
  "arguments": {
    "directory_path": "/Users/dev/project/src",
    "search_name": "RecordProcessor"
  }
}
```

**Output:**

```json
{
  "searchTerm": "RecordProcessor",
  "directory": "/Users/dev/project/src",
  "pattern": "**/*.{java,py,js,jsx,ts,tsx,go}",
  "filesSearched": 150,
  "totalFiles": 150,
  "resultCount": 3,
  "results": [
    {
      "type": "class",
      "name": "RecordProcessor",
      "lineStart": 45,
      "lineEnd": 250,
      "file": "data/RecordProcessor.java",
      "absolutePath": "/Users/dev/project/src/data/RecordProcessor.java"
    },
    {
      "type": "method",
      "name": "DataService.processRecords",
      "lineStart": 100,
      "lineEnd": 150,
      "file": "services/DataService.java",
      "absolutePath": "/Users/dev/project/src/services/DataService.java"
    }
  ]
}
```

**Result:** Find classes across 150 files in one call instead of 150 individual searches!

### Tool 5: cache_stats

**Purpose:** View caching statistics

**When to use:** For debugging or understanding performance

**Example:**

```javascript
{
  "tool": "cache_stats",
  "arguments": {}
}
```

**Output:**

```json
{
  "cachedFiles": 12,
  "supportedExtensions": [".java", ".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".go"]
}
```

## 🎓 Workflow Example

Here's how AI agents would use this tool in practice:

```
User: "Can you explain how getActivePartitionName works?"

Agent's Internal Process:
1. Call get_outline on DataProcessor.java (~3K tokens)
2. See that getActivePartitionName is at lines 1200-1215
3. Call extract_lines(1200, 1215, context=5) (~600 tokens)
4. Analyze the 16 lines of code
5. Provide explanation to user

Total: ~3,600 tokens instead of ~28,000
Savings: ~8x reduction!
```

## 🛠️ Troubleshooting

### Server not appearing in your AI agent

1. **Check config path:** Ensure absolute path in config file (`claude_desktop_config.json`, `~/.cursor/mcp.json`, etc.)
2. **Check JSON syntax:** Validate JSON at jsonlint.com
3. **Restart platform:** Fully quit and relaunch (Claude Desktop, Cursor, etc.)
4. **Check logs:**
  - macOS: `~/Library/Logs/Claude/mcp*.log` or `~/.cursor/logs/`
  - Linux: `~/.config/Claude/logs/mcp*.log` or `~/.config/cursor/logs/`
  - Windows: `%APPDATA%\Claude\logs\mcp*.log` or `%APPDATA%\Cursor\logs\`

### Tool call fails

1. **Check file path:** Must be absolute or relative to working directory
2. **Check permissions:** Ensure the agent can read the file
3. **Check file type:** Supported extensions: `.java`, `.py`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.go`
4. **View error:** The tool returns detailed error messages

### Parser errors

If tree-sitter fails to parse a file:

- Check if the file has syntax errors
- Ensure it's valid source code for the language
- Try updating tree-sitter dependencies: `npm update` or `bun update`

## 🔮 Future Enhancements

Potential additions (contributions welcome!):

- **More languages:** Rust, C++, C#, Ruby, PHP, Kotlin, Swift
- **Semantic search:** Find code by functionality, not just name
- **Diff mode:** Show only changed methods between file versions
- **Symbol resolution:** Track imports and dependencies
- **Documentation extraction:** Pull out javadocs/docstrings/TSDoc
- **Call graph:** Show which methods call which
- **Type information:** Enhanced type tracking for TypeScript and Go

## 🤝 Contributing

To add support for a new language:

1. Install tree-sitter grammar: `npm install tree-sitter-LANGUAGE`
2. Create `src/parsers/LANGUAGE-parser.js` extending `BaseParser`
3. Implement `parse()` and `getSupportedExtensions()`
4. Register in `outline-generator.js`
5. Test with example files

## 📄 License

MIT License - Feel free to use and modify for your needs.

## 💡 Credits

Created to optimize AI agent interaction with large codebases (Claude, Cursor, etc.). Inspired by the need to reduce token usage when working with large source files.

**Key Technologies:**

- [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) - Anthropic's standard for AI tool integration
- [Tree-sitter](https://tree-sitter.github.io/) - Fast, incremental parsing library
- [Node.js](https://nodejs.org/) - Runtime platform

## 📞 Support

For issues or questions:

1. Check the troubleshooting section above
2. Review MCP server logs
3. Test the parser directly: `node src/test.js your-file.java`
4. Open an issue in this repository

---

**Happy coding with your AI agents! 🚀**

*This tool is designed to make AI assistants (Claude, Cursor, etc.) more efficient when working with large codebases. By providing compact outlines instead of full files, we can have longer, more productive conversations without hitting context limits.*

## 🤝 Contributing

We welcome contributions! See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for guidelines.

**Quick ways to contribute:**

- 🌟 Star this repository
- 🐛 Report bugs
- 💡 Suggest features
- 📝 Improve documentation
- 🔧 Add language support (Rust, C++, C#, etc.)

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🌟 Acknowledgments

**Built with:**

- [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) - Anthropic's standard for AI tool integration
- [Tree-sitter](https://tree-sitter.github.io/) - Fast, incremental parsing library
- [Node.js](https://nodejs.org/) / [Bun](https://bun.sh/) - Runtime platforms

Special thanks to the open source community for the amazing tools that made this possible!

---

**Made with ❤️ by [Priyanshu Singh](https://git.soma.salesforce.com/priyanshusingh)**

*Reducing AI token usage by 3-100x, one codebase at a time.* 🚀