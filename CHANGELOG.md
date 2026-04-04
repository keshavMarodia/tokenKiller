# Changelog

All notable changes to the Code Outline MCP Server will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2024-04-03

### Added - Automatic Setup & Configuration

- **TypeScript parser** (`.ts`, `.tsx`)
  - Full support for interfaces with properties
  - Type aliases extraction
  - Classes with methods and fields
  - Functions and arrow functions
  - TSX/React support
- **Go parser** (`.go`)
  - Package declarations
  - Imports
  - Structs with fields (all Go types supported)
  - Interfaces with methods
  - Functions and methods with receivers
  - Constants
  - Full Go idiom support (receivers, multiple return values)

### Added - AI Discovery Features

- **MCP Server Instructions Resource** (Built-in)
  - Ultra-concise `instructions://code-outline` resource
  - Optimized for LLM reading (cut from 200+ lines to 50 lines)
  - Decision trees, workflows, and examples
  - Automatically loaded by MCP clients
- **Automatic Configuration via setup.sh**
  - ✅ Eager tool loading (tools appear immediately)
  - ✅ Auto-approval (no permission prompts)
  - ✅ Pre-execution hooks (automatic suggestions for large files)
  - ✅ All configured automatically for AI Suite, Cursor, Claude Desktop
- **Enhanced Tool Descriptions** (Built-in)
  - Added keywords like "CRITICAL", "ALWAYS"
  - When-to-use guidance in tool definitions
  - Workflow examples

### Added - Documentation

- **Configuration Guide** (`docs/CONFIGURATION_GUIDE.md`)
  - Manual configuration reference
  - Platform-specific examples
  - Verification steps
  - Troubleshooting section
  - Notes on automatic setup
- **Example Configurations**
  - `examples/config/aisuite-registry.json`
  - `examples/config/aisuite-hooks.json`
  - `examples/config/claude-desktop-config.json`
  - `examples/config/cursor-mcp.json`
- **Hook Scripts**
  - `examples/hooks/check_file_size.sh`
  - Automatic suggestions for large files
  - Auto-installed by setup.sh

### Changed

- Updated supported extensions list in all documentation
- Enhanced README with advanced configuration section
- Improved server startup messages to show all supported extensions
- Updated package.json keywords for better discoverability

### Fixed

- Go parser: Package name extraction now works correctly
- Go parser: Struct fields now properly extracted with types
- Go parser: Interface methods now correctly parsed from `method_elem` nodes
- TypeScript parser: Handles both `.ts` and `.tsx` files correctly

## [1.0.0] - 2024-01-XX

### Added

- Initial release
- Java parser (`.java`)
- Python parser (`.py`)
- JavaScript parser (`.js`, `.jsx`, `.mjs`, `.cjs`)
- Core MCP tools:
  - `get_outline` - Get file structure
  - `extract_lines` - Read specific lines
  - `search_code` - Find by name
  - `cache_stats` - View statistics
- Smart caching system
- Token usage estimation
- Tree-sitter based parsing
- Support for multiple MCP clients:
  - AI Suite / Claude CLI
  - Claude Desktop
  - Cursor
- Setup and uninstall scripts
- Comprehensive documentation

---

## Version Numbering

- **Major version** (X.0.0): Breaking changes, major feature additions
- **Minor version** (1.X.0): New features, language support, non-breaking changes
- **Patch version** (1.0.X): Bug fixes, documentation updates, minor improvements

## Future Roadmap

See [README.md](README.md#future-enhancements) for planned features including:

- Rust parser
- C++ parser
- C# parser
- Semantic search
- Diff mode

