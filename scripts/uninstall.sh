#!/bin/bash

###############################################################################
# Code Outline MCP Server - Uninstall Script
#
# This script removes the code-outline MCP server configuration from:
# - AI Suite
# - Claude CLI
# - Cursor
# - Claude Desktop
#
# Backups of modified files are preserved.
###############################################################################

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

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
###############################################################################
AISUITE_REGISTRY="$HOME/.aisuite/registry.json"

if [ -f "$AISUITE_REGISTRY" ] && grep -q '"code-outline"' "$AISUITE_REGISTRY" 2>/dev/null; then
    echo "🔍 Removing from AI Suite..."
    cp "$AISUITE_REGISTRY" "$AISUITE_REGISTRY.uninstall-backup"

    python3 << 'EOF'
import json
import sys
import os

registry_path = os.path.expanduser("~/.aisuite/registry.json")
try:
    with open(registry_path, 'r') as f:
        data = json.load(f)

    if 'plugins' in data and 'code-outline' in data['plugins']:
        del data['plugins']['code-outline']

    with open(registry_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ Removed from AI Suite")
except Exception as e:
    print(f"   ❌ Error: {e}", file=sys.stderr)
    sys.exit(1)
EOF

    if [ $? -eq 0 ]; then
        REMOVED+=("AI Suite")
    fi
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
    cp "$AISUITE_HOOKS_JSON" "$AISUITE_HOOKS_JSON.uninstall-backup"

    python3 << 'HOOKEOF'
import json
import sys
import os

hooks_path = os.path.expanduser("~/.aisuite/hooks.json")
try:
    with open(hooks_path, 'r') as f:
        data = json.load(f)

    # Remove check_file_size.sh hook from beforeToolCall.Read
    if 'hooks' in data and 'beforeToolCall' in data['hooks']:
        if 'Read' in data['hooks']['beforeToolCall']:
            read_hook = data['hooks']['beforeToolCall']['Read']
            if isinstance(read_hook, dict) and 'check_file_size.sh' in str(read_hook.get('script', '')):
                del data['hooks']['beforeToolCall']['Read']
                print("   ✅ Removed from hooks.json")

            # Clean up empty structures
            if not data['hooks']['beforeToolCall']:
                del data['hooks']['beforeToolCall']
            if not data['hooks']:
                del data['hooks']

    with open(hooks_path, 'w') as f:
        json.dump(data, f, indent=2)

except Exception as e:
    print(f"   ❌ Error: {e}", file=sys.stderr)
    sys.exit(1)
HOOKEOF
fi

###############################################################################
# Claude CLI (Standalone) Cleanup
###############################################################################
CLAUDE_CLI_DIR="$HOME/.claude"
CLAUDE_CLI_PLUGINS="$CLAUDE_CLI_DIR/plugins/marketplaces/local/code-outline"
CLAUDE_SETTINGS="$CLAUDE_CLI_DIR/settings.json"

if [ -d "$CLAUDE_CLI_PLUGINS" ]; then
    echo "🔍 Removing Claude CLI plugin..."
    rm -rf "$CLAUDE_CLI_PLUGINS"
    echo "   ✅ Removed plugin directory"
    REMOVED+=("Claude CLI (plugin files)")
fi

if [ -f "$CLAUDE_SETTINGS" ] && grep -q '"code-outline@local"' "$CLAUDE_SETTINGS" 2>/dev/null; then
    echo "🔍 Removing from Claude CLI settings..."
    cp "$CLAUDE_SETTINGS" "$CLAUDE_SETTINGS.uninstall-backup"

    python3 << 'PYEOF'
import json
import sys
import os

settings_path = os.path.expanduser("~/.claude/settings.json")
try:
    with open(settings_path, 'r') as f:
        data = json.load(f)

    if 'enabledPlugins' in data and 'code-outline@local' in data['enabledPlugins']:
        del data['enabledPlugins']['code-outline@local']

    with open(settings_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ Removed from Claude CLI settings")
except Exception as e:
    print(f"   ❌ Error: {e}", file=sys.stderr)
    sys.exit(1)
PYEOF

    if [ $? -eq 0 ]; then
        REMOVED+=("Claude CLI (settings)")
    fi
fi

###############################################################################
# Cursor Cleanup
###############################################################################
CURSOR_CONFIG="$HOME/.cursor/mcp.json"

if [ -f "$CURSOR_CONFIG" ] && grep -q '"code-outline"' "$CURSOR_CONFIG" 2>/dev/null; then
    echo "🔍 Removing from Cursor..."
    cp "$CURSOR_CONFIG" "$CURSOR_CONFIG.uninstall-backup"

    python3 << 'EOF'
import json
import sys
import os

config_path = os.path.expanduser("~/.cursor/mcp.json")
try:
    with open(config_path, 'r') as f:
        data = json.load(f)

    if 'mcpServers' in data and 'code-outline' in data['mcpServers']:
        del data['mcpServers']['code-outline']

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ Removed from Cursor")
except Exception as e:
    print(f"   ❌ Error: {e}", file=sys.stderr)
    sys.exit(1)
EOF

    if [ $? -eq 0 ]; then
        REMOVED+=("Cursor")
    fi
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
    cp "$CLAUDE_CONFIG" "$CLAUDE_CONFIG.uninstall-backup"

    python3 << 'EOF'
import json
import sys
import os

config_path = os.path.expanduser("$CLAUDE_CONFIG")
if not config_path.startswith('/'):
    # Handle Windows paths
    config_path = "$CLAUDE_CONFIG"

try:
    with open(config_path, 'r') as f:
        data = json.load(f)

    if 'mcpServers' in data and 'code-outline' in data['mcpServers']:
        del data['mcpServers']['code-outline']

    with open(config_path, 'w') as f:
        json.dump(data, f, indent=2)

    print("   ✅ Removed from Claude Desktop")
except Exception as e:
    print(f"   ❌ Error: {e}", file=sys.stderr)
    sys.exit(1)
EOF

    if [ $? -eq 0 ]; then
        REMOVED+=("Claude Desktop")
    fi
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
        if [[ "$platform" == "AI Suite" ]]; then
            echo "  • AI Suite: Quit and restart"
        elif [[ "$platform" == "Claude CLI"* ]]; then
            echo "  • Claude CLI: Start a new session"
        elif [[ "$platform" == "Cursor" ]]; then
            echo "  • Cursor: Quit and restart"
        elif [[ "$platform" == "Claude Desktop" ]]; then
            echo "  • Claude Desktop: Quit and restart"
        fi
    done
fi

echo ""
echo "════════════════════════════════════════════════════════════════"
echo ""
