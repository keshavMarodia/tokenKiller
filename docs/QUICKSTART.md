# Quick Start Guide

Get up and running with Code Outline MCP server in 3 minutes!

> **📝 Note:** The setup script will modify mcp configuration files for your installed platforms (AI Suite, Claude CLI, Cursor, or Claude Desktop). Backups are automatically created with `.backup` extension. To uninstall, simply run `./uninstall.sh`.

## 🚀 Automated Installation (Recommended)

```bash
git clone git@git.soma.salesforce.com:priyanshusingh/claude-code-outline-mcp.git
cd claude-code-outline-mcp
chmod +x ./scripts/setup.sh
./scripts/setup.sh
```

The setup script will:

- ✅ Install dependencies and test the server
- ✅ Auto-configure whichever platforms you have — AI Suite, Claude CLI, Cursor, Claude Desktop
- ✅ Install usage rules for Cursor (`~/.cursor/rules/`) and Claude (`~/.claude/rules/`)
- ✅ Set up eager tool loading, auto-approval, and pre-execution hooks
- ✅ Create backups of any config files it modifies
- ✅ Skip platforms that aren't installed

**Then restart your platform(s) and you're done!**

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

---

## 📋 Manual Installation

If you prefer manual setup or the automated script didn't work. You can ask claude/cursor to install this mcp for you, just point to this file.

### Prerequisites

**Choose ONE of:**
- **Node.js** ≥ 18.0.0 OR **Bun** ≥ 1.0.0 - Native installation

**Plus:**
- One or more of: AI Suite, Claude CLI, Cursor, or Claude Desktop

### Installation Mode

This setup is native-only.

**Pros:**
- ✅ Faster startup

**Cons:**
- ❌ Requires Node.js or Bun
- ❌ Dependency management on host

**Setup:**

### 1. Install Dependencies

```bash
git clone git@git.soma.salesforce.com:priyanshusingh/claude-code-outline-mcp.git
cd claude-code-outline-mcp

# Using npm (recommended)
npm install

# OR using bun
bun install

# Make scripts executable
chmod +x ./scripts/setup.sh
chmod +x ./scripts/start.sh
chmod +x ./scripts/uninstall.sh
```

### 2. Choose Your Platform

**🎨 AI Suite**

**Note:** This configuration also automatically works for Claude CLI if you have AI Suite installed.

**Edit:** `~/.aisuite/registry.json`

```json
{
  "plugins": {
    "code-outline": {
      "source": "manual",
      "enabled": true,
      "install": {
        "status": "installed",
        "path": "/absolute/path/to/claude-code-outline-mcp"
      },
      "env": {},
      "name": "Code Outline",
      "mcpServer": {
        "type": "local",
        "command": "./scripts/start.sh",
        "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
      }
    }
  }
}
```

**Restart AI Suite** (for desktop app) or **start a new Claude CLI session**.



**💻 Claude CLI (Standalone - without AI Suite)**

**Note:** Only use this if you don't have AI Suite installed. If you have AI Suite, use the configuration above.

1. Create the plugin directory structure:

```bash
mkdir -p ~/.claude/plugins/marketplaces/local/code-outline
```

1. Create `~/.claude/plugins/marketplaces/local/code-outline/plugin.json`:

```json
{
  "name": "code-outline",
  "version": "1.0.0",
  "description": "MCP server providing compact code outlines to reduce AI token usage by 3-100x",
  "author": {
    "name": "Priyanshu Singh"
  },
  "keywords": ["mcp", "code-outline", "ast", "java-parser", "python-parser"]
}
```

1. Create `~/.claude/plugins/marketplaces/local/code-outline/.mcp.json`:

```json
{
  "mcpServers": {
    "code-outline": {
      "command": "/absolute/path/to/claude-code-outline-mcp/scripts/start.sh",
      "cwd": "/absolute/path/to/claude-code-outline-mcp"
    }
  }
}
```

1. Edit `~/.claude/settings.json` to enable the plugin:

```json
{
  "enabledPlugins": {
    "code-outline@local": true
  },
  "extraKnownMarketplaces": {
    "local": {
      "source": {
        "source": "directory",
        "path": "~/.claude/plugins/marketplaces/local"
      }
    }
  }
}
```

**Start a new Claude CLI session** to load the plugin.



**🖱️ Cursor**

**Edit:** `~/.cursor/mcp.json`

```json
{
  "mcpServers": {
    "code-outline": {
      "command": "/absolute/path/to/claude-code-outline-mcp/scripts/start.sh",
      "autoApprove": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
    }
  }
}
```

**Restart Cursor.**



**🖥️ Claude Desktop**

**Location:**

- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Linux:** `~/.config/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "code-outline": {
      "command": "/absolute/path/to/claude-code-outline-mcp/scripts/start.sh",
      "disabled": false,
      "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
    }
  }
}
```

**Restart Claude Desktop.**



---

## ✅ Verify Installation

After restarting your platform:

### Test 1: List Tools

Ask your AI assistant:

```
"What MCP tools are available?"
```

You should see:

- `get_outline`
- `extract_lines`
- `search_code`
- `cache_stats`

### Test 2: Get an Outline

```
"Get an outline of src/index.js"
```

Should return a structured JSON with classes, methods, and line numbers.

### Test 3: Extract Lines

```
"Extract lines 1-50 from src/index.js"
```

Should return just those lines with line numbers.

---

## 🎯 Usage Examples

**Once configured, Claude automatically discovers and uses these tools!**

No special syntax needed - just ask naturally:

### Automatic Tool Usage

```
"Show me the structure of DataProcessor.java"
→ Claude automatically uses get_outline

"What methods are in lines 100-200 of that file?"  
→ Claude automatically uses extract_lines

"Find all methods with 'process' in the name"
→ Claude automatically uses search_code

"Find the validateInput method"
→ Claude uses search_code → extract_lines (workflow)
```

### How It Works

1. **Claude sees the tools**: MCP server exposes tools to Claude at startup
2. **Smart selection**: Enhanced descriptions guide Claude when to use each tool
3. **Automatic workflow**: Claude chains tools (outline → search → extract)
4. **Token savings**: 3-100x fewer tokens per interaction

**You don't need to manually invoke tools** - Claude does it automatically based on your request!

**Note:** The tool descriptions and MCP instruction resource embedded in the server guide Claude's behavior automatically.

---

## 🐛 Troubleshooting

### Tools Not Appearing

**Check logs:**

- **AI Suite:** `~/.aisuite/logs/servers/code-outline/startup.log`
- **Claude CLI (via AI Suite):** `~/.aisuite/logs/servers/code-outline/startup.log`
- **Claude CLI (standalone):** `~/.claude/debug/` or check stderr output
- **Cursor:** Check Cursor's output panel
- **Claude Desktop:** `~/Library/Logs/Claude/mcp*.log`

**Expected log output:**

```
Code Outline MCP Server started
Supported extensions: .java, .py
```

### "Command not found" Error

**Solution:** Make sure scripts are executable (setup.sh does this automatically):

```bash
chmod +x ./scripts/setup.sh
chmod +x ./scripts/start.sh
chmod +x ./scripts/uninstall.sh
```

### Server Fails to Start

**Test manually:**

```bash
# Test with npm
npm start

# Or with node directly
node src/index.js
```

Should print:

```
Code Outline MCP Server started
Supported extensions: .java, .py
```

Press Ctrl+C to stop.

---

## 📚 Next Steps

- Read the full [README.md](../README.md) for detailed documentation
- Check [examples/example-outline.json](examples/example-outline.json) for sample output
- Explore supported languages: Java, Python (more coming soon!)

---

## 🆘 Getting Help

- Check the [README.md](../README.md) troubleshooting section
- Open an issue at https://git.soma.salesforce.com/priyanshusingh/claude-code-outline-mcp/issues
- Review the code in `src/` directory

---

## 🗑️ Uninstalling

To remove the code-outline MCP server:

```bash
chmod +x ./scripts/uninstall.sh
./scripts/uninstall.sh
```

This will:

- ✅ Remove all configuration from AI Suite, Claude CLI, Cursor, and Claude Desktop
- ✅ Create backup files before removal
- ✅ Show you what was removed and where backups are located

**Then restart your platform(s) to complete the removal.**

### Verify Server Status

To check which MCP servers are currently running on your system:

```bash
chmod +x ./scripts/find-mcp-server.sh
./scripts/find-mcp-server.sh
```

This shows:

- All running code-outline-mcp server instances
- Which platform spawned each server (Cursor, AI Suite, Claude CLI, etc.)
- Resource usage (CPU%, MEM%)
- Total count by platform

Use this before/after uninstalling to verify servers are properly stopped.

---

**Happy coding! 🚀**

Your AI assistant can now navigate large codebases 3-100x more efficiently!
