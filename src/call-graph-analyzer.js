/**
 * Call Graph Analyzer
 *
 * Analyzes function/method call relationships to answer:
 * - What does this function call? (callees)
 * - What calls this function? (callers)
 * - Full call chain visualization
 *
 * Supports: Java, JavaScript, JSX, TypeScript, TSX, Go, Python
 */

import Parser from 'tree-sitter';
import JavaScript from 'tree-sitter-javascript';
import Java from 'tree-sitter-java';
import Python from 'tree-sitter-python';
import TypeScript from 'tree-sitter-typescript';
import Go from 'tree-sitter-go';
import fs from 'fs/promises';
import { existsSync, statSync } from 'fs';
import path from 'path';

const TS_STRING_LIMIT = 32 * 1024;

const LANG_CONFIGS = {
  java: {
    grammar: Java,
    extractFunctions: extractJavaFunctions,
    extractCalls: extractJavaCalls,
  },
  javascript: {
    grammar: JavaScript.language || JavaScript,
    extractFunctions: extractJsFunctions,
    extractCalls: extractJsCalls,
  },
  typescript: {
    grammar: TypeScript.typescript,
    extractFunctions: extractJsFunctions,
    extractCalls: extractJsCalls,
  },
  tsx: {
    grammar: TypeScript.tsx,
    extractFunctions: extractJsFunctions,
    extractCalls: extractJsCalls,
  },
  python: {
    grammar: Python,
    extractFunctions: extractPythonFunctions,
    extractCalls: extractPythonCalls,
  },
  go: {
    grammar: Go,
    extractFunctions: extractGoFunctions,
    extractCalls: extractGoCalls,
  },
};

const EXT_TO_LANG = {
  '.java': 'java',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'tsx',
  '.py': 'python',
  '.go': 'go',
};

// ── Helpers ─────────────────────────────────────────────────────────────────

function getText(node, content) {
  if (!node) return '';
  return content.slice(node.startIndex, node.endIndex);
}

function traverse(node, visitor) {
  visitor(node);
  for (let i = 0; i < node.childCount; i++) {
    traverse(node.child(i), visitor);
  }
}

function findParentClass(node, content) {
  let current = node.parent;
  while (current) {
    if (current.type === 'class_declaration') {
      const nameNode = current.childForFieldName('name');
      return getText(nameNode, content);
    }
    current = current.parent;
  }
  return null;
}

// ── Java extraction ─────────────────────────────────────────────────────────

function extractJavaFunctions(root, content) {
  const functions = {};

  traverse(root, (node) => {
    if (node.type === 'method_declaration' || node.type === 'constructor_declaration') {
      const nameNode = node.childForFieldName('name');
      const name = getText(nameNode, content);
      if (!name) return;

      const body = node.childForFieldName('body');
      const className = findParentClass(node, content);
      const fullName = className ? `${className}.${name}` : name;

      functions[fullName] = {
        name: fullName,
        lineStart: node.startPosition.row + 1,
        lineEnd: node.endPosition.row + 1,
        calls: body ? extractJavaCalls(body, content) : [],
        type: node.type === 'constructor_declaration' ? 'constructor' : 'method',
        class: className,
      };
    }
  });

  return functions;
}

function extractJavaCalls(node, content) {
  const calls = [];

  traverse(node, (n) => {
    if (n.type === 'method_invocation') {
      const nameNode = n.childForFieldName('name');
      const objectNode = n.childForFieldName('object');

      const methodName = getText(nameNode, content);
      const objectName = getText(objectNode, content);
      const callName = objectName ? `${objectName}.${methodName}` : methodName;

      if (callName) {
        calls.push({ name: callName, line: n.startPosition.row + 1 });
      }
    }

    if (n.type === 'object_creation_expression') {
      const typeNode = n.childForFieldName('type');
      const typeName = getText(typeNode, content);
      if (typeName) {
        calls.push({ name: `new ${typeName}`, line: n.startPosition.row + 1 });
      }
    }
  });

  return calls;
}

// ── JavaScript/TypeScript extraction ────────────────────────────────────────

function extractJsFunctions(root, content) {
  const functions = {};

  traverse(root, (node) => {
    if (node.type === 'function_declaration') {
      const name = getText(node.childForFieldName('name'), content);
      const body = node.childForFieldName('body');
      if (name) {
        functions[name] = {
          name,
          lineStart: node.startPosition.row + 1,
          lineEnd: node.endPosition.row + 1,
          calls: body ? extractJsCalls(body, content) : [],
          type: 'function',
        };
      }
    }

    if (node.type === 'variable_declarator') {
      const name = getText(node.childForFieldName('name'), content);
      const value = node.childForFieldName('value');
      if (value && (value.type === 'arrow_function' || value.type === 'function')) {
        const body = value.childForFieldName('body');
        if (name) {
          functions[name] = {
            name,
            lineStart: node.startPosition.row + 1,
            lineEnd: node.endPosition.row + 1,
            calls: body ? extractJsCalls(body, content) : [],
            type: 'arrow_function',
          };
        }
      }
    }

    if (node.type === 'method_definition') {
      const name = getText(node.childForFieldName('name'), content);
      const body = node.childForFieldName('body');
      const className = findParentClass(node, content);
      const fullName = className ? `${className}.${name}` : name;

      if (name) {
        functions[fullName] = {
          name: fullName,
          lineStart: node.startPosition.row + 1,
          lineEnd: node.endPosition.row + 1,
          calls: body ? extractJsCalls(body, content) : [],
          type: 'method',
          class: className,
        };
      }
    }
  });

  return functions;
}

function extractJsCalls(node, content) {
  const calls = [];

  traverse(node, (n) => {
    if (n.type === 'call_expression') {
      const functionNode = n.childForFieldName('function');
      if (functionNode) {
        let callName;
        if (functionNode.type === 'member_expression') {
          const obj = getText(functionNode.childForFieldName('object'), content);
          const prop = getText(functionNode.childForFieldName('property'), content);
          callName = `${obj}.${prop}`;
        } else {
          callName = getText(functionNode, content);
        }
        if (callName) {
          calls.push({ name: callName, line: n.startPosition.row + 1 });
        }
      }
    }
  });

  return calls;
}

// ── Python extraction ───────────────────────────────────────────────────────

function extractPythonFunctions(root, content) {
  const functions = {};

  traverse(root, (node) => {
    if (node.type === 'function_definition') {
      const name = getText(node.childForFieldName('name'), content);
      const body = node.childForFieldName('body');
      const className = findPythonParentClass(node, content);
      const fullName = className ? `${className}.${name}` : name;

      if (name) {
        functions[fullName] = {
          name: fullName,
          lineStart: node.startPosition.row + 1,
          lineEnd: node.endPosition.row + 1,
          calls: body ? extractPythonCalls(body, content) : [],
          type: className ? 'method' : 'function',
          class: className,
        };
      }
    }
  });

  return functions;
}

function findPythonParentClass(node, content) {
  let current = node.parent;
  while (current) {
    if (current.type === 'class_definition') {
      const nameNode = current.childForFieldName('name');
      return getText(nameNode, content);
    }
    current = current.parent;
  }
  return null;
}

function extractPythonCalls(node, content) {
  const calls = [];

  traverse(node, (n) => {
    if (n.type === 'call') {
      const functionNode = n.childForFieldName('function');
      if (functionNode) {
        let callName;
        if (functionNode.type === 'attribute') {
          const obj = getText(functionNode.childForFieldName('object'), content);
          const attr = getText(functionNode.childForFieldName('attribute'), content);
          callName = `${obj}.${attr}`;
        } else {
          callName = getText(functionNode, content);
        }
        if (callName) {
          calls.push({ name: callName, line: n.startPosition.row + 1 });
        }
      }
    }
  });

  return calls;
}

// ── Go extraction ───────────────────────────────────────────────────────────

function extractGoFunctions(root, content) {
  const functions = {};

  traverse(root, (node) => {
    if (node.type === 'function_declaration') {
      const name = getText(node.childForFieldName('name'), content);
      const body = node.childForFieldName('body');
      if (name) {
        functions[name] = {
          name,
          lineStart: node.startPosition.row + 1,
          lineEnd: node.endPosition.row + 1,
          calls: body ? extractGoCalls(body, content) : [],
          type: 'function',
        };
      }
    }

    if (node.type === 'method_declaration') {
      const name = getText(node.childForFieldName('name'), content);
      const body = node.childForFieldName('body');
      const receiver = node.childForFieldName('receiver');
      let receiverType = '';
      if (receiver) {
        const paramList = receiver.children.filter(c => c.type === 'parameter_declaration');
        if (paramList.length > 0) {
          const typeNode = paramList[0].childForFieldName('type');
          receiverType = getText(typeNode, content).replace('*', '');
        }
      }
      const fullName = receiverType ? `${receiverType}.${name}` : name;

      if (name) {
        functions[fullName] = {
          name: fullName,
          lineStart: node.startPosition.row + 1,
          lineEnd: node.endPosition.row + 1,
          calls: body ? extractGoCalls(body, content) : [],
          type: 'method',
          class: receiverType || null,
        };
      }
    }
  });

  return functions;
}

function extractGoCalls(node, content) {
  const calls = [];

  traverse(node, (n) => {
    if (n.type === 'call_expression') {
      const functionNode = n.childForFieldName('function');
      if (functionNode) {
        let callName;
        if (functionNode.type === 'selector_expression') {
          const operand = getText(functionNode.childForFieldName('operand'), content);
          const field = getText(functionNode.childForFieldName('field'), content);
          callName = `${operand}.${field}`;
        } else {
          callName = getText(functionNode, content);
        }
        if (callName) {
          calls.push({ name: callName, line: n.startPosition.row + 1 });
        }
      }
    }
  });

  return calls;
}

// ── CallGraphAnalyzer ───────────────────────────────────────────────────────

export class CallGraphAnalyzer {
  constructor() {
    this.parsers = {};
  }

  getParserForLang(lang) {
    if (!this.parsers[lang]) {
      const config = LANG_CONFIGS[lang];
      if (!config) return null;
      const parser = new Parser();
      parser.setLanguage(config.grammar);
      this.parsers[lang] = parser;
    }
    return this.parsers[lang];
  }

  getLangConfig(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const lang = EXT_TO_LANG[ext];
    if (!lang) {
      throw new Error(
        `analyze_calls/get_call_chain does not support ${ext} files. ` +
        `Supported: ${Object.keys(EXT_TO_LANG).join(', ')}`
      );
    }
    return { lang, config: LANG_CONFIGS[lang] };
  }

  safeParse(parser, content) {
    if (content.length <= TS_STRING_LIMIT) {
      return parser.parse(content);
    }
    return parser.parse((index) => content.slice(index, index + 4096));
  }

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

  async analyzeFile(filePath, targetFunction = null) {
    const resolvedPath = this.resolveAndValidate(filePath);
    const { lang, config } = this.getLangConfig(resolvedPath);
    const parser = this.getParserForLang(lang);
    const content = await fs.readFile(resolvedPath, 'utf-8');
    const tree = this.safeParse(parser, content);

    const functions = config.extractFunctions(tree.rootNode, content);
    const callGraph = this.buildCallGraph(functions);

    if (targetFunction) {
      return {
        function: targetFunction,
        ...this.analyzeFunction(targetFunction, callGraph, functions),
        file: filePath,
        language: lang,
      };
    }

    return {
      file: filePath,
      language: lang,
      functions: Object.keys(functions),
      callGraph,
      summary: {
        totalFunctions: Object.keys(functions).length,
        totalCalls: Object.values(callGraph).reduce((sum, calls) => sum + calls.length, 0),
      },
    };
  }

  buildCallGraph(functions) {
    const graph = {};
    const qualifiedNames = new Set(Object.keys(functions));

    for (const [funcName, funcData] of Object.entries(functions)) {
      graph[funcName] = funcData.calls.map(call => {
        const resolved = this.resolveCallName(call.name, funcData.class, qualifiedNames);
        call.resolvedName = resolved;
        return resolved;
      });
    }
    return graph;
  }

  /**
   * Resolve a call name to its fully-qualified form within the same file.
   *
   * Handles:
   *  - Java:    fetchItems()          → ClassName.fetchItems
   *  - Python:  self.validate(order)  → ClassName.validate
   *  - JS/TS:   this.checkCache(id)   → ClassName.checkCache
   *  - Go:      s.fetchData(id)       → ReceiverType.fetchData  (heuristic)
   */
  resolveCallName(callName, callerClass, qualifiedNames) {
    if (qualifiedNames.has(callName)) return callName;

    if (callerClass) {
      // Unqualified call (Java): fetchItems → ClassName.fetchItems
      const qualified = `${callerClass}.${callName}`;
      if (qualifiedNames.has(qualified)) return qualified;

      // self.X / this.X → ClassName.X
      const dotIdx = callName.indexOf('.');
      if (dotIdx !== -1) {
        const prefix = callName.slice(0, dotIdx);
        const methodPart = callName.slice(dotIdx + 1);

        if (prefix === 'self' || prefix === 'this') {
          const resolved = `${callerClass}.${methodPart}`;
          if (qualifiedNames.has(resolved)) return resolved;
        }

        // Go receiver heuristic: if var.method doesn't match anything,
        // try callerClass.method (covers single-letter receivers like s, h, etc.)
        const receiverResolved = `${callerClass}.${methodPart}`;
        if (qualifiedNames.has(receiverResolved)) return receiverResolved;
      }
    }

    return callName;
  }

  analyzeFunction(targetFunction, callGraph, functions) {
    const funcData = functions[targetFunction];

    if (!funcData) {
      const available = Object.keys(functions);
      const suggestions = available.filter(f =>
        f.toLowerCase().includes(targetFunction.toLowerCase()) ||
        f.split('.').pop().toLowerCase() === targetFunction.toLowerCase()
      );
      return {
        error: `Function '${targetFunction}' not found`,
        hint: suggestions.length > 0
          ? `Did you mean: ${suggestions.slice(0, 10).join(', ')}?`
          : `Try using ClassName.methodName format.`,
        availableFunctions: available.slice(0, 50),
        totalFunctions: available.length,
      };
    }

    const qualifiedNames = new Set(Object.keys(functions));
    const callees = funcData.calls.map(call => {
      const resolved = call.resolvedName || this.resolveCallName(call.name, funcData.class, qualifiedNames);
      return {
        name: resolved,
        line: call.line,
        defined: !!functions[resolved],
      };
    });

    const callers = [];
    for (const [funcName, fd] of Object.entries(functions)) {
      const matchingCalls = fd.calls.filter(call => {
        const resolved = call.resolvedName || this.resolveCallName(call.name, fd.class, qualifiedNames);
        return resolved === targetFunction;
      });
      if (matchingCalls.length > 0) {
        callers.push({
          name: funcName,
          lines: matchingCalls.map(c => c.line),
          callCount: matchingCalls.length,
        });
      }
    }

    return {
      definition: {
        name: funcData.name,
        type: funcData.type,
        lineStart: funcData.lineStart,
        lineEnd: funcData.lineEnd,
        ...(funcData.class && { class: funcData.class }),
      },
      callees: { count: callees.length, functions: callees },
      callers: { count: callers.length, functions: callers },
    };
  }

  async getCallChain(filePath, functionName, maxDepth = 3) {
    const resolvedPath = this.resolveAndValidate(filePath);
    const { lang, config } = this.getLangConfig(resolvedPath);
    const parser = this.getParserForLang(lang);
    const content = await fs.readFile(resolvedPath, 'utf-8');
    const tree = this.safeParse(parser, content);

    const functions = config.extractFunctions(tree.rootNode, content);
    const callGraph = this.buildCallGraph(functions);

    const visited = new Set();
    const chain = this.buildCallChain(functionName, callGraph, functions, visited, 0, maxDepth);

    return {
      function: functionName,
      file: filePath,
      language: lang,
      maxDepth,
      chain,
    };
  }

  buildCallChain(funcName, callGraph, functions, visited, depth, maxDepth) {
    if (depth >= maxDepth || visited.has(funcName)) {
      return {
        name: funcName,
        truncated: depth >= maxDepth,
        circular: visited.has(funcName),
      };
    }

    visited.add(funcName);

    const funcData = functions[funcName];
    const callees = callGraph[funcName] || [];

    const node = {
      name: funcName,
      defined: !!funcData,
      ...(funcData && {
        lines: `${funcData.lineStart}-${funcData.lineEnd}`,
        type: funcData.type,
      }),
      calls: callees.map(callee =>
        this.buildCallChain(callee, callGraph, functions, new Set(visited), depth + 1, maxDepth)
      ),
    };

    visited.delete(funcName);
    return node;
  }
}
