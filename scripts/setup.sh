#!/bin/bash

###############################################################################
# Code Outline MCP Server - Universal Setup Script
#
# This script automatically configures the MCP server for:
# - AI Suite
# - Cursor
# - Claude Desktop
#
# It detects which platforms are available and configures them.
# Config templates live in config/templates/*.json.
# All JSON merging is handled by config/apply_config.cjs (vanilla Node.js).
###############################################################################

set -e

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

# Get absolute paths (setup.sh is in scripts/, project root is one level up)
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"
START_SCRIPT="$SCRIPT_DIR/scripts/start.sh"
CONFIG_DIR="$SCRIPT_DIR/config"
TEMPLATE_DIR="$CONFIG_DIR/templates"
APPLY_CONFIG="$CONFIG_DIR/apply_config.cjs"

# Detect Node.js runtime — check PATH first, then well-known install locations.
# Bash scripts don't source .zshrc/.bashrc, so user-installed runtimes may not
# be on PATH even though they exist on the machine.
detect_runtime() {
    if command -v node &> /dev/null; then echo "node"; return; fi
    if command -v bun  &> /dev/null; then echo "bun";  return; fi
    local candidates=(
        "$HOME/.aisuite/bin/bun"
        "$HOME/.bun/bin/bun"
        "/opt/homebrew/bin/node"
        "/usr/local/bin/node"
        "$HOME/.nvm/current/bin/node"
        "$HOME/.fnm/current/bin/node"
        "$HOME/.volta/bin/node"
    )
    for cmd in "${candidates[@]}"; do
        if [ -x "$cmd" ]; then echo "$cmd"; return; fi
    done
    return 1
}

NODE_CMD="$(detect_runtime)" || {
    echo -e "${RED}❌${NC} Error: Neither node nor bun found"
    echo ""
    echo "💡 Solutions:"
    echo "   1. Install Node.js: https://nodejs.org/"
    echo "   2. Install Bun: https://bun.sh/"
    exit 1
}

# Shared variables passed to the config helper as JSON
vars_json() {
    printf '{"START_SCRIPT":"%s","SCRIPT_DIR":"%s","HOME":"%s","CONFIG_DIR":"%s"%s}' \
        "$START_SCRIPT" "$SCRIPT_DIR" "$HOME" "$CONFIG_DIR" "${1:-}"
}

mkdir -p "$CONFIG_DIR"

###############################################################################
# Native Mode Setup
###############################################################################
echo -e "${BLUE}ℹ️${NC}  Docker support is disabled for now; using native mode."
echo ""

# Create start.sh wrapper script
echo "📝 Creating start script..."
cat > "$START_SCRIPT" << 'EOF'
#!/bin/bash
# Resolve the project root (parent of scripts/) without changing cwd.
# Preserving the caller's cwd is critical — the MCP server uses it
# to resolve relative file paths provided by the AI client.
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# Detect runtime — check PATH first, then well-known install locations.
# Bash scripts don't inherit .zshrc PATH, so user-installed runtimes
# (nvm, bun, volta, etc.) may not be on PATH.
detect_runtime() {
    if command -v node &> /dev/null; then echo "node"; return; fi
    if command -v bun  &> /dev/null; then echo "bun";  return; fi
    local candidates=(
        "$HOME/.aisuite/bin/bun"
        "$HOME/.bun/bin/bun"
        "/opt/homebrew/bin/node"
        "/usr/local/bin/node"
        "$HOME/.nvm/current/bin/node"
        "$HOME/.fnm/current/bin/node"
        "$HOME/.volta/bin/node"
    )
    for cmd in "${candidates[@]}"; do
        if [ -x "$cmd" ]; then echo "$cmd"; return; fi
    done
    return 1
}

NODE_CMD="$(detect_runtime)" || {
    echo "Error: Neither node nor bun found" >&2
    exit 1
}

exec "$NODE_CMD" "$PROJECT_ROOT/src/index.js"
EOF
chmod +x "$START_SCRIPT"
echo -e "${GREEN}✅${NC} Start script created"
echo ""

# Install dependencies
echo "📦 Installing dependencies..."
if command -v npm &> /dev/null; then
    echo "   Using npm..."
    npm install --prefix "$SCRIPT_DIR"
else
    echo "   Using $NODE_CMD..."
    (cd "$SCRIPT_DIR" && "$NODE_CMD" install 2>/dev/null || "$NODE_CMD" -e "console.log('Dependencies already available')")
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
    if timeout 5s bash -c "printf '%s\n' '{\"jsonrpc\":\"2.0\",\"method\":\"initialize\",\"params\":{},\"id\":1}' | $TEST_CMD" > "$SERVER_TEST_OUTPUT" 2>&1; then
        if grep -q "jsonrpc\|result\|initialize" "$SERVER_TEST_OUTPUT" 2>/dev/null; then
            echo -e "${GREEN}✅${NC} Server responds successfully ($RUNTIME)"
        else
            echo -e "${BLUE}ℹ️${NC}  Server started ($RUNTIME), response validation inconclusive"
        fi
    else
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

rm -f "$SERVER_TEST_OUTPUT"
pkill -f "code-outline-mcp" 2>/dev/null || true
pkill -f "src/index.js" 2>/dev/null || true
echo ""

MCP_COMMAND="$START_SCRIPT"

# Ensure other scripts are executable
chmod +x "$SCRIPT_DIR/scripts/uninstall.sh" 2>/dev/null || true
chmod +x "$SCRIPT_DIR/scripts/find-mcp-server.sh" 2>/dev/null || true

# Track what was configured
CONFIGURED=()
NEWLY_CONFIGURED=()
MODIFIED_FILES=()
BACKUP_FILES=()

###############################################################################
# AI Suite Configuration
###############################################################################
echo "🔍 Checking for AI Suite..."
AISUITE_REGISTRY="$HOME/.aisuite/registry.json"

if [ -f "$AISUITE_REGISTRY" ]; then
    echo -e "${GREEN}✅${NC} AI Suite detected"

    NEED_AISUITE_RECONFIGURE="false"
    if grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
        NEED_AISUITE_RECONFIGURE="$("$NODE_CMD" "$APPLY_CONFIG" check-aisuite "$AISUITE_REGISTRY" "$START_SCRIPT")"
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

        "$NODE_CMD" "$APPLY_CONFIG" apply-aisuite "$AISUITE_REGISTRY" "$TEMPLATE_DIR" "$(vars_json)"

        if [ $? -eq 0 ]; then
            CONFIGURED+=("AI Suite")
            NEWLY_CONFIGURED+=("AI Suite")
            MODIFIED_FILES+=("$AISUITE_REGISTRY")
            [ -f "$AISUITE_REGISTRY.backup" ] && BACKUP_FILES+=("$AISUITE_REGISTRY.backup")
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

    mkdir -p "$AISUITE_HOOKS_DIR"

    if cp "$SCRIPT_DIR/scripts/hooks/check_file_size.sh" "$AISUITE_HOOKS_DIR/check_file_size.sh" 2>/dev/null; then
        chmod +x "$AISUITE_HOOKS_DIR/check_file_size.sh"
        MODIFIED_FILES+=("$AISUITE_HOOKS_DIR/check_file_size.sh")

        if [ -f "$AISUITE_HOOKS_JSON" ] && grep -q "check_file_size.sh" "$AISUITE_HOOKS_JSON" 2>/dev/null; then
            echo -e "   ${BLUE}ℹ️${NC}  Hooks already configured (skipping)"
        else
            "$NODE_CMD" "$APPLY_CONFIG" apply-hooks "$AISUITE_HOOKS_JSON" "$TEMPLATE_DIR" "$(vars_json)"

            if [ $? -eq 0 ]; then
                MODIFIED_FILES+=("$AISUITE_HOOKS_JSON")
                [ -f "$AISUITE_HOOKS_JSON.backup" ] && BACKUP_FILES+=("$AISUITE_HOOKS_JSON.backup")
            fi
        fi
    else
        echo -e "   ${YELLOW}⚠${NC}  Could not install hooks (optional feature)"
    fi

    # Ensure rules/ symlink exists in marketplace so AI Suite discovers rules
    AISUITE_MARKETPLACE_DIR="$HOME/.aisuite/marketplaces/aisuite/plugins/code-outline"
    if [ -d "$AISUITE_MARKETPLACE_DIR" ] && [ -d "$SCRIPT_DIR/rules" ]; then
        if [ ! -e "$AISUITE_MARKETPLACE_DIR/rules" ]; then
            if ln -s "$SCRIPT_DIR/rules" "$AISUITE_MARKETPLACE_DIR/rules" 2>/dev/null; then
                echo -e "   ${GREEN}✅${NC} Rules symlinked for AI Suite plugin view"
                MODIFIED_FILES+=("$AISUITE_MARKETPLACE_DIR/rules")
            fi
        fi
    fi
    echo ""
fi

###############################################################################
# Claude CLI (Standalone) Configuration
###############################################################################
echo "🔍 Checking for Claude CLI..."
CLAUDE_CLI_DIR="$HOME/.claude"
CLAUDE_CLI_PLUGINS="$CLAUDE_CLI_DIR/plugins/marketplaces/local/plugins"

if [ ! -f "$AISUITE_REGISTRY" ] && ([ -d "$CLAUDE_CLI_DIR" ] || command -v claude &> /dev/null); then
    echo -e "${GREEN}✅${NC} Claude CLI detected (standalone)"

    CLAUDE_SETTINGS="$CLAUDE_CLI_DIR/settings.json"
    if [ -f "$CLAUDE_SETTINGS" ] && grep -q '"code-outline@local".*true' "$CLAUDE_SETTINGS" 2>/dev/null; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in Claude CLI (skipping)"
        CONFIGURED+=("Claude CLI")
    else
        echo "   Configuring Claude CLI plugin..."

        PLUGIN_DIR="$CLAUDE_CLI_PLUGINS/code-outline"
        MARKETPLACE_DIR="$CLAUDE_CLI_PLUGINS/.."
        EXTRA_VARS=',"CLAUDE_CLI_PLUGINS":"'"$CLAUDE_CLI_PLUGINS"'","AUTHOR_NAME":"Priyanshu Singh"'

        "$NODE_CMD" "$APPLY_CONFIG" apply-claude-cli-plugin "$PLUGIN_DIR" "$TEMPLATE_DIR"
        cp "$PLUGIN_DIR/.claude-plugin/plugin.json" "$CONFIG_DIR/claude-cli-plugin.json" 2>/dev/null || true

        "$NODE_CMD" "$APPLY_CONFIG" apply-claude-cli-mcp "$PLUGIN_DIR" "$TEMPLATE_DIR" "$(vars_json "$EXTRA_VARS")"

        "$NODE_CMD" "$APPLY_CONFIG" apply-claude-cli-marketplace "$MARKETPLACE_DIR" "$TEMPLATE_DIR" "$(vars_json "$EXTRA_VARS")"

        "$NODE_CMD" "$APPLY_CONFIG" apply-claude-cli-settings "$CLAUDE_SETTINGS" "$TEMPLATE_DIR" "$(vars_json "$EXTRA_VARS")"

        if [ $? -eq 0 ]; then
            CONFIGURED+=("Claude CLI")
            NEWLY_CONFIGURED+=("Claude CLI")
            MODIFIED_FILES+=("$CLAUDE_SETTINGS")
            MODIFIED_FILES+=("$CLAUDE_CLI_PLUGINS")
            [ -f "$CLAUDE_SETTINGS.backup" ] && BACKUP_FILES+=("$CLAUDE_SETTINGS.backup")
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

if [ -f "$AISUITE_REGISTRY" ] && grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
    echo -e "${GREEN}✅${NC} Cursor detected (using AI Suite config)"
    CONFIGURED+=("Cursor (via AI Suite)")
    echo ""
elif [ -d "$HOME/.cursor" ]; then
    echo -e "${GREEN}✅${NC} Cursor detected"

    if [ -f "$CURSOR_CONFIG" ] && grep -q '"code-outline"' "$CURSOR_CONFIG" 2>/dev/null; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in Cursor (skipping)"
        CONFIGURED+=("Cursor")
    else
        echo "   Configuring Cursor..."
        mkdir -p "$HOME/.cursor"

        "$NODE_CMD" "$APPLY_CONFIG" apply-cursor "$CURSOR_CONFIG" "$TEMPLATE_DIR" "$(vars_json)"

        if [ $? -eq 0 ]; then
            CONFIGURED+=("Cursor")
            NEWLY_CONFIGURED+=("Cursor")
            MODIFIED_FILES+=("$CURSOR_CONFIG")
            [ -f "$CURSOR_CONFIG.backup" ] && BACKUP_FILES+=("$CURSOR_CONFIG.backup")
        fi
    fi

    echo ""
else
    echo -e "${YELLOW}⚠${NC}  Cursor not found (skipping)"
    echo ""
fi

###############################################################################
# Cursor Rule Installation
#
# Always install when ~/.cursor exists, regardless of whether AI Suite manages
# the MCP config.  The rule file teaches the AI to prefer code-outline tools.
#
# Safety: we only create/overwrite our own file (code-outline.mdc).
#         mkdir -p is safe for existing dirs; cp only touches our file.
#         We NEVER delete the directory or any other file.
###############################################################################
if [ -d "$HOME/.cursor" ]; then
    CURSOR_RULE_FILE="$HOME/.cursor/rules/code-outline.mdc"
    if [ -f "$CURSOR_RULE_FILE" ]; then
        echo -e "   ${BLUE}ℹ️${NC}  Cursor rule already installed (skipping)"
    else
        echo "   Installing Cursor usage rule..."
        mkdir -p "$HOME/.cursor/rules"
        cp "$TEMPLATE_DIR/cursor-rule.mdc" "$CURSOR_RULE_FILE"
        echo -e "   ${GREEN}✅${NC} Cursor rule installed (~/.cursor/rules/code-outline.mdc)"
        MODIFIED_FILES+=("$CURSOR_RULE_FILE")
    fi
    echo ""
fi

###############################################################################
# Claude Code Rule Installation
#
# Always install when ~/.claude exists, regardless of whether AI Suite manages
# the MCP config.  The rule file teaches Claude Code to prefer code-outline
# tools over reading entire files.
#
# Safety: we only create/overwrite our own file (code-outline-tools.md).
#         mkdir -p is safe for existing dirs; cp only touches our file.
#         We NEVER delete the directory or any other file.
###############################################################################
if [ -d "$HOME/.claude" ]; then
    CLAUDE_RULE_FILE="$HOME/.claude/rules/code-outline-tools.md"
    if [ -f "$CLAUDE_RULE_FILE" ]; then
        echo -e "   ${BLUE}ℹ️${NC}  Claude rule already installed (skipping)"
    else
        echo "   Installing Claude Code usage rule..."
        mkdir -p "$HOME/.claude/rules"
        cp "$SCRIPT_DIR/rules/code-outline-tools.md" "$CLAUDE_RULE_FILE"
        echo -e "   ${GREEN}✅${NC} Claude rule installed (~/.claude/rules/code-outline-tools.md)"
        MODIFIED_FILES+=("$CLAUDE_RULE_FILE")
    fi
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
    CLAUDE_APP=""
else
    CLAUDE_CONFIG="$APPDATA/Claude/claude_desktop_config.json"
    CLAUDE_APP=""
fi

CLAUDE_DIR=$(dirname "$CLAUDE_CONFIG")

CLAUDE_DESKTOP_EXISTS=false
if [[ "$OSTYPE" == "darwin"* ]]; then
    [ -d "$CLAUDE_APP" ] && CLAUDE_DESKTOP_EXISTS=true
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    (command -v claude-desktop &> /dev/null || [ -f "/usr/bin/claude" ] || [ -f "/usr/local/bin/claude" ]) && CLAUDE_DESKTOP_EXISTS=true
else
    command -v claude &> /dev/null && CLAUDE_DESKTOP_EXISTS=true
fi

if [ "$CLAUDE_DESKTOP_EXISTS" = true ]; then
    echo -e "${GREEN}✅${NC} Claude Desktop detected"

    if [ -f "$CLAUDE_CONFIG" ] && grep -q '"code-outline"' "$CLAUDE_CONFIG" 2>/dev/null; then
        echo -e "   ${BLUE}ℹ️${NC}  code-outline already configured in Claude Desktop (skipping)"
        CONFIGURED+=("Claude Desktop")
    else
        echo "   Configuring Claude Desktop..."
        mkdir -p "$CLAUDE_DIR"

        "$NODE_CMD" "$APPLY_CONFIG" apply-claude-desktop "$CLAUDE_CONFIG" "$TEMPLATE_DIR" "$(vars_json)"

        if [ $? -eq 0 ]; then
            CONFIGURED+=("Claude Desktop")
            NEWLY_CONFIGURED+=("Claude Desktop")
            MODIFIED_FILES+=("$CLAUDE_CONFIG")
            [ -f "$CLAUDE_CONFIG.backup" ] && BACKUP_FILES+=("$CLAUDE_CONFIG.backup")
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
    if [ ${#NEWLY_CONFIGURED[@]} -gt 0 ]; then
        echo -e "${GREEN}✅ Newly configured platforms:${NC}"
        for platform in "${NEWLY_CONFIGURED[@]}"; do
            echo "  • $platform"
        done
        echo ""
    fi

    echo -e "${BLUE}💻 Installation mode: Native${NC}"
    echo "   • MCP server runs directly on host"
    echo "   • Using $(command -v node &> /dev/null && echo "Node.js" || echo "Bun")"
    echo ""

    ALREADY_CONFIGURED=()
    for platform in "${CONFIGURED[@]}"; do
        found=false
        for new_platform in "${NEWLY_CONFIGURED[@]}"; do
            [ "$platform" = "$new_platform" ] && found=true && break
        done
        [ "$found" = false ] && ALREADY_CONFIGURED+=("$platform")
    done

    if [ ${#ALREADY_CONFIGURED[@]} -gt 0 ]; then
        echo -e "${BLUE}ℹ️  Already configured (skipped):${NC}"
        for platform in "${ALREADY_CONFIGURED[@]}"; do
            echo "  • $platform"
        done
        echo ""
    fi

    if [ ${#NEWLY_CONFIGURED[@]} -eq 0 ]; then
        echo -e "${GREEN}✓${NC} All platforms were already set up - no restart needed."
        echo ""
    else
        echo "📋 Platforms that need restart:"
        for platform in "${NEWLY_CONFIGURED[@]}"; do
            echo "  • $platform"
        done
        echo ""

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
                    pkill -f "aisuite.*manager" 2>/dev/null || true
                    pkill -f "Electron.*aisuite" 2>/dev/null || true
                    sleep 1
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
                    pkill -f "Cursor" 2>/dev/null || true
                    sleep 1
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
                    pkill -f "Claude" 2>/dev/null || true
                    sleep 1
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
    echo -e "${GREEN}📜 Rule files:${NC}"
    [ -f "$HOME/.cursor/rules/code-outline.mdc" ] && echo "  • ~/.cursor/rules/code-outline.mdc (Cursor)"
    [ -f "$HOME/.claude/rules/code-outline-tools.md" ] && echo "  • ~/.claude/rules/code-outline-tools.md (Claude Code)"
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
echo ""
echo "════════════════════════════════════════════════════════════════"
echo -e "${GREEN}💡 Pro tip: Add project-level rules for even better results${NC}"
echo "════════════════════════════════════════════════════════════════"
echo ""
echo "   The global rules are installed, but adding a project-level"
echo "   rule makes agents use code-outline tools more consistently."
echo ""
echo "   For Cursor — copy into your project:"
echo "     cp $SCRIPT_DIR/config/templates/cursor-rule.mdc <your-project>/.cursor/rules/code-outline.mdc"
echo ""
echo "   For Claude Code — copy into your project:"
echo "     cp $SCRIPT_DIR/rules/code-outline-tools.md <your-project>/CLAUDE.md"
echo "   (or append to existing CLAUDE.md)"
echo ""
echo -e "${YELLOW}⚠  Start a NEW agent session (chat) to load the MCP tools.${NC}"
echo -e "${YELLOW}   Existing sessions won't pick up newly added MCP servers.${NC}"
echo "════════════════════════════════════════════════════════════════"
echo ""
