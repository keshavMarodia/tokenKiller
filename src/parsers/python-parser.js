/**
 * Python Parser using Tree-Sitter
 *
 * Extracts structural information from Python source files:
 * - Imports
 * - Classes
 * - Functions
 * - Methods
 * - Decorators
 */

import Parser from 'tree-sitter';
import Python from 'tree-sitter-python';
import { BaseParser } from './base-parser.js';

export class PythonParser extends BaseParser {
  constructor() {
    super();
    this.parser = new Parser();
    this.parser.setLanguage(Python);
  }

  /**
   * Parse Python source file
   *
   * @param {string} filePath - Path to Python file
   * @param {string} content - File content
   * @returns {Object} Structured outline
   */
  parse(filePath, content) {
    const tree = this.parser.parse(content);
    const lines = content.split('\n');

    const outline = {
      file: filePath,
      language: 'python',
      imports: [],
      functions: [],
      classes: [],
      totalLines: lines.length,
      estimatedTokens: this.estimateTokens(content),
      outlineTokens: 0,
    };

    // Parse top-level declarations
    for (const node of tree.rootNode.children) {
      if (node.type === 'import_statement' || node.type === 'import_from_statement') {
        outline.imports.push({
          text: node.text.trim(),
          line: this.getLineNumber(node),
        });
      } else if (node.type === 'function_definition') {
        outline.functions.push(this.parseFunction(node, content));
      } else if (node.type === 'class_definition') {
        outline.classes.push(this.parseClass(node, content));
      }
    }

    // Calculate outline size
    const outlineJson = JSON.stringify(outline, null, 2);
    outline.outlineTokens = this.estimateTokens(outlineJson);
    outline.tokenReduction = Math.floor(
      outline.estimatedTokens / outline.outlineTokens
    );

    return outline;
  }

  /**
   * Parse function definition
   *
   * @param {Object} node - Function node
   * @param {string} content - File content
   * @returns {Object} Function info
   */
  parseFunction(node, content) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<unknown>';

    const funcInfo = {
      name: name,
      parameters: [],
      decorators: [],
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };

    // Extract decorators
    const decoratorNodes = node.children.filter((n) => n.type === 'decorator');
    for (const decNode of decoratorNodes) {
      funcInfo.decorators.push(decNode.text.trim());
    }

    // Extract parameters
    const paramsNode = node.childForFieldName('parameters');
    if (paramsNode) {
      const paramNodes = paramsNode.children.filter(
        (n) => n.type === 'identifier' || n.type === 'typed_parameter'
      );
      for (const paramNode of paramNodes) {
        if (paramNode.type === 'identifier') {
          funcInfo.parameters.push({ name: paramNode.text, type: null });
        } else if (paramNode.type === 'typed_parameter') {
          const pName = paramNode.children[0]?.text || '<unknown>';
          const pType = paramNode.children[2]?.text || null;
          funcInfo.parameters.push({ name: pName, type: pType });
        }
      }
    }

    return funcInfo;
  }

  /**
   * Parse class definition
   *
   * @param {Object} node - Class node
   * @param {string} content - File content
   * @returns {Object} Class info
   */
  parseClass(node, content) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<unknown>';

    const classInfo = {
      name: name,
      decorators: [],
      methods: [],
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };

    // Extract decorators
    const decoratorNodes = node.children.filter((n) => n.type === 'decorator');
    for (const decNode of decoratorNodes) {
      classInfo.decorators.push(decNode.text.trim());
    }

    // Extract methods
    const bodyNode = node.children.find((n) => n.type === 'block');
    if (bodyNode) {
      const methodNodes = bodyNode.children.filter(
        (n) => n.type === 'function_definition'
      );
      for (const methodNode of methodNodes) {
        classInfo.methods.push(this.parseFunction(methodNode, content));
      }
    }

    return classInfo;
  }

  getSupportedExtensions() {
    return ['.py'];
  }
}
