/**
 * Base Parser Interface
 *
 * Defines the contract for all language-specific parsers.
 * Each parser extracts structural information (classes, methods, fields)
 * from source code and returns a compact outline.
 */

// tree-sitter 0.21.x string parse is limited to ~32KB.
// For larger content we use the callback-based API which has no size limit.
const TS_STRING_LIMIT = 32 * 1024;

export class BaseParser {
  /**
   * Parse a source file and generate an outline
   *
   * @param {string} filePath - Path to the source file
   * @param {string} content - File content as string
   * @returns {Object} Outline object with structure metadata
   */
  parse(filePath, content) {
    throw new Error('parse() must be implemented by subclass');
  }

  /**
   * Get supported file extensions
   *
   * @returns {string[]} Array of file extensions (e.g., ['.java', '.py'])
   */
  getSupportedExtensions() {
    throw new Error('getSupportedExtensions() must be implemented by subclass');
  }

  /**
   * Safely parse content with tree-sitter, handling the 32KB string limit
   * in tree-sitter 0.21.x by falling back to callback-based parsing.
   *
   * @param {string} content - Source code to parse
   * @returns {Object} tree-sitter Tree
   */
  safeParse(content) {
    return this.safeParseWith(this.parser, content);
  }

  /**
   * Same as safeParse but accepts an explicit parser instance.
   * Needed for parsers that maintain multiple tree-sitter parsers (e.g. TS vs TSX).
   */
  safeParseWith(parser, content) {
    if (content.length <= TS_STRING_LIMIT) {
      return parser.parse(content);
    }
    return parser.parse((index) => content.slice(index, index + 4096));
  }

  /**
   * Calculate approximate token count for a piece of text
   * Rough estimate: 1 token ≈ 4 characters
   *
   * @param {string} text - Text to estimate
   * @returns {number} Estimated token count
   */
  estimateTokens(text) {
    return Math.ceil(text.length / 4);
  }

  /**
   * Extract line number from tree-sitter node
   *
   * @param {Object} node - Tree-sitter node
   * @returns {number} Line number (1-indexed)
   */
  getLineNumber(node) {
    return node.startPosition.row + 1;
  }

  /**
   * Extract end line number from tree-sitter node
   *
   * @param {Object} node - Tree-sitter node
   * @returns {number} End line number (1-indexed)
   */
  getEndLineNumber(node) {
    return node.endPosition.row + 1;
  }
}
