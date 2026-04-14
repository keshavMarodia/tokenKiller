/**
 * Java Parser using Tree-Sitter
 *
 * Extracts structural information from Java source files:
 * - Package declaration
 * - Imports
 * - Classes/Interfaces
 * - Fields (with types and modifiers)
 * - Methods (with signatures, parameters, return types)
 * - Inner classes
 *
 * Token Reduction Example (2,500-line file):
 * - Full Java file: ~28,000 tokens
 * - Outline: ~3,000 tokens
 * - Reduction: ~9x
 */

import Parser from 'tree-sitter';
import Java from 'tree-sitter-java';
import { BaseParser } from './base-parser.js';

export class JavaParser extends BaseParser {
  constructor() {
    super();
    this.parser = new Parser();
    this.parser.setLanguage(Java);
  }

  /**
   * Parse Java source file
   *
   * @param {string} filePath - Path to Java file
   * @param {string} content - File content
   * @returns {Object} Structured outline
   */
  parse(filePath, content) {
    const tree = this.safeParse(content);
    const lines = content.split('\n');

    const outline = {
      file: filePath,
      language: 'java',
      package: null,
      imports: [],
      classes: [],
      totalLines: lines.length,
      estimatedTokens: this.estimateTokens(content),
      outlineTokens: 0, // Will be calculated at the end
    };

    // Parse package declaration
    const packageNode = tree.rootNode.children.find(
      (n) => n.type === 'package_declaration'
    );
    if (packageNode) {
      outline.package = this.extractText(packageNode, content);
    }

    // Parse imports (limit to first 20 for brevity)
    const importNodes = tree.rootNode.children.filter(
      (n) => n.type === 'import_declaration'
    );
    outline.imports = importNodes
      .slice(0, 20)
      .map((node) => this.extractText(node, content));
    if (importNodes.length > 20) {
      outline.imports.push(`... and ${importNodes.length - 20} more imports`);
    }

    // Parse classes/interfaces
    const typeDeclarations = tree.rootNode.children.filter(
      (n) => n.type === 'class_declaration' || n.type === 'interface_declaration'
    );

    for (const typeNode of typeDeclarations) {
      outline.classes.push(this.parseTypeDeclaration(typeNode, content, null, 0));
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
   * Parse class or interface declaration (recursively for inner classes)
   *
   * @param {Object} node - Tree-sitter node
   * @param {string} content - Full file content
   * @param {string} parentName - Parent class name (null for top-level)
   * @param {number} depth - Nesting depth (for recursion limit)
   * @returns {Object} Class/interface structure
   */
  parseTypeDeclaration(node, content, parentName = null, depth = 0) {
    const MAX_DEPTH = 10; // Prevent stack overflow
    const isInterface = node.type === 'interface_declaration';
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';
    const fullName = parentName ? `${parentName}.${name}` : name;

    const classInfo = {
      type: isInterface ? 'interface' : 'class',
      name: name,
      fullName: fullName,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
      modifiers: this.extractModifiers(node),
      fields: [],
      methods: [],
      innerClasses: [],
    };

    if (parentName) {
      classInfo.parentClass = parentName;
    }

    // Extract body
    const bodyNode = node.childForFieldName('body');
    if (!bodyNode) return classInfo;

    // Parse fields
    const fieldNodes = bodyNode.children.filter(
      (n) => n.type === 'field_declaration'
    );
    for (const fieldNode of fieldNodes) {
      classInfo.fields.push(this.parseField(fieldNode, content));
    }

    // Parse methods
    const methodNodes = bodyNode.children.filter(
      (n) => n.type === 'method_declaration' || n.type === 'constructor_declaration'
    );
    for (const methodNode of methodNodes) {
      classInfo.methods.push(this.parseMethod(methodNode, content));
    }

    // Parse inner classes recursively (with depth limit)
    const innerClassNodes = bodyNode.children.filter(
      (n) => n.type === 'class_declaration' || n.type === 'interface_declaration'
    );

    if (depth < MAX_DEPTH) {
      for (const innerNode of innerClassNodes) {
        classInfo.innerClasses.push(
          this.parseTypeDeclaration(innerNode, content, fullName, depth + 1)
        );
      }
    } else {
      // At max depth, store as flat metadata only
      for (const innerNode of innerClassNodes) {
        const innerName = innerNode.childForFieldName('name');
        classInfo.innerClasses.push({
          name: innerName ? innerName.text : '<anonymous>',
          type: innerNode.type === 'interface_declaration' ? 'interface' : 'class',
          lineStart: this.getLineNumber(innerNode),
          lineEnd: this.getEndLineNumber(innerNode),
          maxDepthReached: true,
        });
      }
    }

    return classInfo;
  }

  /**
   * Parse field declaration into a compact single-line representation.
   */
  parseField(node, content) {
    const typeNode = node.childForFieldName('type');
    const declaratorNode = node.children.find(
      (n) => n.type === 'variable_declarator'
    );

    let name = '<unknown>';
    if (declaratorNode) {
      const nameNode = declaratorNode.childForFieldName('name');
      if (nameNode) name = nameNode.text;
    }

    const modifiers = this.extractModifiers(node);
    const type = typeNode ? typeNode.text : 'unknown';
    const parts = [...modifiers, type, name];

    return {
      name: name,
      declaration: parts.join(' '),
      line: this.getLineNumber(node),
    };
  }

  /**
   * Parse method declaration into a compact signature representation.
   * Produces a single `signature` string instead of separate arrays for
   * modifiers, parameters, and returnType — reduces outline tokens by ~50%.
   */
  parseMethod(node, content) {
    const isConstructor = node.type === 'constructor_declaration';
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<unknown>';
    const modifiers = this.extractModifiers(node);

    let returnType = '';
    if (!isConstructor) {
      const returnTypeNode = node.childForFieldName('type');
      if (returnTypeNode) returnType = returnTypeNode.text;
    }

    const params = [];
    const parametersNode = node.childForFieldName('parameters');
    if (parametersNode) {
      const paramNodes = parametersNode.children.filter(
        (n) => n.type === 'formal_parameter'
      );
      for (const paramNode of paramNodes) {
        const paramType = paramNode.childForFieldName('type');
        const paramName = paramNode.childForFieldName('name');
        const pType = paramType ? paramType.text : 'unknown';
        const pName = paramName ? paramName.text : '';
        params.push(pName ? `${pType} ${pName}` : pType);
      }
    }

    const sigParts = [...modifiers];
    if (returnType) sigParts.push(returnType);
    sigParts.push(`${name}(${params.join(', ')})`);

    return {
      name: name,
      signature: sigParts.join(' '),
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };
  }

  /**
   * Extract modifiers (public, private, static, final, etc.)
   *
   * @param {Object} node - AST node
   * @returns {string[]} Array of modifiers
   */
  extractModifiers(node) {
    const modifiers = [];
    const modifiersNode = node.children.find((n) => n.type === 'modifiers');

    if (modifiersNode) {
      for (const child of modifiersNode.children) {
        if (child.type !== 'marker_annotation' && child.type !== 'annotation') {
          modifiers.push(child.text);
        }
      }
    }

    return modifiers;
  }

  /**
   * Extract text from node
   *
   * @param {Object} node - AST node
   * @param {string} content - Full content
   * @returns {string} Extracted text
   */
  extractText(node, content) {
    return content.substring(node.startIndex, node.endIndex);
  }

  getSupportedExtensions() {
    return ['.java'];
  }
}
