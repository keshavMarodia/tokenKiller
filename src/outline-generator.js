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
import { glob } from 'glob';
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
   * Extract specific line range(s) from a file
   *
   * This is the key feature that reduces token usage:
   * After getting an outline, Claude can request just the lines it needs.
   *
   * Supports two modes:
   * 1. Single range: extractLines(path, startLine, endLine, context)
   * 2. Multiple ranges: extractLines(path, ranges, null, context)
   *
   * @param {string} filePath - Path to source file
   * @param {number|Array} startLineOrRanges - Start line (1-indexed) OR array of {start, end} objects
   * @param {number} endLine - End line (1-indexed), ignored if first param is array
   * @param {number} context - Additional context lines before/after
   * @returns {Promise<Object>} Lines with metadata
   */
  async extractLines(filePath, startLineOrRanges, endLine = null, context = 0) {
    const resolvedPath = this.resolveAndValidate(filePath);
    const content = await fs.readFile(resolvedPath, 'utf-8');
    const lines = content.split('\n');

    // Detect if using multiple ranges (new API) or single range (old API)
    const isMultipleRanges = Array.isArray(startLineOrRanges);

    if (!isMultipleRanges) {
      // OLD API: Single range (backward compatible)
      const startLine = startLineOrRanges;
      const actualStart = Math.max(1, startLine - context);
      const actualEnd = Math.min(lines.length, endLine + context);
      const extractedLines = lines.slice(actualStart - 1, actualEnd);

      return {
        file: filePath,
        requestedRange: { start_line: startLine, end_line: endLine },
        actualRange: { start_line: actualStart, end_line: actualEnd },
        contextLines: context,
        totalLines: lines.length,
        lines: extractedLines,
        content: extractedLines.join('\n'),
        estimatedTokens: Math.ceil(extractedLines.join('\n').length / 4),
      };
    }

    // NEW API: Multiple ranges
    const ranges = startLineOrRanges;
    const results = [];
    let totalTokens = 0;

    for (const range of ranges) {
      const startLine = range.start_line;
      const rangeEndLine = range.end_line;
      const actualStart = Math.max(1, startLine - context);
      const actualEnd = Math.min(lines.length, rangeEndLine + context);
      const extractedLines = lines.slice(actualStart - 1, actualEnd);

      const numberedLines = extractedLines.map((line, idx) => {
        const lineNum = actualStart + idx;
        return `${lineNum.toString().padStart(5, ' ')}│ ${line}`;
      });

      const tokens = Math.ceil(extractedLines.join('\n').length / 4);
      totalTokens += tokens;

      results.push({
        requested: { start_line: startLine, end_line: rangeEndLine },
        actual: { start_line: actualStart, end_line: actualEnd },
        content: numberedLines.join('\n'),
        lineCount: extractedLines.length,
        estimatedTokens: tokens,
      });
    }

    return {
      file: filePath,
      totalLines: lines.length,
      contextLines: context,
      rangeCount: results.length,
      ranges: results,
      totalTokens: totalTokens,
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

    // Recursive helper to search within a class and its inner classes
    const searchInClass = (classObj, parentName = null) => {
      const fullName = parentName ? `${parentName}.${classObj.name}` : classObj.name;

      // Check if this class matches
      if (classObj.name && classObj.name.toLowerCase().includes(needle)) {
        results.push({
          type: classObj.type || 'class',
          name: fullName,
          lineStart: classObj.lineStart,
          lineEnd: classObj.lineEnd,
          parentClass: parentName,
        });
      }

      // Search methods in this class
      for (const method of classObj.methods || []) {
        if (method.name && method.name.toLowerCase().includes(needle)) {
          results.push({
            type: 'method',
            name: `${fullName}.${method.name}`,
            lineStart: method.lineStart,
            lineEnd: method.lineEnd,
            parentClass: fullName,
          });
        }
      }

      // Recursively search inner classes
      for (const innerClass of classObj.innerClasses || []) {
        searchInClass(innerClass, fullName);
      }
    };

    // Search all top-level classes
    for (const cls of outline.classes || []) {
      searchInClass(cls);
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
   * Search for a method/function/class by name across multiple files in a directory
   *
   * @param {string} dirPath - Directory path to search in
   * @param {string} searchName - Name to search for
   * @param {string} filePattern - Optional glob pattern (default: all supported files)
   * @param {number} maxResults - Maximum results to return (default: 50)
   * @returns {Promise<Object>} Search results across all matching files
   */
  async searchInDirectory(dirPath, searchName, filePattern = null, maxResults = 50) {
    if (!dirPath || typeof dirPath !== 'string') {
      return {
        error: 'directory_path is required',
        searchName,
        results: [],
      };
    }

    if (!searchName || typeof searchName !== 'string') {
      return {
        error: 'search_name is required',
        directory: dirPath,
        results: [],
      };
    }

    const resolvedDir = path.resolve(dirPath);

    if (!existsSync(resolvedDir)) {
      return {
        error: `Directory not found: ${resolvedDir}`,
        searchName,
        results: [],
      };
    }

    const stat = statSync(resolvedDir);
    if (!stat.isDirectory()) {
      return {
        error: `Path is not a directory: ${resolvedDir}`,
        searchName,
        results: [],
      };
    }

    // Default pattern: all supported file types
    const pattern = filePattern || '**/*.{java,py,js,jsx,ts,tsx,go}';

    // Find matching files
    const files = await glob(pattern, {
      cwd: resolvedDir,
      absolute: true,
      ignore: ['**/node_modules/**', '**/build/**', '**/dist/**', '**/target/**', '**/.git/**'],
      nodir: true,
    });

    const results = [];
    let filesSearched = 0;
    const errors = [];

    for (const file of files) {
      if (results.length >= maxResults) break;

      try {
        filesSearched++;
        const fileResults = await this.searchByName(file, searchName);

        for (const match of fileResults.matches || []) {
          if (results.length >= maxResults) break;
          results.push({
            ...match,
            file: path.relative(resolvedDir, file),
            absolutePath: file,
          });
        }
      } catch (err) {
        // Skip files that can't be parsed
        errors.push({
          file: path.relative(resolvedDir, file),
          error: err.message,
        });
      }
    }

    return {
      searchTerm: searchName,
      directory: resolvedDir,
      pattern: pattern,
      filesSearched: filesSearched,
      totalFiles: files.length,
      results: results,
      resultCount: results.length,
      errors: errors.length > 0 ? errors.slice(0, 10) : undefined, // Report first 10 errors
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
    const stripClassDetail = (cls) => {
      for (const field of cls.fields || []) stripFieldDetail(field);
      for (const method of cls.methods || []) stripMethodDetail(method);
      // Recursively strip inner classes
      for (const innerCls of cls.innerClasses || []) stripClassDetail(innerCls);
    };

    for (const cls of outline.classes || []) {
      stripClassDetail(cls);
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
    const collapseClass = (cls) => {
      collapseFields(cls);
      cls.methods = (cls.methods || []).map(collapseMethod);
      // Recursively collapse inner classes
      for (const innerCls of cls.innerClasses || []) {
        collapseClass(innerCls);
      }
    };

    for (const cls of outline.classes || []) {
      collapseClass(cls);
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
