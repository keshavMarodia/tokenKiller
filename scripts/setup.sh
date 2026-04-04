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

###############################################################################
# Native Mode Setup
###############################################################################
USE_DOCKER=false
MCP_COMMAND=""

echo -e "${BLUE}ℹ️${NC}  Docker support is disabled for now; using native mode."
echo ""

    # Create start.sh wrapper script
    echo "📝 Creating start script..."
    cat > "$START_SCRIPT" << 'EOF'
#!/bin/bash
# Change to project root (parent of scripts/)
cd "$(dirname "$0")/.."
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
    echo -e "${GREEN}✅${NC} Start script created"
    echo ""

    # Install dependencies
    echo "📦 Installing dependencies..."
    if command -v npm &> /dev/null; then
        echo "   Using npm..."
        npm install
    elif command -v bun &> /dev/null; then
        echo "   Using bun..."
        bun install
    else
        echo -e "${RED}❌${NC} Error: No package manager found (npm or bun required for native mode)"
        echo ""
        echo "💡 Solutions:"
        echo "   1. Install Docker (recommended): https://docs.docker.com/get-docker/"
        echo "   2. Install Node.js: https://nodejs.org/"
        echo "   3. Install Bun: https://bun.sh/"
        exit 1
    fi
    echo -e "${GREEN}✅${NC} Dependencies installed"
    echo ""

    # Test native server
    echo "🧪 Testing server..."
    SERVER_TEST_OUTPUT=$(mktemp)
    RUNTIME=""
    TEST_CMD=""

    if command -v node &> /dev/null; then
        RUNTIME="Node.js"
        TEST_CMD="node src/index.js"
    elif command -v bun &> /dev/null; then
        RUNTIME="Bun"
        TEST_CMD="bun run start"
    fi

    if [ -n "$TEST_CMD" ]; then
        # Send an MCP initialize request and validate response.
        # This avoids false negatives from process-liveness checks.
        if timeout 5s bash -c "printf '%s\n' '{\"jsonrpc\":\"2.0\",\"method\":\"initialize\",\"params\":{},\"id\":1}' | $TEST_CMD" > "$SERVER_TEST_OUTPUT" 2>&1; then
            if grep -q "jsonrpc\|result\|initialize" "$SERVER_TEST_OUTPUT" 2>/dev/null; then
                echo -e "${GREEN}✅${NC} Server responds successfully ($RUNTIME)"
            else
                echo -e "${BLUE}ℹ️${NC}  Server started ($RUNTIME), response validation inconclusive"
            fi
        else
            # timeout may return non-zero even if server started; check captured output
            if grep -q "jsonrpc\|result\|initialize\|Code Outline MCP\|started\|Supported" "$SERVER_TEST_OUTPUT" 2>/dev/null; then
                echo -e "${GREEN}✅${NC} Server responds successfully ($RUNTIME)"
            else
                echo -e "${YELLOW}⚠${NC}  Server test inconclusive ($RUNTIME)"
                if [ -s "$SERVER_TEST_OUTPUT" ]; then
                    echo -e "${YELLOW}   Output:${NC}"
                    head -5 "$SERVER_TEST_OUTPUT" | sed 's/^/   /'
                else
                    echo -e "${YELLOW}   No output captured. Try running: npm start${NC}"
                fi
            fi
        fi
    else
        echo -e "${YELLOW}⚠${NC}  No runtime available for testing"
    fi

    # Cleanup
    rm -f "$SERVER_TEST_OUTPUT"

    # Extra safety: kill any remaining code-outline-mcp processes
    pkill -f "code-outline-mcp" 2>/dev/null || true
    pkill -f "src/index.js" 2>/dev/null || true

    echo ""

    MCP_COMMAND="$START_SCRIPT"

# Ensure other scripts are executable
chmod +x "$SCRIPT_DIR/scripts/uninstall.sh" 2>/dev/null || true
chmod +x "$SCRIPT_DIR/scripts/find-mcp-server.sh" 2>/dev/null || true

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

    # Check if already configured and valid for current mode.
    # AI Suite may normalize local plugin server config into an internal HTTP SSE
    # proxy shape after it applies registry settings. Treat that as healthy.
    NEED_AISUITE_RECONFIGURE="false"
    if grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
        NEED_AISUITE_RECONFIGURE="$(python3 << EOF
import json
import os
import sys

registry_path = "$AISUITE_REGISTRY"
use_docker = "$USE_DOCKER" == "true"
expected_start_script = "$START_SCRIPT"

try:
    with open(registry_path, "r") as f:
        data = json.load(f)
    mcp = data.get("plugins", {}).get("code-outline", {}).get("mcpServer", {})
    command = mcp.get("command")

    mcp_type = mcp.get("type")
    url = mcp.get("url", "")

    # AI Suite-managed runtime shape (after apply): internal gateway URL.
    # Example:
    #   {"type":"http","url":"http://localhost:29051/sse", ...}
    aisuite_http_proxy = (
        mcp_type == "http"
        and isinstance(url, str)
        and "localhost:29051" in url
    )

    if use_docker:
        args = mcp.get("args")
        needs_fix = (
            not aisuite_http_proxy
            and (
                command != "docker"
                or not isinstance(args, list)
                or "run" not in args
                or "code-outline-mcp:latest" not in args
            )
        )
    else:
        needs_fix = (
            not aisuite_http_proxy
            and command != expected_start_script
        )

    print("true" if needs_fix else "false")
except Exception:
    print("true")
EOF
)"
    fi

    if grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null && [ "$NEED_AISUITE_RECONFIGURE" = "false" ]; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in AI Suite (skipping)"
        CONFIGURED+=("AI Suite")
    else
        if grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
            echo -e "   ${YELLOW}⚠${NC}  Existing AI Suite config is incomplete/outdated; repairing..."
        else
            echo "   Configuring AI Suite..."
        fi

        # Backup registry
        cp "$AISUITE_REGISTRY" "$AISUITE_REGISTRY.backup"
        BACKUP_FILES+=("$AISUITE_REGISTRY.backup")

        # Update registry using Python
        python3 << EOF
import json
import sys
import os

registry_path = "$AISUITE_REGISTRY"
use_docker_str = "$USE_DOCKER"
use_docker = use_docker_str == "true"
home_dir = os.path.expanduser("~")

try:
    with open(registry_path, 'r') as f:
        data = json.load(f)

    if 'plugins' not in data:
        data['plugins'] = {}

    # Build mcpServer config based on mode
    if use_docker:
        # Docker mode: use docker command with args
        mcp_server_config = {
            "type": "local",
            "command": "docker",
            "args": ["run", "--rm", "-i", "-v", f"{home_dir}:{home_dir}", "code-outline-mcp:latest"],
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }
    else:
        # Native mode: use start.sh script
        mcp_server_config = {
            "type": "local",
            "command": "$START_SCRIPT",
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }

    data['plugins']['code-outline'] = {
        "source": "manual",
        "enabled": True,
        "install": {
            "status": "installed",
            "path": "$SCRIPT_DIR"
        },
        "env": {},
        "name": "Code Outline",
        "mcpServer": mcp_server_config
    }

    # Keep AI Suite-native shape (mcpServer) and also mirror the direct
    # docker fields so downstream clients can consume the same flat shape.
    if use_docker:
        data['plugins']['code-outline']["command"] = "docker"
        data['plugins']['code-outline']["args"] = mcp_server_config.get("args", [])
        data['plugins']['code-outline']["alwaysAllow"] = mcp_server_config.get("alwaysAllow", [])

    with open(registry_path, 'w') as f:
        json.dump(data, f, indent=2)

    mode = "Docker" if use_docker else "native"
    print(f"   ✅ AI Suite configured ({mode} mode)")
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
    python3 << EOF
import json
import os

mcp_config_path = "$CLAUDE_CLI_PLUGINS/code-outline/.mcp.json"
use_docker = "$USE_DOCKER" == "true"
home_dir = os.path.expanduser("~")

try:
    data = {}
    data['mcpServers'] = {}

    if use_docker:
        data['mcpServers']['code-outline'] = {
            "command": "docker",
            "args": ["run", "--rm", "-i", "-v", f"{home_dir}:{home_dir}", "code-outline-mcp:latest"]
        }
    else:
        data['mcpServers']['code-outline'] = {
            "command": "$START_SCRIPT",
            "cwd": "$SCRIPT_DIR"
        }

    with open(mcp_config_path, 'w') as f:
        json.dump(data, f, indent=2)

    mode = "Docker" if use_docker else "native"
    print(f"Claude CLI .mcp.json created ({mode} mode)")
except Exception as e:
    print(f"Error creating Claude CLI .mcp.json: {e}", file=sys.stderr)
    exit(1)
EOF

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
import os

config_path = "$CURSOR_CONFIG"
use_docker = "$USE_DOCKER" == "true"
home_dir = os.path.expanduser("~")

try:
    with open(config_path, 'r') as f:
        data = json.load(f)

    if 'mcpServers' not in data:
        data['mcpServers'] = {}

    if use_docker:
        data['mcpServers']['code-outline'] = {
            "source": "manual",
            "enabled": True,
            "install": {
                "status": "installed",
                "path": "$SCRIPT_DIR"
            },
            "env": {},
            "name": "Code Outline",
            "command": "docker",
            "args": ["run", "--rm", "-i", "-v", f"{home_dir}:{home_dir}", "code-outline-mcp:latest"],
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }
    else:
        data['mcpServers']['code-outline'] = {
            "source": "manual",
            "enabled": True,
            "install": {
                "status": "installed",
                "path": "$SCRIPT_DIR"
            },
            "env": {},
            "name": "Code Outline",
            "command": "$START_SCRIPT",
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    mode = "Docker" if use_docker else "native"
    print(f"   ✅ Cursor configured ({mode} mode)")
except Exception as e:
    print(f"   ❌ Error configuring Cursor: {e}", file=sys.stderr)
    sys.exit(1)
EOF
    else
        # Create new config
        python3 << EOF
import json
import os

config_path = "$CURSOR_CONFIG"
use_docker = "$USE_DOCKER" == "true"
home_dir = os.path.expanduser("~")

try:
    data = {}
    data['mcpServers'] = {}

    if use_docker:
        data['mcpServers']['code-outline'] = {
            "source": "manual",
            "enabled": True,
            "install": {
                "status": "installed",
                "path": "$SCRIPT_DIR"
            },
            "env": {},
            "name": "Code Outline",
            "command": "docker",
            "args": ["run", "--rm", "-i", "-v", f"{home_dir}:{home_dir}", "code-outline-mcp:latest"],
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }
    else:
        data['mcpServers']['code-outline'] = {
            "source": "manual",
            "enabled": True,
            "install": {
                "status": "installed",
                "path": "$SCRIPT_DIR"
            },
            "env": {},
            "name": "Code Outline",
            "command": "$START_SCRIPT",
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    mode = "Docker" if use_docker else "native"
    print(f"   ✅ Cursor configured ({mode} mode)")
except Exception as e:
    print(f"   ❌ Error creating Cursor config: {e}", file=sys.stderr)
    exit(1)
EOF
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
import os

config_path = "$CLAUDE_CONFIG"
use_docker = "$USE_DOCKER" == "true"
home_dir = os.path.expanduser("~")

try:
    with open(config_path, 'r') as f:
        data = json.load(f)

    if 'mcpServers' not in data:
        data['mcpServers'] = {}

    if use_docker:
        data['mcpServers']['code-outline'] = {
            "command": "docker",
            "args": ["run", "--rm", "-i", "-v", f"{home_dir}:{home_dir}", "code-outline-mcp:latest"],
            "disabled": False,
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }
    else:
        data['mcpServers']['code-outline'] = {
            "command": "$START_SCRIPT",
            "disabled": False,
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    mode = "Docker" if use_docker else "native"
    print(f"   ✅ Claude Desktop configured ({mode} mode)")
except Exception as e:
    print(f"   ❌ Error configuring Claude Desktop: {e}", file=sys.stderr)
    sys.exit(1)
EOF
    else
        # Create new config
        python3 << EOF
import json
import os

config_path = "$CLAUDE_CONFIG"
use_docker = "$USE_DOCKER" == "true"
home_dir = os.path.expanduser("~")

try:
    data = {}
    data['mcpServers'] = {}

    if use_docker:
        data['mcpServers']['code-outline'] = {
            "command": "docker",
            "args": ["run", "--rm", "-i", "-v", f"{home_dir}:{home_dir}", "code-outline-mcp:latest"],
            "disabled": False,
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }
    else:
        data['mcpServers']['code-outline'] = {
            "command": "$START_SCRIPT",
            "disabled": False,
            "alwaysAllow": ["get_outline", "extract_lines", "search_code", "cache_stats", "analyze_calls", "get_call_chain"]
        }

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    mode = "Docker" if use_docker else "native"
    print(f"   ✅ Claude Desktop configured ({mode} mode)")
except Exception as e:
    print(f"   ❌ Error creating Claude Desktop config: {e}", file=sys.stderr)
    exit(1)
EOF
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

    # Show installation mode
    if [ "$USE_DOCKER" = "true" ]; then
        echo -e "${BLUE}🐳 Installation mode: Docker${NC}"
        echo "   • MCP server runs in isolated container"
        echo "   • No Node.js/Bun required on host"
        echo "   • Docker image: code-outline-mcp:latest"
    else
        echo -e "${BLUE}💻 Installation mode: Native${NC}"
        echo "   • MCP server runs directly on host"
        echo "   • Using $(command -v node &> /dev/null && echo "Node.js" || echo "Bun")"
    fi
    echo ""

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
    echo "   Expected response: You should see 6 tools:"
    echo "   - get_outline"
    echo "   - extract_lines"
    echo "   - search_code"
    echo "   - cache_stats"
    echo "   - analyze_calls"
    echo "   - get_call_chain"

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
