/**
 * Base Parser Interface
 *
 * Defines the contract for all language-specific parsers.
 * Each parser extracts structural information (classes, methods, fields)
 * from source code and returns a compact outline.
 */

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
