#!/bin/bash
#
# MCP Hook: Check File Size Before Read
#
# This hook checks if a file is a supported source code file
# and suggests using code-outline tools for large files.
#
# Installation:
#   1. Copy to ~/.aisuite/hooks/check_file_size.sh
#   2. chmod +x ~/.aisuite/hooks/check_file_size.sh
#   3. Add hook configuration to ~/.aisuite/hooks.json
#
# Configuration (~/.aisuite/hooks.json):
# {
#   "hooks": {
#     "beforeToolCall": {
#       "Read": {
#         "script": "$HOME/.aisuite/hooks/check_file_size.sh",
#         "continueOnSuccess": true
#       }
#     }
#   }
# }

FILE_PATH="$1"

# Exit if no file path provided
if [ -z "$FILE_PATH" ]; then
  exit 0
fi

# Exit if file doesn't exist
if [ ! -f "$FILE_PATH" ]; then
  exit 0
fi

# Get file extension
EXTENSION="${FILE_PATH##*.}"

# Check if it's a supported source file
if [[ "$EXTENSION" =~ ^(java|py|js|jsx|mjs|cjs|ts|tsx|go)$ ]]; then
  # Get line count
  LINE_COUNT=$(wc -l < "$FILE_PATH" 2>/dev/null || echo "0")

  if [ "$LINE_COUNT" -gt 200 ]; then
    # Estimate tokens: ~12 tokens/line avg (chars/4 heuristic, ~48 chars/line avg)
    FULL_FILE_TOKENS=$((LINE_COUNT * 12))
    # Outline grows with file size: base ~800 tokens + ~1 token per line
    OUTLINE_TOKENS=$((800 + LINE_COUNT))
    REDUCTION=$((FULL_FILE_TOKENS / OUTLINE_TOKENS))

    echo ""
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo "⚠️  LARGE SOURCE FILE DETECTED"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo ""
    echo "📄 File: $(basename "$FILE_PATH")"
    echo "📏 Lines: $LINE_COUNT"
    echo "📊 Est. tokens if read fully: ~$FULL_FILE_TOKENS"
    echo ""
    echo "💡 RECOMMENDATION: Use code-outline tools instead"
    echo ""
    echo "   1️⃣  get_outline(\"$FILE_PATH\")"
    echo "       → Get structure (classes, methods, line numbers)"
    echo "       → Cost: ~$OUTLINE_TOKENS tokens"
    echo ""
    echo "   2️⃣  search_code(\"$FILE_PATH\", \"methodName\")"
    echo "       → Find specific code by name"
    echo "       → Get exact line numbers"
    echo ""
    echo "   3️⃣  extract_lines(\"$FILE_PATH\", start, end)"
    echo "       → Read only the lines you need"
    echo "       → Cost: 50-500 tokens per method"
    echo ""
    echo "💰 TOKEN SAVINGS: ${REDUCTION}x reduction"
    echo "   (~$((FULL_FILE_TOKENS - OUTLINE_TOKENS - 500)) tokens saved)"
    echo ""
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo ""

    # Return success to allow Read to continue if AI still wants to
    exit 0
  fi
fi

# For small files or unsupported types, continue without message
exit 0
