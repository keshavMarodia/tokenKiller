/**
 * Outline Generator
 *
 * Main orchestrator that:
 * 1. Routes files to appropriate parsers based on extension
 * 2. Manages caching to avoid re-parsing unchanged files
 * 3. Provides line-range extraction for targeted reading
 */

import fs from 'fs/promises';
import { existsSync, statSync } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { JavaParser } from './parsers/java-parser.js';
import { PythonParser } from './parsers/python-parser.js';
import { JavaScriptParser } from './parsers/javascript-parser.js';
import { TypeScriptParser } from './parsers/typescript-parser.js';
import { GoParser } from './parsers/go-parser.js';

export class OutlineGenerator {
  constructor() {
    // Initialize parsers
    this.parsers = [
      new JavaParser(),
      new PythonParser(),
      new JavaScriptParser(),
      new TypeScriptParser(),
      new GoParser(),
    ];

    // Build extension-to-parser mapping
    this.parserMap = new Map();
    for (const parser of this.parsers) {
      for (const ext of parser.getSupportedExtensions()) {
        this.parserMap.set(ext, parser);
      }
    }

    // Cache: filePath -> { hash, outline }
    this.cache = new Map();
  }

  /**
   * Resolve and validate a file path before any I/O.
   * Produces actionable error messages instead of bare "Invalid argument".
   */
  resolveAndValidate(filePath) {
    if (!filePath || typeof filePath !== 'string') {
      throw new Error(
        `file_path is required (got ${filePath === undefined ? 'undefined' : JSON.stringify(filePath)})`
      );
    }

    const cleaned = filePath.trim();
    if (!cleaned) {
      throw new Error('file_path is empty after trimming whitespace');
    }

    if (!path.isAbsolute(cleaned)) {
      throw new Error(
        `file_path must be an absolute path, got relative: "${cleaned}"\n` +
        `  Hint: use the full path, e.g. /Users/.../project/${cleaned}`
      );
    }

    const resolved = path.resolve(cleaned);

    if (!existsSync(resolved)) {
      throw new Error(`File not found: ${resolved}`);
    }

    const stat = statSync(resolved);
    if (!stat.isFile()) {
      throw new Error(
        `Path is not a file (${stat.isDirectory() ? 'it is a directory' : 'unknown type'}): ${resolved}`
      );
    }

    return resolved;
  }

  /**
   * Generate outline for a file
   *
   * @param {string} filePath - Path to source file
   * @param {boolean} useCache - Whether to use cached outline
   * @returns {Promise<Object>} Outline object
   */
  async generateOutline(filePath, useCache = true) {
    const resolvedPath = this.resolveAndValidate(filePath);

    // Read file content
    const content = await fs.readFile(resolvedPath, 'utf-8');
    const contentHash = this.hashContent(content);

    // Check cache
    if (useCache && this.cache.has(resolvedPath)) {
      const cached = this.cache.get(resolvedPath);
      if (cached.hash === contentHash) {
        return { ...cached.outline, fromCache: true };
      }
    }

    // Determine parser
    const ext = path.extname(resolvedPath);
    const parser = this.parserMap.get(ext);

    if (!parser) {
      throw new Error(
        `Unsupported file type: ${ext}. Supported: ${Array.from(
          this.parserMap.keys()
        ).join(', ')}`
      );
    }

    // Parse file
    const outline = parser.parse(resolvedPath, content);
    outline.fromCache = false;

    this.compactIfNeeded(outline);

    // Cache the result
    this.cache.set(resolvedPath, { hash: contentHash, outline });

    return outline;
  }

  /**
   * Extract specific line range from a file
   *
   * This is the key feature that reduces token usage:
   * After getting an outline, Claude can request just the lines it needs.
   *
   * @param {string} filePath - Path to source file
   * @param {number} startLine - Start line (1-indexed)
   * @param {number} endLine - End line (1-indexed)
   * @param {number} context - Additional context lines before/after
   * @returns {Promise<Object>} Lines with metadata
   */
  async extractLines(filePath, startLine, endLine, context = 0) {
    const resolvedPath = this.resolveAndValidate(filePath);
    const content = await fs.readFile(resolvedPath, 'utf-8');
    const lines = content.split('\n');

    // Apply context padding
    const actualStart = Math.max(1, startLine - context);
    const actualEnd = Math.min(lines.length, endLine + context);

    // Extract lines (convert to 0-indexed)
    const extractedLines = lines.slice(actualStart - 1, actualEnd);

    return {
      file: filePath,
      requestedRange: { start: startLine, end: endLine },
      actualRange: { start: actualStart, end: actualEnd },
      contextLines: context,
      totalLines: lines.length,
      lines: extractedLines,
      content: extractedLines.join('\n'),
      estimatedTokens: Math.ceil(extractedLines.join('\n').length / 4),
    };
  }

  /**
   * Search for a method/function/class by name
   *
   * @param {string} filePath - Path to source file
   * @param {string} searchName - Name to search for
   * @returns {Promise<Object>} Search results with line ranges
   */
  async searchByName(filePath, searchName) {
    if (!searchName) {
      return { file: filePath, searchName, matches: [], count: 0, error: 'search_name is required' };
    }
    const outline = await this.generateOutline(filePath);
    const results = [];
    const needle = searchName.toLowerCase();

    for (const cls of outline.classes || []) {
      if (cls.name && cls.name.toLowerCase().includes(needle)) {
        results.push({
          type: 'class',
          name: cls.name,
          lineStart: cls.lineStart,
          lineEnd: cls.lineEnd,
        });
      }

      for (const method of cls.methods || []) {
        if (method.name && method.name.toLowerCase().includes(needle)) {
          results.push({
            type: 'method',
            name: `${cls.name}.${method.name}`,
            lineStart: method.lineStart,
            lineEnd: method.lineEnd,
          });
        }
      }
    }

    for (const func of outline.functions || []) {
      if (func.name && func.name.toLowerCase().includes(needle)) {
        results.push({
          type: 'function',
          name: func.name,
          lineStart: func.lineStart,
          lineEnd: func.lineEnd,
        });
      }
    }

    // Go: structs, interfaces, top-level methods
    for (const s of outline.structs || []) {
      if (s.name && s.name.toLowerCase().includes(needle)) {
        results.push({ type: 'struct', name: s.name, lineStart: s.lineStart, lineEnd: s.lineEnd });
      }
    }
    for (const iface of outline.interfaces || []) {
      if (iface.name && iface.name.toLowerCase().includes(needle)) {
        results.push({ type: 'interface', name: iface.name, lineStart: iface.lineStart, lineEnd: iface.lineEnd });
      }
      for (const method of iface.methods || []) {
        if (method.name && method.name.toLowerCase().includes(needle)) {
          results.push({ type: 'method', name: `${iface.name}.${method.name}`, lineStart: method.line, lineEnd: method.line });
        }
      }
    }
    for (const method of outline.methods || []) {
      if (method.name && method.name.toLowerCase().includes(needle)) {
        const prefix = method.receiver ? `(${method.receiver}).` : '';
        results.push({ type: 'method', name: `${prefix}${method.name}`, lineStart: method.lineStart, lineEnd: method.lineEnd });
      }
    }

    return {
      file: filePath,
      searchName: searchName,
      matches: results,
      count: results.length,
    };
  }

  /**
   * If the outline exceeds ~15K tokens, progressively strip detail so that
   * the output stays consumable by agents (most have 25K-token read limits).
   *
   * Pass 1: drop imports, field declarations, and method signatures (keep names + lines).
   * Pass 2: if still too large, drop individual field entries entirely and collapse
   *          methods to a minimal "name:lineStart-lineEnd" list.
   */
  compactIfNeeded(outline) {
    const TOKEN_LIMIT = 15000;
    const estimate = () => Math.ceil(JSON.stringify(outline).length / 4);

    if (estimate() <= TOKEN_LIMIT) return;

    // Pass 1: strip signatures, parameters, decorators, field details
    outline._compacted = 'pass1';
    outline.imports = [];

    const stripMethodDetail = (m) => {
      delete m.signature;
      delete m.parameters;
      delete m.returnType;
      delete m.modifiers;
      delete m.type;
      delete m.decorators;
    };
    const stripFieldDetail = (f) => {
      delete f.declaration;
      delete f.type;
      delete f.modifiers;
    };

    for (const cls of outline.classes || []) {
      for (const field of cls.fields || []) stripFieldDetail(field);
      for (const method of cls.methods || []) stripMethodDetail(method);
    }
    for (const func of outline.functions || []) stripMethodDetail(func);
    // Go structures
    for (const s of outline.structs || []) {
      for (const field of s.fields || []) stripFieldDetail(field);
    }
    for (const iface of outline.interfaces || []) {
      for (const method of iface.methods || []) stripMethodDetail(method);
    }
    for (const method of outline.methods || []) stripMethodDetail(method);

    if (estimate() <= TOKEN_LIMIT) return;

    // Pass 2: collapse fields to counts, methods to name + line range
    outline._compacted = 'pass2';
    const collapseMethod = (m) => ({
      name: m.name,
      lines: `${m.lineStart || m.line}-${m.lineEnd || m.line}`,
    });
    const collapseFields = (container) => {
      const count = (container.fields || []).length;
      if (count > 0) {
        container.fieldCount = count;
        delete container.fields;
      }
    };

    for (const cls of outline.classes || []) {
      collapseFields(cls);
      cls.methods = (cls.methods || []).map(collapseMethod);
    }
    for (const s of outline.structs || []) {
      collapseFields(s);
    }
    for (const iface of outline.interfaces || []) {
      iface.methods = (iface.methods || []).map(collapseMethod);
    }
    outline.functions = (outline.functions || []).map(collapseMethod);
    outline.methods = (outline.methods || []).map(collapseMethod);
  }

  /**
   * Hash file content for caching
   *
   * @param {string} content - File content
   * @returns {string} SHA-256 hash
   */
  hashContent(content) {
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  /**
   * Clear cache (useful for testing or after bulk file changes)
   */
  clearCache() {
    this.cache.clear();
  }

  /**
   * Get cache statistics
   *
   * @returns {Object} Cache stats
   */
  getCacheStats() {
    return {
      cachedFiles: this.cache.size,
      supportedExtensions: Array.from(this.parserMap.keys()),
    };
  }
}
