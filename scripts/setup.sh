#!/bin/bash

###############################################################################
# Code Outline MCP Server - Universal Setup Script
#
# This script automatically configures the MCP server for:
# - AI Suite
# - Cursor
# - Claude Desktop
#
# It will detect which platforms are available and configure them.
###############################################################################

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo "════════════════════════════════════════════════════════════════"
echo "Code Outline MCP Server - Universal Setup"
echo "════════════════════════════════════════════════════════════════"
echo ""

# Get absolute paths
# setup.sh is in scripts/, so go up one level to get project root
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"
START_SCRIPT="$SCRIPT_DIR/scripts/start.sh"

# Create start.sh wrapper script
echo "📝 Creating start script..."
cat > "$START_SCRIPT" << 'EOF'
#!/bin/bash
cd "$(dirname "$0")"
# Try node first, fall back to bun
if command -v node &> /dev/null; then
    exec node src/index.js
elif command -v bun &> /dev/null; then
    exec bun run start
else
    echo "Error: Neither node nor bun found in PATH" >&2
    exit 1
fi
EOF
chmod +x "$START_SCRIPT"

# Ensure other scripts are executable
chmod +x "$SCRIPT_DIR/scripts/uninstall.sh" 2>/dev/null || true
chmod +x "$SCRIPT_DIR/scripts/find-mcp-server.sh" 2>/dev/null || true

echo -e "${GREEN}✅${NC} Start script created"
echo ""

# Check for package manager
echo "📦 Installing dependencies..."
if command -v npm &> /dev/null; then
    echo "   Using npm..."
    npm install
elif command -v bun &> /dev/null; then
    echo "   Using bun..."
    bun install
else
    echo -e "${RED}❌${NC} Error: No package manager found (npm or bun required)"
    exit 1
fi
echo -e "${GREEN}✅${NC} Dependencies installed"
echo ""

# Test the server
echo "🧪 Testing server..."
SERVER_TEST_OUTPUT=$(mktemp)
SERVER_PID=""

# Function to cleanup test server processes
cleanup_test_server() {
    # Kill any timeout commands we started
    if [ -n "$SERVER_PID" ]; then
        # First kill the timeout command
        kill -TERM $SERVER_PID 2>/dev/null || true

        # Then kill any child processes (bun/node)
        pkill -TERM -P $SERVER_PID 2>/dev/null || true

        # Wait for cleanup
        sleep 0.5

        # Force kill if still running
        kill -KILL $SERVER_PID 2>/dev/null || true
        pkill -KILL -P $SERVER_PID 2>/dev/null || true

        # Wait for process to die
        wait $SERVER_PID 2>/dev/null || true
    fi

    # Clean up temp file
    rm -f "$SERVER_TEST_OUTPUT"
}

# Set trap to ensure cleanup on exit
trap cleanup_test_server EXIT INT TERM

if command -v node &> /dev/null; then
    timeout --kill-after=1s 3s node src/index.js > "$SERVER_TEST_OUTPUT" 2>&1 &
    SERVER_PID=$!
elif command -v bun &> /dev/null; then
    timeout --kill-after=1s 3s bun run start > "$SERVER_TEST_OUTPUT" 2>&1 &
    SERVER_PID=$!
else
    echo -e "${YELLOW}⚠${NC}  No runtime found (node or bun required)"
    cleanup_test_server
    exit 1
fi

# Wait for server to start
sleep 2

# Check if server started successfully by looking for success message
if grep -q "Code Outline MCP Server started" "$SERVER_TEST_OUTPUT" 2>/dev/null; then
    echo -e "${GREEN}✅${NC} Server starts successfully"
else
    echo -e "${YELLOW}⚠${NC}  Server test failed"
    echo -e "${YELLOW}   Check output:${NC}"
    cat "$SERVER_TEST_OUTPUT" | head -5
fi

# Clean up test server
cleanup_test_server
trap - EXIT INT TERM  # Remove trap
echo ""

# Track what was configured and what files were modified
CONFIGURED=()
NEWLY_CONFIGURED=()  # Only platforms that were configured in this run (need restart)
MODIFIED_FILES=()
BACKUP_FILES=()

###############################################################################
# AI Suite Configuration
###############################################################################
echo "🔍 Checking for AI Suite..."
AISUITE_REGISTRY="$HOME/.aisuite/registry.json"

if [ -f "$AISUITE_REGISTRY" ]; then
    echo -e "${GREEN}✅${NC} AI Suite detected"

    # Check if already configured
    if grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in AI Suite (skipping)"
        CONFIGURED+=("AI Suite")
    else
        echo "   Configuring AI Suite..."

        # Backup registry
        cp "$AISUITE_REGISTRY" "$AISUITE_REGISTRY.backup"
        BACKUP_FILES+=("$AISUITE_REGISTRY.backup")

        # Update registry using Python
        python3 << EOF
import json
import sys

registry_path = "$AISUITE_REGISTRY"
try:
    with open(registry_path, 'r') as f:
        data = json.load(f)

    if 'plugins' not in data:
        data['plugins'] = {}

    data['plugins']['code-outline'] = {
        "source": "manual",
        "enabled": True,
        "install": {
            "status": "installed",
            "path": "$SCRIPT_DIR"
        },
        "env": {},
        "name": "Code Outline",
        "mcpServer": {
            "type": "local",
            "command": "./scripts/start.sh",
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats"]
        }
    }

    with open(registry_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ AI Suite configured")
except Exception as e:
    print(f"   ❌ Error configuring AI Suite: {e}", file=sys.stderr)
    sys.exit(1)
EOF

        if [ $? -eq 0 ]; then
            CONFIGURED+=("AI Suite")
            NEWLY_CONFIGURED+=("AI Suite")
            MODIFIED_FILES+=("$AISUITE_REGISTRY")
        fi
    fi
    echo ""
else
    echo -e "${YELLOW}⚠${NC}  AI Suite not found (skipping)"
    echo ""
fi

###############################################################################
# AI Suite Hooks Installation (Optional but Recommended)
###############################################################################
if [ -f "$AISUITE_REGISTRY" ] && grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
    echo "🪝 Installing optional hooks for AI Suite..."
    AISUITE_HOOKS_DIR="$HOME/.aisuite/hooks"
    AISUITE_HOOKS_JSON="$HOME/.aisuite/hooks.json"

    # Create hooks directory
    mkdir -p "$AISUITE_HOOKS_DIR"

    # Copy hook script
    if cp "$SCRIPT_DIR/examples/hooks/check_file_size.sh" "$AISUITE_HOOKS_DIR/check_file_size.sh" 2>/dev/null; then
        chmod +x "$AISUITE_HOOKS_DIR/check_file_size.sh"

        # Check if hooks.json already has the hook
        if [ -f "$AISUITE_HOOKS_JSON" ] && grep -q "check_file_size.sh" "$AISUITE_HOOKS_JSON" 2>/dev/null; then
            echo -e "   ${BLUE}ℹ️${NC}  Hooks already configured (skipping)"
        else
            # Create or update hooks.json
            if [ -f "$AISUITE_HOOKS_JSON" ]; then
                cp "$AISUITE_HOOKS_JSON" "$AISUITE_HOOKS_JSON.backup"
                BACKUP_FILES+=("$AISUITE_HOOKS_JSON.backup")
            fi

            cat > "$AISUITE_HOOKS_JSON" << HOOKEOF
{
  "hooks": {
    "beforeToolCall": {
      "Read": {
        "script": "$HOME/.aisuite/hooks/check_file_size.sh",
        "continueOnSuccess": true,
        "description": "Suggest code-outline tools for large source files"
      }
    }
  }
}
HOOKEOF
            echo -e "   ${GREEN}✅${NC} Hooks installed (automatic suggestions for large files)"
            MODIFIED_FILES+=("$AISUITE_HOOKS_JSON")
        fi
    else
        echo -e "   ${YELLOW}⚠${NC}  Could not install hooks (optional feature)"
    fi
    echo ""
fi

###############################################################################
# Claude CLI (Standalone) Configuration
###############################################################################
echo "🔍 Checking for Claude CLI..."
CLAUDE_CLI_DIR="$HOME/.claude"
CLAUDE_CLI_PLUGINS="$CLAUDE_CLI_DIR/plugins/marketplaces/local"

# Only configure standalone if AI Suite is not already configured
if [ ! -f "$AISUITE_REGISTRY" ] && ([ -d "$CLAUDE_CLI_DIR" ] || command -v claude &> /dev/null); then
    echo -e "${GREEN}✅${NC} Claude CLI detected (standalone)"

    # Check if already configured
    CLAUDE_SETTINGS="$CLAUDE_CLI_DIR/settings.json"
    if [ -f "$CLAUDE_SETTINGS" ] && grep -q '"code-outline@local".*true' "$CLAUDE_SETTINGS" 2>/dev/null; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in Claude CLI (skipping)"
        CONFIGURED+=("Claude CLI")
    else
        echo "   Configuring Claude CLI plugin..."

        # Create local marketplace directory
        mkdir -p "$CLAUDE_CLI_PLUGINS/code-outline"

    # Create plugin.json
    cat > "$CLAUDE_CLI_PLUGINS/code-outline/plugin.json" << 'PLUGINEOF'
{
  "name": "code-outline",
  "version": "1.0.0",
  "description": "MCP server providing compact code outlines to reduce AI token usage by 10-100x",
  "author": {
    "name": "Priyanshu Singh"
  },
  "keywords": ["mcp", "code-outline", "ast", "java-parser", "python-parser"]
}
PLUGINEOF

    # Create .mcp.json with absolute paths
    cat > "$CLAUDE_CLI_PLUGINS/code-outline/.mcp.json" << MCPEOF
{
  "mcpServers": {
    "code-outline": {
      "command": "$START_SCRIPT",
      "cwd": "$SCRIPT_DIR"
    }
  }
}
MCPEOF

        # Update settings.json to enable the plugin
        if [ -f "$CLAUDE_SETTINGS" ]; then
            cp "$CLAUDE_SETTINGS" "$CLAUDE_SETTINGS.backup"
            BACKUP_FILES+=("$CLAUDE_SETTINGS.backup")

            python3 << 'PYEOF'
import json
import sys
import os

settings_path = os.path.expanduser("~/.claude/settings.json")
plugins_path = os.path.expanduser("~/.claude/plugins/marketplaces/local")

try:
    with open(settings_path, 'r') as f:
        data = json.load(f)

    if 'enabledPlugins' not in data:
        data['enabledPlugins'] = {}

    # Enable the plugin from local marketplace
    data['enabledPlugins']['code-outline@local'] = True

    # Add local marketplace if not present
    if 'extraKnownMarketplaces' not in data:
        data['extraKnownMarketplaces'] = {}

    if 'local' not in data['extraKnownMarketplaces']:
        data['extraKnownMarketplaces']['local'] = {
            "source": {
                "source": "directory",
                "path": plugins_path
            }
        }

    with open(settings_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ Claude CLI configured")
except Exception as e:
    print(f"   ❌ Error configuring Claude CLI: {e}", file=sys.stderr)
    sys.exit(1)
PYEOF
        else
            # Create new settings.json
            cat > "$CLAUDE_SETTINGS" << SETTINGSEOF
{
  "enabledPlugins": {
    "code-outline@local": true
  },
  "extraKnownMarketplaces": {
    "local": {
      "source": {
        "source": "directory",
        "path": "$CLAUDE_CLI_PLUGINS"
      }
    }
  }
}
SETTINGSEOF
            echo -e "   ${GREEN}✅${NC} Claude CLI configured"
        fi

        if [ $? -eq 0 ]; then
            CONFIGURED+=("Claude CLI")
            NEWLY_CONFIGURED+=("Claude CLI")
            MODIFIED_FILES+=("$CLAUDE_SETTINGS")
            MODIFIED_FILES+=("$CLAUDE_CLI_PLUGINS")
        fi
    fi
    echo ""
elif [ -f "$AISUITE_REGISTRY" ] && ([ -d "$CLAUDE_CLI_DIR" ] || command -v claude &> /dev/null); then
    echo -e "${GREEN}✅${NC} Claude CLI detected (using AI Suite config)"
    CONFIGURED+=("Claude CLI (via AI Suite)")
    echo ""
else
    echo -e "${YELLOW}⚠${NC}  Claude CLI not found (skipping)"
    echo ""
fi

###############################################################################
# Cursor Configuration
###############################################################################
echo "🔍 Checking for Cursor..."
CURSOR_CONFIG="$HOME/.cursor/mcp.json"

# Skip Cursor if AI Suite is configured (AI Suite plugins are shared with Cursor)
if [ -f "$AISUITE_REGISTRY" ] && grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
    echo -e "${GREEN}✅${NC} Cursor detected (using AI Suite config)"
    CONFIGURED+=("Cursor (via AI Suite)")
    echo ""
elif [ -d "$HOME/.cursor" ]; then
    echo -e "${GREEN}✅${NC} Cursor detected"

    # Check if already configured
    if [ -f "$CURSOR_CONFIG" ] && grep -q '"code-outline"' "$CURSOR_CONFIG" 2>/dev/null; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in Cursor (skipping)"
        CONFIGURED+=("Cursor")
    else
        echo "   Configuring Cursor..."

        mkdir -p "$HOME/.cursor"

        # Create or update config
        if [ -f "$CURSOR_CONFIG" ]; then
        # Backup existing config
        cp "$CURSOR_CONFIG" "$CURSOR_CONFIG.backup"
        BACKUP_FILES+=("$CURSOR_CONFIG.backup")

        # Merge configuration
        python3 << EOF
import json
import sys

config_path = "$CURSOR_CONFIG"
try:
    with open(config_path, 'r') as f:
        data = json.load(f)

    if 'mcpServers' not in data:
        data['mcpServers'] = {}

    data['mcpServers']['code-outline'] = {
        "command": "$START_SCRIPT",
        "autoApprove": ["get_outline", "extract_lines", "search_code", "cache_stats"]
    }

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ Cursor configured")
except Exception as e:
    print(f"   ❌ Error configuring Cursor: {e}", file=sys.stderr)
    sys.exit(1)
EOF
    else
        # Create new config
        cat > "$CURSOR_CONFIG" << EOF
{
  "mcpServers": {
    "code-outline": {
      "command": "$START_SCRIPT",
      "autoApprove": ["get_outline", "extract_lines", "search_code", "cache_stats"]
    }
  }
}
EOF
            echo -e "   ${GREEN}✅${NC} Cursor configured"
        fi

        if [ $? -eq 0 ]; then
            CONFIGURED+=("Cursor")
            NEWLY_CONFIGURED+=("Cursor")
            MODIFIED_FILES+=("$CURSOR_CONFIG")
        fi
    fi
    echo ""
else
    echo -e "${YELLOW}⚠${NC}  Cursor not found (skipping)"
    echo ""
fi

###############################################################################
# Claude Desktop Configuration
###############################################################################
echo "🔍 Checking for Claude Desktop..."

if [[ "$OSTYPE" == "darwin"* ]]; then
    CLAUDE_CONFIG="$HOME/Library/Application Support/Claude/claude_desktop_config.json"
    CLAUDE_APP="/Applications/Claude.app"
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    CLAUDE_CONFIG="$HOME/.config/Claude/claude_desktop_config.json"
    CLAUDE_APP=""  # No standard app location on Linux
else
    CLAUDE_CONFIG="$APPDATA/Claude/claude_desktop_config.json"
    CLAUDE_APP=""  # Windows check would be different
fi

CLAUDE_DIR=$(dirname "$CLAUDE_CONFIG")

# Only configure if the Claude Desktop app actually exists
CLAUDE_DESKTOP_EXISTS=false
if [[ "$OSTYPE" == "darwin"* ]]; then
    # macOS: Check for Claude.app in Applications
    if [ -d "$CLAUDE_APP" ]; then
        CLAUDE_DESKTOP_EXISTS=true
    fi
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    # Linux: Check for common installation locations
    if command -v claude-desktop &> /dev/null || [ -f "/usr/bin/claude" ] || [ -f "/usr/local/bin/claude" ]; then
        CLAUDE_DESKTOP_EXISTS=true
    fi
else
    # Windows: Check for executable
    if command -v claude &> /dev/null; then
        CLAUDE_DESKTOP_EXISTS=true
    fi
fi

if [ "$CLAUDE_DESKTOP_EXISTS" = true ]; then
    echo -e "${GREEN}✅${NC} Claude Desktop detected"

    # Check if already configured
    if [ -f "$CLAUDE_CONFIG" ] && grep -q '"code-outline"' "$CLAUDE_CONFIG" 2>/dev/null; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in Claude Desktop (skipping)"
        CONFIGURED+=("Claude Desktop")
    else
        echo "   Configuring Claude Desktop..."

        mkdir -p "$CLAUDE_DIR"

        # Create or update config
        if [ -f "$CLAUDE_CONFIG" ]; then
        # Backup existing config
        cp "$CLAUDE_CONFIG" "$CLAUDE_CONFIG.backup"
        BACKUP_FILES+=("$CLAUDE_CONFIG.backup")

        # Merge configuration
        python3 << EOF
import json
import sys

config_path = "$CLAUDE_CONFIG"
try:
    with open(config_path, 'r') as f:
        data = json.load(f)

    if 'mcpServers' not in data:
        data['mcpServers'] = {}

    data['mcpServers']['code-outline'] = {
        "command": "$START_SCRIPT",
        "disabled": False,
        "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats"]
    }

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ Claude Desktop configured")
except Exception as e:
    print(f"   ❌ Error configuring Claude Desktop: {e}", file=sys.stderr)
    sys.exit(1)
EOF
    else
        # Create new config
        cat > "$CLAUDE_CONFIG" << EOF
{
  "mcpServers": {
    "code-outline": {
      "command": "$START_SCRIPT",
      "disabled": false,
      "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats"]
    }
  }
}
EOF
            echo -e "   ${GREEN}✅${NC} Claude Desktop configured"
        fi

        if [ $? -eq 0 ]; then
            CONFIGURED+=("Claude Desktop")
            NEWLY_CONFIGURED+=("Claude Desktop")
            MODIFIED_FILES+=("$CLAUDE_CONFIG")
        fi
    fi
    echo ""
else
    echo -e "${YELLOW}⚠${NC}  Claude Desktop not found (skipping)"
    echo ""
fi

###############################################################################
# Summary & Optional Restart
###############################################################################
echo "════════════════════════════════════════════════════════════════"
echo "✅ Setup Complete!"
echo "════════════════════════════════════════════════════════════════"
echo ""

if [ ${#CONFIGURED[@]} -eq 0 ]; then
    echo -e "${YELLOW}⚠${NC}  No platforms were configured automatically."
    echo ""
    echo "Manual configuration required. See docs/QUICKSTART.md for instructions."
else
    # Show newly configured vs already configured platforms
    if [ ${#NEWLY_CONFIGURED[@]} -gt 0 ]; then
        echo -e "${GREEN}✅ Newly configured platforms:${NC}"
        for platform in "${NEWLY_CONFIGURED[@]}"; do
            echo "  • $platform"
        done
        echo ""
    fi

    # Check if there are already configured platforms
    ALREADY_CONFIGURED=()
    for platform in "${CONFIGURED[@]}"; do
        # Check if platform is in NEWLY_CONFIGURED
        found=false
        for new_platform in "${NEWLY_CONFIGURED[@]}"; do
            if [ "$platform" = "$new_platform" ]; then
                found=true
                break
            fi
        done
        if [ "$found" = false ]; then
            ALREADY_CONFIGURED+=("$platform")
        fi
    done

    if [ ${#ALREADY_CONFIGURED[@]} -gt 0 ]; then
        echo -e "${BLUE}ℹ️  Already configured (skipped):${NC}"
        for platform in "${ALREADY_CONFIGURED[@]}"; do
            echo "  • $platform"
        done
        echo ""
    fi

    # Check if any platforms need restart
    if [ ${#NEWLY_CONFIGURED[@]} -eq 0 ]; then
        echo -e "${GREEN}✓${NC} All platforms were already set up - no restart needed."
        echo ""
    else
        # Show which platforms will be restarted
        echo "📋 Platforms that need restart:"
        for platform in "${NEWLY_CONFIGURED[@]}"; do
            echo "  • $platform"
        done
        echo ""

        # Ask user if they want to restart platforms
        echo "Would you like to automatically restart these platforms?"
        echo "(This will close and reopen the applications)"
        echo ""
        read -p "Restart platforms now? [y/N]: " -n 1 -r
        echo ""

        if [[ $REPLY =~ ^[Yy]$ ]]; then
            echo ""
            echo "🔄 Restarting platforms..."
            echo ""

            for platform in "${NEWLY_CONFIGURED[@]}"; do
            if [ "$platform" = "AI Suite" ]; then
                echo "  🔄 Restarting AI Suite..."
                # Kill AI Suite processes
                pkill -f "aisuite.*manager" 2>/dev/null || true
                pkill -f "Electron.*aisuite" 2>/dev/null || true
                sleep 1
                # Try to restart
                if command -v aisuite &> /dev/null; then
                    nohup aisuite > /dev/null 2>&1 &
                    echo -e "     ${GREEN}✓${NC} AI Suite restarted"
                else
                    echo -e "     ${YELLOW}⚠${NC}  Please manually restart AI Suite"
                fi

            elif [ "$platform" = "Claude CLI" ]; then
                echo "  ℹ️  Claude CLI (standalone):"
                echo -e "     ${GREEN}✓${NC} Start a new session to use the plugin"

            elif [ "$platform" = "Claude CLI (via AI Suite)" ]; then
                echo "  ℹ️  Claude CLI:"
                echo -e "     ${GREEN}✓${NC} Start a new session to use the plugin"

            elif [ "$platform" = "Cursor (via AI Suite)" ]; then
                echo "  ℹ️  Cursor:"
                echo -e "     ${GREEN}✓${NC} Already using AI Suite config - restart Cursor if needed"

            elif [ "$platform" = "Cursor" ]; then
                echo "  🔄 Restarting Cursor..."
                # Kill Cursor processes
                pkill -f "Cursor" 2>/dev/null || true
                sleep 1
                # Try to restart
                if [ -d "/Applications/Cursor.app" ]; then
                    open -a Cursor 2>/dev/null && echo -e "     ${GREEN}✓${NC} Cursor restarted" || echo -e "     ${YELLOW}⚠${NC}  Please manually restart Cursor"
                elif command -v cursor &> /dev/null; then
                    nohup cursor > /dev/null 2>&1 &
                    echo -e "     ${GREEN}✓${NC} Cursor restarted"
                else
                    echo -e "     ${YELLOW}⚠${NC}  Please manually restart Cursor"
                fi

            elif [ "$platform" = "Claude Desktop" ]; then
                echo "  🔄 Restarting Claude Desktop..."
                # Kill Claude Desktop processes
                pkill -f "Claude" 2>/dev/null || true
                sleep 1
                # Try to restart
                if [[ "$OSTYPE" == "darwin"* ]] && [ -d "/Applications/Claude.app" ]; then
                    open -a Claude 2>/dev/null && echo -e "     ${GREEN}✓${NC} Claude Desktop restarted" || echo -e "     ${YELLOW}⚠${NC}  Please manually restart Claude Desktop"
                else
                    echo -e "     ${YELLOW}⚠${NC}  Please manually restart Claude Desktop"
                fi
            fi
        done

        echo ""
        echo -e "${GREEN}✓${NC} Restart complete! Wait a few seconds for platforms to initialize."
        else
            echo ""
            echo "📋 Manual Restart Instructions:"
            echo ""
            for platform in "${NEWLY_CONFIGURED[@]}"; do
            if [ "$platform" = "AI Suite" ]; then
                echo "  • AI Suite:"
                echo "    - Quit: pkill -f aisuite"
                echo "    - Start: aisuite"
            elif [ "$platform" = "Claude CLI" ] || [ "$platform" = "Claude CLI (via AI Suite)" ]; then
                echo "  • Claude CLI:"
                echo "    - Start a new session to use the plugin"
            elif [ "$platform" = "Cursor (via AI Suite)" ]; then
                echo "  • Cursor:"
                echo "    - Using AI Suite config - restart Cursor if needed"
                echo "    - Quit: Cmd+Q or pkill -f Cursor"
                echo "    - Start: Open Cursor application"
            elif [ "$platform" = "Cursor" ]; then
                echo "  • Cursor:"
                echo "    - Quit: Cmd+Q or pkill -f Cursor"
                echo "    - Start: Open Cursor application"
            elif [ "$platform" = "Claude Desktop" ]; then
                echo "  • Claude Desktop:"
                echo "    - Quit: Cmd+Q or pkill -f Claude"
                echo "    - Start: Open Claude application"
            fi
        done
        fi
    fi

    echo ""
    echo "🧪 Test the plugin:"
    echo "   Ask: 'What MCP tools are available?'"
    echo "   Or: 'Get an outline of [filename]'"
    echo ""
    echo "   Expected response: You should see 4 tools:"
    echo "   - get_outline"
    echo "   - extract_lines"
    echo "   - search_code"
    echo "   - cache_stats"

    echo ""
    echo "════════════════════════════════════════════════════════════════"
    echo "📝 Modified Files:"
    echo "════════════════════════════════════════════════════════════════"
    echo ""
    if [ ${#MODIFIED_FILES[@]} -gt 0 ]; then
        echo -e "${GREEN}Configuration files that were modified:${NC}"
        for file in "${MODIFIED_FILES[@]}"; do
            echo "  • $file"
        done
    fi
    echo ""
    if [ ${#BACKUP_FILES[@]} -gt 0 ]; then
        echo -e "${BLUE}Backup files created:${NC}"
        for backup in "${BACKUP_FILES[@]}"; do
            echo "  • $backup"
        done
    fi
    echo ""
    echo -e "${YELLOW}💡 To uninstall:${NC}"
    echo "   Run: ./uninstall.sh"
    echo "   This will remove all code-outline configuration and restore backups."
fi

echo ""
echo "════════════════════════════════════════════════════════════════"
echo "📖 Documentation:"
echo "   • README.md - Full documentation"
echo "   • docs/QUICKSTART.md - Quick start guide"
echo "   • docs/CONTRIBUTING.md - How to contribute"
echo ""
echo "🔧 Manual testing:"
echo "   $START_SCRIPT"
echo ""
echo "💡 Troubleshooting:"
echo "   • Check logs: ~/.aisuite/logs/servers/code-outline/"
echo "   • Test manually: npm start (or node src/index.js)"
echo "   • Read docs/QUICKSTART.md for platform-specific setup"
echo "════════════════════════════════════════════════════════════════"
echo ""
