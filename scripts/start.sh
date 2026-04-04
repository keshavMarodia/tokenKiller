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
