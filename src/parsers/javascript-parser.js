/**
 * JavaScript/TypeScript Parser using Tree-Sitter
 *
 * Extracts:
 * - Imports/Exports
 * - Classes (fields, methods)
 * - Functions
 * - Arrow functions (top-level only)
 */

import Parser from 'tree-sitter';
import JavaScript from 'tree-sitter-javascript';
import { BaseParser } from './base-parser.js';

export class JavaScriptParser extends BaseParser {
  constructor() {
    super();
    this.parser = new Parser();
    // Pass the module namespace object { name, language }, same as java/python/go parsers.
    // Passing only JavaScript.language (the External) can leave tree.language.nodeSubclasses
    this.parser.setLanguage(JavaScript);
  }

  parse(filePath, content) {
    const tree = this.safeParse(content);
    const lines = content.split('\n');

    const outline = {
      file: filePath,
      language: filePath.endsWith('.jsx') ? 'jsx' : 'javascript',
      imports: [],
      exports: [],
      classes: [],
      functions: [],
      totalLines: lines.length,
      estimatedTokens: this.estimateTokens(content),
      outlineTokens: 0,
    };

    // Parse top-level declarations
    for (const node of tree.rootNode.children) {
      switch (node.type) {
        case 'import_statement':
          outline.imports.push(this.parseImport(node, content));
          break;
        case 'export_statement':
          this.parseExport(node, content, outline);
          break;
        case 'class_declaration':
          outline.classes.push(this.parseClass(node, content));
          break;
        case 'function_declaration':
          outline.functions.push(this.parseFunction(node, content));
          break;
        case 'lexical_declaration': // const/let
        case 'variable_declaration': // var
          this.parseVariableDeclaration(node, content, outline);
          break;
      }
    }

    // Limit imports/exports for brevity
    if (outline.imports.length > 15) {
      outline.imports = outline.imports.slice(0, 15);
      outline.imports.push('... more imports');
    }
    if (outline.exports.length > 15) {
      outline.exports = outline.exports.slice(0, 15);
      outline.exports.push('... more exports');
    }

    const outlineJson = JSON.stringify(outline, null, 2);
    outline.outlineTokens = this.estimateTokens(outlineJson);
    outline.tokenReduction = Math.floor(outline.estimatedTokens / outline.outlineTokens);

    return outline;
  }

  parseImport(node, content) {
    return node.text.trim();
  }

  parseExport(node, content, outline) {
    const declaration = node.children.find(
      n => n.type === 'class_declaration' ||
           n.type === 'function_declaration' ||
           n.type === 'lexical_declaration'
    );

    if (declaration) {
      if (declaration.type === 'class_declaration') {
        outline.classes.push(this.parseClass(declaration, content, true));
      } else if (declaration.type === 'function_declaration') {
        outline.functions.push(this.parseFunction(declaration, content, true));
      }
    } else {
      outline.exports.push(node.text.trim());
    }
  }

  parseClass(node, content, isExported = false) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';
    const bodyNode = node.childForFieldName('body');

    const classInfo = {
      name,
      exported: isExported,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
      methods: [],
      fields: [],
    };

    if (bodyNode) {
      for (const member of bodyNode.children) {
        if (member.type === 'method_definition') {
          classInfo.methods.push(this.parseMethod(member, content));
        } else if (member.type === 'field_definition' || member.type === 'public_field_definition') {
          classInfo.fields.push(this.parseField(member, content));
        }
      }
    }

    return classInfo;
  }

  parseMethod(node, content) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';
    const parametersNode = node.childForFieldName('parameters');
    const params = this.parseParameters(parametersNode);

    return {
      name,
      signature: `${name}(${params.join(', ')})`,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };
  }

  parseField(node, content) {
    const nameNode = node.childForFieldName('property');
    const name = nameNode ? nameNode.text : '<unknown>';

    return {
      name,
      line: this.getLineNumber(node),
    };
  }

  parseFunction(node, content, isExported = false) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';
    const parametersNode = node.childForFieldName('parameters');
    const params = this.parseParameters(parametersNode);

    return {
      name,
      exported: isExported,
      signature: `${name}(${params.join(', ')})`,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };
  }

  parseVariableDeclaration(node, content, outline) {
    // Check if it's a function assignment: const foo = () => {} or const bar = function() {}
    for (const declarator of node.children) {
      if (declarator.type === 'variable_declarator') {
        const nameNode = declarator.childForFieldName('name');
        const valueNode = declarator.childForFieldName('value');

        if (valueNode && (valueNode.type === 'arrow_function' || valueNode.type === 'function')) {
          const name = nameNode ? nameNode.text : '<anonymous>';
          const parametersNode = valueNode.childForFieldName('parameters');

          const params = this.parseParameters(parametersNode);
          outline.functions.push({
            name,
            type: 'arrow',
            exported: false,
            signature: `${name}(${params.join(', ')})`,
            lineStart: this.getLineNumber(declarator),
            lineEnd: this.getEndLineNumber(declarator),
          });
        }
      }
    }
  }

  parseParameters(parametersNode) {
    if (!parametersNode) return [];

    const params = [];
    for (const child of parametersNode.children) {
      if (child.type === 'identifier' || child.type === 'required_parameter') {
        params.push(child.text);
      }
    }
    return params;
  }

  getSupportedExtensions() {
    return ['.js', '.jsx', '.mjs', '.cjs'];
  }
}
