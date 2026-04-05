/**
 * TypeScript Parser using Tree-Sitter
 *
 * Extracts:
 * - Imports/Exports
 * - Interfaces
 * - Type aliases
 * - Classes (fields, methods)
 * - Functions
 * - Arrow functions (top-level only)
 */

import Parser from 'tree-sitter';
import TypeScript from 'tree-sitter-typescript';
import { BaseParser } from './base-parser.js';

export class TypeScriptParser extends BaseParser {
  constructor() {
    super();
    this.parser = new Parser();
    // tree-sitter-typescript exports both typescript and tsx languages
    this.parser.setLanguage(TypeScript.typescript);

    // Separate parser for TSX files
    this.tsxParser = new Parser();
    this.tsxParser.setLanguage(TypeScript.tsx);
  }

  parse(filePath, content) {
    const isTsx = filePath.endsWith('.tsx');
    const activeParser = isTsx ? this.tsxParser : this.parser;
    const tree = this.safeParseWith(activeParser, content);
    const lines = content.split('\n');

    const outline = {
      file: filePath,
      language: isTsx ? 'tsx' : 'typescript',
      imports: [],
      exports: [],
      interfaces: [],
      typeAliases: [],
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
        case 'interface_declaration':
          outline.interfaces.push(this.parseInterface(node, content));
          break;
        case 'type_alias_declaration':
          outline.typeAliases.push(this.parseTypeAlias(node, content));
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
           n.type === 'interface_declaration' ||
           n.type === 'type_alias_declaration' ||
           n.type === 'lexical_declaration'
    );

    if (declaration) {
      if (declaration.type === 'class_declaration') {
        outline.classes.push(this.parseClass(declaration, content, true));
      } else if (declaration.type === 'function_declaration') {
        outline.functions.push(this.parseFunction(declaration, content, true));
      } else if (declaration.type === 'interface_declaration') {
        outline.interfaces.push(this.parseInterface(declaration, content, true));
      } else if (declaration.type === 'type_alias_declaration') {
        outline.typeAliases.push(this.parseTypeAlias(declaration, content, true));
      }
    } else {
      outline.exports.push(node.text.trim());
    }
  }

  parseInterface(node, content, isExported = false) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';
    const bodyNode = node.childForFieldName('body');

    const interfaceInfo = {
      name,
      exported: isExported,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
      properties: [],
    };

    if (bodyNode) {
      for (const member of bodyNode.children) {
        if (member.type === 'property_signature' || member.type === 'method_signature') {
          const propNameNode = member.childForFieldName('name');
          if (propNameNode) {
            interfaceInfo.properties.push({
              name: propNameNode.text,
              type: member.type === 'method_signature' ? 'method' : 'property',
              line: this.getLineNumber(member),
            });
          }
        }
      }
    }

    return interfaceInfo;
  }

  parseTypeAlias(node, content, isExported = false) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';

    return {
      name,
      exported: isExported,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };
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
        } else if (member.type === 'field_definition' ||
                   member.type === 'public_field_definition' ||
                   member.type === 'property_declaration') {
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
    const nameNode = node.childForFieldName('property') || node.childForFieldName('name');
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
      if (child.type === 'identifier' ||
          child.type === 'required_parameter' ||
          child.type === 'optional_parameter') {
        params.push(child.text);
      }
    }
    return params;
  }

  getSupportedExtensions() {
    return ['.ts', '.tsx'];
  }
}
