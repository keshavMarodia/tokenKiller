#!/bin/bash

###############################################################################
# Code Outline MCP Server - Uninstall Script
#
# Removes the code-outline MCP server configuration from:
# - AI Suite
# - Claude CLI
# - Cursor
# - Claude Desktop
#
# Backups of modified files are preserved.
# All JSON manipulation is handled by config/apply_config.cjs (vanilla Node.js).
###############################################################################

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"
APPLY_CONFIG="$SCRIPT_DIR/config/apply_config.cjs"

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
    echo "   Install Node.js (https://nodejs.org/) or Bun (https://bun.sh/)"
    exit 1
}

echo "════════════════════════════════════════════════════════════════"
echo "Code Outline MCP Server - Uninstall"
echo "════════════════════════════════════════════════════════════════"
echo ""
echo -e "${YELLOW}⚠${NC}  This will remove code-outline configuration from all platforms."
echo ""
read -p "Continue with uninstall? [y/N]: " -n 1 -r
echo ""

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Uninstall cancelled."
    exit 0
fi

echo ""
REMOVED=()

###############################################################################
# AI Suite Cleanup
#
# AI Suite tracks plugins in four places:
#   1. ~/.aisuite/registry.json          — plugin metadata & install info
#   2. ~/.aisuite/marketplaces/aisuite/plugins/code-outline/  — runtime dir
#      (auto-created by AI Suite from registry; symlinks + .mcp.json)
#   3. ~/.aisuite/hooks/  + hooks.json   — optional file-size hooks
#   4. Cache directories                 — CRITICAL: stale cache can override config
#
# All four must be cleaned for a complete removal. If cache is not cleaned,
# platforms may load stale cached configs instead of checking marketplace dirs.
###############################################################################
AISUITE_REGISTRY="$HOME/.aisuite/registry.json"
AISUITE_MARKETPLACE_DIR="$HOME/.aisuite/marketplaces/aisuite/plugins/code-outline"
AISUITE_CACHE="$HOME/.aisuite/cache/code-outline"

if [ -f "$AISUITE_REGISTRY" ] && grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
    echo "🔍 Removing from AI Suite registry..."
    "$NODE_CMD" "$APPLY_CONFIG" remove aisuite "$AISUITE_REGISTRY" && REMOVED+=("AI Suite (registry)")
fi

if [ -d "$AISUITE_MARKETPLACE_DIR" ]; then
    echo "🔍 Removing AI Suite marketplace plugin..."
    rm -rf "$AISUITE_MARKETPLACE_DIR"
    echo "   ✅ Removed marketplace directory"
    REMOVED+=("AI Suite (marketplace)")
fi

if [ -d "$AISUITE_CACHE" ]; then
    echo "🔍 Removing AI Suite cache..."
    rm -rf "$AISUITE_CACHE"
    echo "   ✅ Removed cache directory"
    REMOVED+=("AI Suite (cache)")
fi

###############################################################################
# AI Suite Hooks Cleanup
###############################################################################
AISUITE_HOOKS_DIR="$HOME/.aisuite/hooks"
AISUITE_HOOKS_JSON="$HOME/.aisuite/hooks.json"
HOOK_SCRIPT="$AISUITE_HOOKS_DIR/check_file_size.sh"

if [ -f "$HOOK_SCRIPT" ]; then
    echo "🔍 Removing AI Suite hooks..."
    rm -f "$HOOK_SCRIPT"
    echo "   ✅ Removed hook script"
    REMOVED+=("AI Suite (hooks)")
fi

if [ -f "$AISUITE_HOOKS_JSON" ] && grep -q "check_file_size.sh" "$AISUITE_HOOKS_JSON" 2>/dev/null; then
    echo "🔍 Cleaning hooks.json..."
    "$NODE_CMD" "$APPLY_CONFIG" remove-hooks "$AISUITE_HOOKS_JSON" || true
fi

###############################################################################
# Claude CLI (Standalone) Cleanup
###############################################################################
CLAUDE_CLI_DIR="$HOME/.claude"
CLAUDE_CLI_PLUGINS="$CLAUDE_CLI_DIR/plugins/marketplaces/local/plugins/code-outline"
CLAUDE_SETTINGS="$CLAUDE_CLI_DIR/settings.json"
CLAUDE_CACHE_AISUITE="$CLAUDE_CLI_DIR/plugins/cache/aisuite/code-outline"
CLAUDE_CACHE_LOCAL="$CLAUDE_CLI_DIR/plugins/cache/local/code-outline"

if [ -d "$CLAUDE_CLI_PLUGINS" ]; then
    echo "🔍 Removing Claude CLI plugin..."
    rm -rf "$CLAUDE_CLI_PLUGINS"
    echo "   ✅ Removed plugin directory"
    REMOVED+=("Claude CLI (plugin files)")
fi

if [ -f "$CLAUDE_SETTINGS" ] && grep -q '"code-outline@local"' "$CLAUDE_SETTINGS" 2>/dev/null; then
    echo "🔍 Removing from Claude CLI settings..."
    "$NODE_CMD" "$APPLY_CONFIG" remove claude-cli-settings "$CLAUDE_SETTINGS" && REMOVED+=("Claude CLI (settings)")
fi

# Clean up cached plugin configurations
if [ -d "$CLAUDE_CACHE_AISUITE" ]; then
    echo "🔍 Removing Claude CLI cache (aisuite)..."
    rm -rf "$CLAUDE_CACHE_AISUITE"
    echo "   ✅ Removed cache directory"
    REMOVED+=("Claude CLI (cache-aisuite)")
fi

if [ -d "$CLAUDE_CACHE_LOCAL" ]; then
    echo "🔍 Removing Claude CLI cache (local)..."
    rm -rf "$CLAUDE_CACHE_LOCAL"
    echo "   ✅ Removed cache directory"
    REMOVED+=("Claude CLI (cache-local)")
fi

# Clean up marketplace.json if code-outline is the only plugin
MARKETPLACE_JSON="$CLAUDE_CLI_DIR/plugins/marketplaces/local/.claude-plugin/marketplace.json"
MARKETPLACE_PLUGINS_DIR="$CLAUDE_CLI_DIR/plugins/marketplaces/local/plugins"
if [ -f "$MARKETPLACE_JSON" ]; then
    # Count plugins in marketplace (excluding code-outline which we're removing)
    REMAINING_PLUGINS=$(find "$MARKETPLACE_PLUGINS_DIR" -mindepth 1 -maxdepth 1 -type d ! -name "code-outline" 2>/dev/null | wc -l | tr -d ' ')
    if [ "$REMAINING_PLUGINS" = "0" ]; then
        echo "🔍 Removing local marketplace.json (last plugin)..."
        rm -f "$MARKETPLACE_JSON"
        rmdir "$CLAUDE_CLI_DIR/plugins/marketplaces/local/.claude-plugin" 2>/dev/null || true
        echo "   ✅ Removed marketplace metadata"
        REMOVED+=("Claude CLI (marketplace.json)")
    fi
fi

###############################################################################
# Cursor Cleanup
###############################################################################
CURSOR_CONFIG="$HOME/.cursor/mcp.json"

if [ -f "$CURSOR_CONFIG" ] && grep -q '"code-outline"' "$CURSOR_CONFIG" 2>/dev/null; then
    echo "🔍 Removing from Cursor..."
    "$NODE_CMD" "$APPLY_CONFIG" remove cursor "$CURSOR_CONFIG" && REMOVED+=("Cursor")
fi

CURSOR_RULE_FILE="$HOME/.cursor/rules/code-outline.mdc"
if [ -f "$CURSOR_RULE_FILE" ]; then
    echo "🔍 Removing Cursor rule..."
    rm -f "$CURSOR_RULE_FILE"
    echo "   ✅ Removed Cursor rule"
    REMOVED+=("Cursor (rule)")
fi

###############################################################################
# Claude Code Rule Cleanup
#
# Safety: only removes our specific file (code-outline-tools.md).
#         Never touches the ~/.claude/rules/ directory or any other file.
###############################################################################
CLAUDE_RULE_FILE="$HOME/.claude/rules/code-outline-tools.md"
if [ -f "$CLAUDE_RULE_FILE" ]; then
    echo "🔍 Removing Claude rule..."
    rm -f "$CLAUDE_RULE_FILE"
    echo "   ✅ Removed Claude rule"
    REMOVED+=("Claude (rule)")
fi

###############################################################################
# Claude Desktop Cleanup
###############################################################################
if [[ "$OSTYPE" == "darwin"* ]]; then
    CLAUDE_CONFIG="$HOME/Library/Application Support/Claude/claude_desktop_config.json"
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    CLAUDE_CONFIG="$HOME/.config/Claude/claude_desktop_config.json"
else
    CLAUDE_CONFIG="$APPDATA/Claude/claude_desktop_config.json"
fi

if [ -f "$CLAUDE_CONFIG" ] && grep -q '"code-outline"' "$CLAUDE_CONFIG" 2>/dev/null; then
    echo "🔍 Removing from Claude Desktop..."
    "$NODE_CMD" "$APPLY_CONFIG" remove claude-desktop "$CLAUDE_CONFIG" && REMOVED+=("Claude Desktop")
fi

###############################################################################
# Summary
###############################################################################
echo ""
echo "════════════════════════════════════════════════════════════════"
echo "✅ Uninstall Complete!"
echo "════════════════════════════════════════════════════════════════"
echo ""

if [ ${#REMOVED[@]} -eq 0 ]; then
    echo -e "${YELLOW}⚠${NC}  No code-outline configuration found."
else
    echo -e "${GREEN}Removed from:${NC}"
    for platform in "${REMOVED[@]}"; do
        echo "  ✅ $platform"
    done
    echo ""
    echo -e "${BLUE}ℹ️${NC}  Backup files created with .uninstall-backup extension"
    echo ""
    echo "📋 Backups located at:"
    [ -f "$AISUITE_REGISTRY.uninstall-backup" ] && echo "  • $AISUITE_REGISTRY.uninstall-backup"
    [ -f "$AISUITE_HOOKS_JSON.uninstall-backup" ] && echo "  • $AISUITE_HOOKS_JSON.uninstall-backup"
    [ -f "$CLAUDE_SETTINGS.uninstall-backup" ] && echo "  • $CLAUDE_SETTINGS.uninstall-backup"
    [ -f "$CURSOR_CONFIG.uninstall-backup" ] && echo "  • $CURSOR_CONFIG.uninstall-backup"
    [ -f "$CLAUDE_CONFIG.uninstall-backup" ] && echo "  • $CLAUDE_CONFIG.uninstall-backup"
    echo ""
    echo "🔄 To complete removal, restart your platform(s):"
    for platform in "${REMOVED[@]}"; do
        if [[ "$platform" == AI\ Suite* ]]; then
            echo "  • AI Suite: Quit and restart"
        elif [[ "$platform" == "Claude CLI"* ]]; then
            echo "  • Claude CLI: Start a new session"
        elif [[ "$platform" == Cursor* ]]; then
            echo "  • Cursor: Quit and restart"
        elif [[ "$platform" == "Claude (rule)" ]]; then
            echo "  • Claude Code: Start a new session to pick up rule removal"
        elif [[ "$platform" == "Claude Desktop" ]]; then
            echo "  • Claude Desktop: Quit and restart"
        fi
    done
fi

echo ""
echo "════════════════════════════════════════════════════════════════"
echo ""
