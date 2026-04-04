# Code Outline MCP - Advanced Configuration Guide

> **✅ AUTOMATIC SETUP**: If you ran `./scripts/setup.sh`, most configurations are already applied!  
> **Features auto-configured:**  
> - ✅ Eager tool loading  
> - ✅ Auto-approval for seamless usage  
> - ✅ Pre-execution hooks (AI Suite only)
>
> **This guide is for:**  
> - Manual configuration  
> - Understanding what was configured  
> - Troubleshooting  
> - Platform-specific customization

---

## Table of Contents
1. [Load Tools by Default (Not Deferred)](#1-load-tools-by-default)
2. [Use Shorter Tool Names](#2-use-shorter-tool-names)
3. [Add Pre-Execution Hooks](#3-add-pre-execution-hooks)
4. [Verification](#verification)

---

## 1. Load Tools by Default (Not Deferred)

> **✅ AUTO-CONFIGURED**: `setup.sh` already added this for AI Suite, Claude Desktop, and Cursor!

By default, some MCP clients load tools as "deferred" - meaning they need to be explicitly searched for before use. This prevents AI assistants from discovering them automatically.

### Solution: Configure Eager Loading (Already Done by setup.sh)

#### For AI Suite / Claude CLI

Edit `~/.aisuite/registry.json`:

```json
{
  "mcpServers": {
    "code-outline": {
      "command": "node",
      "args": ["/absolute/path/to/claude-code-outline-mcp/src/index.js"],
      "config": {
        "toolLoadingStrategy": "eager"
      }
    }
  }
}
```

**Alternative: Use bun (faster startup)**
```json
{
  "mcpServers": {
    "code-outline": {
      "command": "bun",
      "args": ["/absolute/path/to/claude-code-outline-mcp/src/index.js"],
      "config": {
        "toolLoadingStrategy": "eager"
      }
    }
  }
}
```

#### For Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "code-outline": {
      "command": "node",
      "args": ["/absolute/path/to/claude-code-outline-mcp/src/index.js"],
      "disabled": false,
      "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats"]
    }
  }
}
```

The `alwaysAllow` array ensures these tools don't require user permission, making them seamless to use.

#### For Cursor

Edit `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "code-outline": {
      "command": "node",
      "args": ["/absolute/path/to/claude-code-outline-mcp/src/index.js"],
      "env": {},
      "autoApprove": ["get_outline", "extract_lines", "search_code", "cache_stats"]
    }
  }
}
```

---

## 2. Use Shorter Tool Names

Shorter tool names are easier for AI assistants to discover and remember. While the default naming convention is `mcp__plugin_code-outline_code-outline__get_outline`, we can configure shorter aliases.

### Solution A: Configure Tool Name Prefix

Some MCP clients allow customizing the tool name prefix. Check your client's documentation for `toolNamePrefix` or similar settings.

#### Example for AI Suite:

```json
{
  "mcpServers": {
    "code-outline": {
      "command": "node",
      "args": ["/absolute/path/to/claude-code-outline-mcp/src/index.js"],
      "config": {
        "toolNamePrefix": "outline_"
      }
    }
  }
}
```

This would result in tool names like:
- `outline_get_outline`
- `outline_extract_lines`
- `outline_search_code`
- `outline_cache_stats`

### Solution B: Use MCP Server Aliases

If your client doesn't support custom prefixes, use a shorter server name:

```json
{
  "mcpServers": {
    "out": {
      "command": "node",
      "args": ["/absolute/path/to/claude-code-outline-mcp/src/index.js"]
    }
  }
}
```

Tool names become: `mcp__plugin_out_out__get_outline` (slightly shorter)

### Solution C: Client-Level Tool Aliasing

Some clients allow you to define tool aliases in their configuration:

```json
{
  "toolAliases": {
    "outline": "mcp__plugin_code-outline_code-outline__get_outline",
    "extract": "mcp__plugin_code-outline_code-outline__extract_lines",
    "search": "mcp__plugin_code-outline_code-outline__search_code",
    "stats": "mcp__plugin_code-outline_code-outline__cache_stats"
  }
}
```

**Note**: Not all MCP clients support this feature yet. Check your client's documentation.

---

## 3. Add Pre-Execution Hooks

> **✅ AUTO-CONFIGURED**: `setup.sh` already installed hooks for AI Suite!  
> **Location**: `~/.aisuite/hooks/check_file_size.sh` + `~/.aisuite/hooks.json`

Hooks provide automatic reminders to use code-outline tools when appropriate. This is the most powerful way to ensure tools are used proactively.

### Solution: Configure Read Hook (Already Done for AI Suite)

Hooks intercept tool calls and can provide guidance or warnings.

#### For AI Suite / Claude CLI

Create or edit `~/.aisuite/hooks.json`:

```json
{
  "hooks": {
    "beforeToolCall": {
      "Read": {
        "conditions": [
          {
            "description": "Remind about code-outline for large source files",
            "pattern": "\\.(java|py|js|jsx|mjs|cjs|ts|tsx|go)$",
            "minLines": 200,
            "message": "⚠️ Consider using code-outline tools for this file:\n1. get_outline (see structure)\n2. search_code (find specific code)\n3. extract_lines (read only what you need)\n\nThis can save 10-100x tokens compared to reading the full file."
          }
        ]
      }
    }
  }
}
```

#### Advanced Hook with Line Count Check

Some clients support dynamic hooks that can check file size:

```json
{
  "hooks": {
    "beforeToolCall": {
      "Read": {
        "script": "check_file_size.sh",
        "continueOnSuccess": true
      }
    }
  }
}
```

Create `~/.aisuite/hooks/check_file_size.sh`:

```bash
#!/bin/bash
FILE_PATH="$1"
EXTENSION="${FILE_PATH##*.}"

# Check if it's a supported source file
if [[ "$EXTENSION" =~ ^(java|py|js|jsx|mjs|cjs|ts|tsx|go)$ ]]; then
  # Get line count
  LINE_COUNT=$(wc -l < "$FILE_PATH" 2>/dev/null || echo "0")
  
  if [ "$LINE_COUNT" -gt 200 ]; then
    echo "⚠️  HINT: File has $LINE_COUNT lines. Consider using code-outline tools:"
    echo "   1. get_outline → see structure (2-5% of tokens)"
    echo "   2. search_code → find by name"
    echo "   3. extract_lines → read only what you need"
    echo ""
    echo "   Token savings: ~${LINE_COUNT}00 tokens → ~2000 tokens (${LINE_COUNT}x reduction)"
    # Return success to continue with Read if assistant still wants to
    exit 0
  fi
fi

exit 0
```

Make it executable:
```bash
chmod +x ~/.aisuite/hooks/check_file_size.sh
```

#### For Claude Desktop (Limited Hook Support)

Claude Desktop has limited hook support, but you can use the `alwaysAllow` configuration combined with tool descriptions to guide behavior.

#### For Cursor

Cursor supports workspace-level settings. Create `.cursor/settings.json` in your workspace:

```json
{
  "mcp.toolReminders": {
    "Read": {
      "filePatterns": ["**/*.{java,py,js,jsx,ts,tsx,go}"],
      "minLines": 200,
      "suggestion": "Consider using code-outline tools (get_outline, search_code, extract_lines) for better token efficiency"
    }
  }
}
```

---

## Verification

After configuration, verify that the changes are working:

### 1. Check Tool Discovery

Start a new conversation and ask:
```
What MCP tools are available from code-outline?
```

Expected response should show:
- `get_outline` (or your configured alias)
- `extract_lines`
- `search_code`
- `cache_stats`

### 2. Test Instructions Loading

Ask:
```
Show me the code-outline usage instructions
```

The assistant should be able to access and display the instructions resource.

### 3. Test Hook Activation

Try reading a large source file:
```
Read src/main/java/com/example/LargeFile.java
```

If hooks are configured, you should see a reminder about using code-outline tools.

### 4. Verify Auto-Approval

Try using a tool:
```
Get the outline of src/index.js
```

If `alwaysAllow` or `autoApprove` is configured correctly, the tool should execute without prompting for permission.

### 5. Check Server Logs

View MCP server logs to verify startup and tool registration:

**macOS:**
```bash
tail -f ~/Library/Logs/Claude/mcp*.log
# or for AI Suite:
tail -f ~/.aisuite/logs/mcp*.log
```

**Linux:**
```bash
tail -f ~/.config/Claude/logs/mcp*.log
```

**Windows:**
```powershell
Get-Content "$env:APPDATA\Claude\logs\mcp*.log" -Wait
```

Look for:
```
Code Outline MCP Server started
Supported extensions: .java, .py, .js, .jsx, .mjs, .cjs, .ts, .tsx, .go
```

---

## Troubleshooting

### Tools Still Show as Deferred

**Solution**: Restart your MCP client completely (not just reload window):
```bash
# For AI Suite / Claude CLI
killall claude-cli

# For Claude Desktop
killall Claude

# For Cursor
killall Cursor
```

Then start fresh.

### Hooks Not Firing

**Solution**: Check hook file permissions and syntax:
```bash
# Verify hook file exists and is executable
ls -la ~/.aisuite/hooks/check_file_size.sh

# Test hook manually
~/.aisuite/hooks/check_file_size.sh /path/to/large/file.java
```

### Tool Names Still Long

**Solution**: Tool naming is client-specific. If your client doesn't support custom prefixes:
1. Use the instructions resource (always loaded)
2. Configure auto-approval so names matter less
3. Request feature from your MCP client maintainers

### Instructions Not Loading

**Solution**: Verify resources capability is enabled:
```bash
# Check MCP server startup logs for:
# "capabilities": {"tools": {}, "resources": {}}
```

If missing, ensure you're running the latest version of the server.

---

## Best Practices

1. **Start with Instructions**: The instruction resource is the most reliable way to guide behavior
2. **Enable Auto-Approval**: Reduces friction for frequently-used tools
3. **Use Hooks Sparingly**: Too many warnings can be annoying; focus on high-impact scenarios
4. **Test Changes**: Always verify configuration changes in a fresh session
5. **Keep Backups**: Before modifying config files, make backups:
   ```bash
   cp ~/.aisuite/registry.json ~/.aisuite/registry.json.backup
   ```

---

## Platform-Specific Examples

### Complete AI Suite Configuration

`~/.aisuite/registry.json`:
```json
{
  "mcpServers": {
    "code-outline": {
      "command": "bun",
      "args": ["/Users/yourusername/code-outline-mcp/src/index.js"],
      "config": {
        "toolLoadingStrategy": "eager",
        "toolNamePrefix": "outline_"
      }
    }
  }
}
```

`~/.aisuite/hooks.json`:
```json
{
  "hooks": {
    "beforeToolCall": {
      "Read": {
        "script": "/Users/yourusername/.aisuite/hooks/check_file_size.sh",
        "continueOnSuccess": true
      }
    }
  }
}
```

### Complete Claude Desktop Configuration

`~/Library/Application Support/Claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "code-outline": {
      "command": "node",
      "args": ["/Users/yourusername/code-outline-mcp/src/index.js"],
      "disabled": false,
      "alwaysAllow": [
        "get_outline",
        "extract_lines", 
        "search_code",
        "cache_stats"
      ]
    }
  },
  "globalShortcuts": {
    "outline": "mcp__plugin_code-outline_code-outline__get_outline"
  }
}
```

### Complete Cursor Configuration

`.cursor/mcp.json` (workspace root):
```json
{
  "mcpServers": {
    "code-outline": {
      "command": "bun",
      "args": ["${workspaceFolder}/node_modules/.bin/code-outline-mcp"],
      "autoApprove": ["get_outline", "extract_lines", "search_code", "cache_stats"]
    }
  }
}
```

`.cursor/settings.json`:
```json
{
  "mcp.enabled": true,
  "mcp.toolReminders": {
    "Read": {
      "filePatterns": ["**/*.{java,py,js,jsx,ts,tsx,go}"],
      "minLines": 200,
      "suggestion": "Consider code-outline tools for 10-100x token savings"
    }
  }
}
```

---

## Next Steps

1. ✅ Apply configuration changes for your MCP client
2. ✅ Restart client completely
3. ✅ Verify changes using the verification section
4. ✅ Test with a real workflow on a large file
5. ✅ Monitor token usage to see savings

For more information, see:
- [README.md](../README.md) - General usage
- [QUICKSTART.md](QUICKSTART.md) - Installation guide
- [Git Issues](https://git.soma.salesforce.com/priyanshusingh/claude-code-outline-mcp/issues) - Report problems

---

**Pro Tip**: The combination of instructions + auto-approval + hooks creates the most seamless experience. AI assistants will naturally use the tools without friction or manual intervention.
