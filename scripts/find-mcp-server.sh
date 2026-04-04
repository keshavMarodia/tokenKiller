#!/bin/bash

# Find running code-outline-mcp server processes
# Usage: ./find-mcp-server.sh

echo "Code Outline MCP Server Status"
echo "==============================="

# Find actual MCP server processes (node/bun running in code-outline-mcp directory)
SERVERS=$(lsof -c node -c bun 2>/dev/null | grep "code-outline-mcp" | grep cwd | awk '{print $2}' | sort -u)

if [ -z "$SERVERS" ]; then
    echo "Status: NOT RUNNING"
    exit 1
fi

echo "Status: RUNNING"
echo ""

# Track platforms for summary
CURSOR_COUNT=0
AISUITE_COUNT=0
CLAUDE_DESKTOP_COUNT=0
CLAUDE_CLI_COUNT=0
MANUAL_COUNT=0
UNKNOWN_COUNT=0

detect_platform() {
    local pid=$1

    # Check stdin - if it's a tty, it's manual
    local stdin=$(lsof -p $pid 2>/dev/null | awk '$4 == "0u" {print $5}')
    if [ "$stdin" = "CHR" ]; then
        echo "Manual/Terminal"
        return
    fi

    # Check parent process chain for platform
    local current_pid=$pid
    local depth=0
    while [ $depth -lt 10 ]; do
        local ppid=$(ps -p $current_pid -o ppid= 2>/dev/null | tr -d ' ')
        [ -z "$ppid" ] || [ "$ppid" = "1" ] && break

        local parent_cmd=$(ps -p $ppid -o command= 2>/dev/null)

        # Check for Cursor
        if echo "$parent_cmd" | grep -q "Cursor Helper"; then
            echo "Cursor"
            return
        fi

        # Check for AI Suite
        if echo "$parent_cmd" | grep -qE "aisuite|\.aisuite"; then
            echo "AI Suite"
            return
        fi

        # Check for Claude Desktop
        if echo "$parent_cmd" | grep -qE "Claude\.app|claude_desktop"; then
            echo "Claude Desktop"
            return
        fi

        # Check for Claude CLI
        if echo "$parent_cmd" | grep -qE "claude|\.claude"; then
            # Differentiate from Claude Desktop
            if ! echo "$parent_cmd" | grep -q "Claude\.app"; then
                echo "Claude CLI"
                return
            fi
        fi

        current_pid=$ppid
        depth=$((depth + 1))
    done

    echo "Unknown"
}

# Process each server
for PID in $SERVERS; do
    # Verify it's actually a code-outline-mcp server
    CMD=$(ps -p $PID -o command= 2>/dev/null)
    if ! echo "$CMD" | grep -qE "code-outline-mcp|src/index\.js|start\.sh"; then
        continue
    fi

    # Get process details
    PROC_INFO=$(ps -p $PID -o user=,pcpu=,pmem= 2>/dev/null)
    if [ -z "$PROC_INFO" ]; then
        continue
    fi

    USER=$(echo "$PROC_INFO" | awk '{print $1}')
    CPU=$(echo "$PROC_INFO" | awk '{print $2}')
    MEM=$(echo "$PROC_INFO" | awk '{print $3}')

    # Detect platform
    PLATFORM=$(detect_platform $PID)

    # Count by platform
    case "$PLATFORM" in
        "Cursor")
            CURSOR_COUNT=$((CURSOR_COUNT + 1))
            ;;
        "AI Suite")
            AISUITE_COUNT=$((AISUITE_COUNT + 1))
            ;;
        "Claude Desktop")
            CLAUDE_DESKTOP_COUNT=$((CLAUDE_DESKTOP_COUNT + 1))
            ;;
        "Claude CLI")
            CLAUDE_CLI_COUNT=$((CLAUDE_CLI_COUNT + 1))
            ;;
        "Manual/Terminal")
            MANUAL_COUNT=$((MANUAL_COUNT + 1))
            ;;
        *)
            UNKNOWN_COUNT=$((UNKNOWN_COUNT + 1))
            ;;
    esac

    # Get short command (first 100 chars)
    CMD_SHORT=$(echo "$CMD" | head -c 100)

    printf "PID: %-8s User: %-15s Platform: %-18s CPU: %5s%%  MEM: %5s%%\n" \
        "$PID" "$USER" "$PLATFORM" "$CPU" "$MEM"
    echo "Command: $CMD_SHORT"
    echo ""
done

# Show summary
TOTAL=$((CURSOR_COUNT + AISUITE_COUNT + CLAUDE_DESKTOP_COUNT + CLAUDE_CLI_COUNT + MANUAL_COUNT + UNKNOWN_COUNT))

echo "==============================="
echo "Summary:"
[ $CURSOR_COUNT -gt 0 ] && echo "  Cursor:             $CURSOR_COUNT instance(s)"
[ $AISUITE_COUNT -gt 0 ] && echo "  AI Suite:           $AISUITE_COUNT instance(s)"
[ $CLAUDE_DESKTOP_COUNT -gt 0 ] && echo "  Claude Desktop:     $CLAUDE_DESKTOP_COUNT instance(s)"
[ $CLAUDE_CLI_COUNT -gt 0 ] && echo "  Claude CLI:         $CLAUDE_CLI_COUNT instance(s)"
[ $MANUAL_COUNT -gt 0 ] && echo "  Manual/Terminal:    $MANUAL_COUNT instance(s)"
[ $UNKNOWN_COUNT -gt 0 ] && echo "  Unknown:            $UNKNOWN_COUNT instance(s)"
echo "  ─────────────────────────────"
echo "  Total:          $TOTAL process(es)"

exit 0
