/**
 * Go Parser using Tree-Sitter
 *
 * Extracts:
 * - Package declaration
 * - Imports
 * - Type declarations (structs, interfaces)
 * - Functions
 * - Methods (with receiver types)
 * - Constants and variables
 */

import Parser from 'tree-sitter';
import Go from 'tree-sitter-go';
import { BaseParser } from './base-parser.js';

export class GoParser extends BaseParser {
  constructor() {
    super();
    this.parser = new Parser();
    this.parser.setLanguage(Go);
  }

  parse(filePath, content) {
    const tree = this.safeParse(content);
    const lines = content.split('\n');

    const outline = {
      file: filePath,
      language: 'go',
      package: '',
      imports: [],
      structs: [],
      interfaces: [],
      functions: [],
      methods: [],
      constants: [],
      totalLines: lines.length,
      estimatedTokens: this.estimateTokens(content),
      outlineTokens: 0,
    };

    // Parse top-level declarations
    for (const node of tree.rootNode.children) {
      switch (node.type) {
        case 'package_clause':
          outline.package = this.parsePackage(node);
          break;
        case 'import_declaration':
          this.parseImports(node, outline);
          break;
        case 'type_declaration':
          this.parseTypeDeclaration(node, outline);
          break;
        case 'function_declaration':
          outline.functions.push(this.parseFunction(node));
          break;
        case 'method_declaration':
          outline.methods.push(this.parseMethod(node));
          break;
        case 'const_declaration':
          this.parseConstDeclaration(node, outline);
          break;
        case 'var_declaration':
          // Skip variables from outline to keep it concise
          break;
      }
    }

    // Limit imports for brevity
    if (outline.imports.length > 15) {
      outline.imports = outline.imports.slice(0, 15);
      outline.imports.push('... more imports');
    }

    const outlineJson = JSON.stringify(outline, null, 2);
    outline.outlineTokens = this.estimateTokens(outlineJson);
    outline.tokenReduction = Math.floor(outline.estimatedTokens / outline.outlineTokens);

    return outline;
  }

  parsePackage(node) {
    for (const child of node.children) {
      if (child.type === 'package_identifier') {
        return child.text;
      }
    }
    return '';
  }

  parseImports(node, outline) {
    for (const child of node.children) {
      if (child.type === 'import_spec') {
        const pathNode = child.childForFieldName('path');
        if (pathNode) {
          outline.imports.push(pathNode.text);
        }
      } else if (child.type === 'import_spec_list') {
        // Handle import groups
        for (const spec of child.children) {
          if (spec.type === 'import_spec') {
            const pathNode = spec.childForFieldName('path');
            if (pathNode) {
              outline.imports.push(pathNode.text);
            }
          }
        }
      }
    }
  }

  parseTypeDeclaration(node, outline) {
    for (const child of node.children) {
      if (child.type === 'type_spec') {
        const nameNode = child.childForFieldName('name');
        const typeNode = child.childForFieldName('type');

        if (!nameNode || !typeNode) continue;

        const name = nameNode.text;

        if (typeNode.type === 'struct_type') {
          outline.structs.push(this.parseStruct(name, typeNode, child));
        } else if (typeNode.type === 'interface_type') {
          outline.interfaces.push(this.parseInterface(name, typeNode, child));
        }
      }
    }
  }

  parseStruct(name, structNode, parentNode) {
    const structInfo = {
      name,
      lineStart: this.getLineNumber(parentNode),
      lineEnd: this.getEndLineNumber(parentNode),
      fields: [],
    };

    // Find the field_declaration_list inside struct_type
    for (const child of structNode.children) {
      if (child.type === 'field_declaration_list') {
        for (const field of child.children) {
          if (field.type === 'field_declaration') {
            const fieldNames = [];
            let typeNode = null;

            // Extract field names and type
            for (const fieldChild of field.children) {
              if (fieldChild.type === 'field_identifier') {
                fieldNames.push(fieldChild.text);
              } else if (fieldChild.type === 'type_identifier' ||
                         fieldChild.type === 'qualified_type' ||
                         fieldChild.type === 'pointer_type' ||
                         fieldChild.type === 'slice_type' ||
                         fieldChild.type === 'map_type') {
                typeNode = fieldChild;
              }
            }

            if (fieldNames.length > 0) {
              for (const fieldName of fieldNames) {
                structInfo.fields.push({
                  name: fieldName,
                  type: typeNode ? typeNode.text : 'unknown',
                  line: this.getLineNumber(field),
                });
              }
            }
          }
        }
      }
    }

    return structInfo;
  }

  parseInterface(name, interfaceNode, parentNode) {
    const interfaceInfo = {
      name,
      lineStart: this.getLineNumber(parentNode),
      lineEnd: this.getEndLineNumber(parentNode),
      methods: [],
    };

    // Interface methods are direct children as method_elem nodes
    for (const child of interfaceNode.children) {
      if (child.type === 'method_elem') {
        // First child is field_identifier (method name)
        // Then parameter_list(s) for params and return values
        let methodName = null;
        const paramLists = [];

        for (const elemChild of child.children) {
          if (elemChild.type === 'field_identifier') {
            methodName = elemChild.text;
          } else if (elemChild.type === 'parameter_list') {
            paramLists.push(elemChild);
          } else if (elemChild.type === 'type_identifier' ||
                     elemChild.type === 'pointer_type' ||
                     elemChild.type === 'qualified_type') {
            // Single return type (not wrapped in parameter_list)
            paramLists.push(elemChild);
          }
        }

        if (methodName) {
          const parametersNode = paramLists[0];
          const resultNode = paramLists.length > 1 ? paramLists[1] : null;
          const params = parametersNode ? this.parseParameters(parametersNode) : [];
          const result = resultNode ? resultNode.text : '';
          const sig = result
            ? `${methodName}(${params.join(', ')}) ${result}`
            : `${methodName}(${params.join(', ')})`;

          interfaceInfo.methods.push({
            name: methodName,
            signature: sig,
            line: this.getLineNumber(child),
          });
        }
      }
    }

    return interfaceInfo;
  }

  parseFunction(node) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';
    const parametersNode = node.childForFieldName('parameters');
    const resultNode = node.childForFieldName('result');
    const params = this.parseParameters(parametersNode);
    const result = resultNode ? resultNode.text : '';
    const sig = result
      ? `func ${name}(${params.join(', ')}) ${result}`
      : `func ${name}(${params.join(', ')})`;

    return {
      name,
      signature: sig,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };
  }

  parseMethod(node) {
    const nameNode = node.childForFieldName('name');
    const name = nameNode ? nameNode.text : '<anonymous>';
    const receiverNode = node.childForFieldName('receiver');
    const parametersNode = node.childForFieldName('parameters');
    const resultNode = node.childForFieldName('result');

    let receiver = '';
    if (receiverNode) {
      for (const child of receiverNode.children) {
        if (child.type === 'parameter_declaration') {
          const typeNode = child.childForFieldName('type');
          if (typeNode) receiver = typeNode.text;
        }
      }
    }

    const params = this.parseParameters(parametersNode);
    const result = resultNode ? resultNode.text : '';
    const sig = result
      ? `func (${receiver}) ${name}(${params.join(', ')}) ${result}`
      : `func (${receiver}) ${name}(${params.join(', ')})`;

    return {
      name,
      receiver,
      signature: sig,
      lineStart: this.getLineNumber(node),
      lineEnd: this.getEndLineNumber(node),
    };
  }

  parseConstDeclaration(node, outline) {
    for (const child of node.children) {
      if (child.type === 'const_spec') {
        const nameNode = child.childForFieldName('name');
        if (nameNode) {
          outline.constants.push({
            name: nameNode.text,
            line: this.getLineNumber(child),
          });
        }
      }
    }
  }

  parseParameters(parametersNode) {
    if (!parametersNode) return [];

    const params = [];
    for (const child of parametersNode.children) {
      if (child.type === 'parameter_declaration') {
        const names = [];
        const typeNode = child.childForFieldName('type');

        for (const paramChild of child.children) {
          if (paramChild.type === 'identifier') {
            names.push(paramChild.text);
          }
        }

        const typeStr = typeNode ? typeNode.text : '';
        if (names.length > 0) {
          params.push(`${names.join(', ')} ${typeStr}`.trim());
        } else if (typeStr) {
          params.push(typeStr);
        }
      } else if (child.type === 'variadic_parameter_declaration') {
        params.push(child.text);
      }
    }
    return params;
  }

  getSupportedExtensions() {
    return ['.go'];
  }
}
