/**
 * Call Graph Analyzer
 *
 * Analyzes function/method call relationships to answer:
 * - What does this function call? (callees)
 * - What calls this function? (callers)
 * - Full call chain visualization
 */

import Parser from 'tree-sitter';
import JavaScript from 'tree-sitter-javascript';
import fs from 'fs/promises';

export class CallGraphAnalyzer {
  constructor() {
    this.parser = new Parser();
    this.parser.setLanguage(JavaScript);
  }

  /**
   * Analyze calls within a single file
   * @param {string} filePath - Path to the file
   * @param {string} targetFunction - Function name to analyze (optional)
   * @returns {Object} Call graph information
   */
  async analyzeFile(filePath, targetFunction = null) {
    const content = await fs.readFile(filePath, 'utf-8');
    const tree = this.parser.parse(content);

    // Extract all functions and their calls
    const functions = this.extractFunctions(tree.rootNode, content);
    const callGraph = this.buildCallGraph(functions);

    if (targetFunction) {
      return {
        function: targetFunction,
        ...this.analyzeFunction(targetFunction, callGraph, functions),
        file: filePath,
      };
    }

    return {
      file: filePath,
      functions: Object.keys(functions),
      callGraph,
      summary: {
        totalFunctions: Object.keys(functions).length,
        totalCalls: Object.values(callGraph).reduce((sum, calls) => sum + calls.length, 0),
      },
    };
  }

  /**
   * Extract all functions/methods and their call sites
   */
  extractFunctions(node, content) {
    const functions = {};

    const traverse = (node) => {
      // Function declarations
      if (node.type === 'function_declaration') {
        const name = this.getNodeText(node.childForFieldName('name'), content);
        const body = node.childForFieldName('body');
        functions[name] = {
          name,
          lineStart: node.startPosition.row + 1,
          lineEnd: node.endPosition.row + 1,
          calls: body ? this.extractCalls(body, content) : [],
          type: 'function',
        };
      }

      // Arrow functions and function expressions assigned to variables
      if (node.type === 'variable_declarator') {
        const name = this.getNodeText(node.childForFieldName('name'), content);
        const value = node.childForFieldName('value');

        if (value && (value.type === 'arrow_function' || value.type === 'function')) {
          const body = value.childForFieldName('body');
          functions[name] = {
            name,
            lineStart: node.startPosition.row + 1,
            lineEnd: node.endPosition.row + 1,
            calls: body ? this.extractCalls(body, content) : [],
            type: 'arrow_function',
          };
        }
      }

      // Class methods
      if (node.type === 'method_definition') {
        const name = this.getNodeText(node.childForFieldName('name'), content);
        const body = node.childForFieldName('body');
        const className = this.getParentClassName(node, content);
        const fullName = className ? `${className}.${name}` : name;

        functions[fullName] = {
          name: fullName,
          lineStart: node.startPosition.row + 1,
          lineEnd: node.endPosition.row + 1,
          calls: body ? this.extractCalls(body, content) : [],
          type: 'method',
          class: className,
        };
      }

      // Recurse through children
      for (let i = 0; i < node.childCount; i++) {
        traverse(node.child(i));
      }
    };

    traverse(node);
    return functions;
  }

  /**
   * Extract all function calls within a node
   */
  extractCalls(node, content) {
    const calls = [];

    const traverse = (node) => {
      if (node.type === 'call_expression') {
        const functionNode = node.childForFieldName('function');
        if (functionNode) {
          const callName = this.getCallName(functionNode, content);
          calls.push({
            name: callName,
            line: node.startPosition.row + 1,
          });
        }
      }

      for (let i = 0; i < node.childCount; i++) {
        traverse(node.child(i));
      }
    };

    traverse(node);
    return calls;
  }

  /**
   * Get the full call name (handles method chains like obj.method())
   */
  getCallName(node, content) {
    if (node.type === 'member_expression') {
      const object = node.childForFieldName('object');
      const property = node.childForFieldName('property');
      const objectName = this.getNodeText(object, content);
      const propertyName = this.getNodeText(property, content);
      return `${objectName}.${propertyName}`;
    }

    return this.getNodeText(node, content);
  }

  /**
   * Get parent class name for a method
   */
  getParentClassName(node, content) {
    let current = node.parent;
    while (current) {
      if (current.type === 'class_declaration') {
        const nameNode = current.childForFieldName('name');
        return this.getNodeText(nameNode, content);
      }
      current = current.parent;
    }
    return null;
  }

  /**
   * Get text content of a node
   */
  getNodeText(node, content) {
    if (!node) return '';
    return content.slice(node.startIndex, node.endIndex);
  }

  /**
   * Build call graph: function -> [functions it calls]
   */
  buildCallGraph(functions) {
    const graph = {};

    for (const [funcName, funcData] of Object.entries(functions)) {
      graph[funcName] = funcData.calls.map(call => call.name);
    }

    return graph;
  }

  /**
   * Analyze a specific function
   */
  analyzeFunction(targetFunction, callGraph, functions) {
    const funcData = functions[targetFunction];

    if (!funcData) {
      return {
        error: `Function '${targetFunction}' not found`,
        availableFunctions: Object.keys(functions),
      };
    }

    // Find what this function calls (callees)
    const callees = funcData.calls.map(call => ({
      name: call.name,
      line: call.line,
      defined: !!functions[call.name],
    }));

    // Find what calls this function (callers)
    const callers = [];
    for (const [funcName, funcData] of Object.entries(functions)) {
      const calls = funcData.calls.filter(call => call.name === targetFunction);
      if (calls.length > 0) {
        callers.push({
          name: funcName,
          lines: calls.map(c => c.line),
          callCount: calls.length,
        });
      }
    }

    // Get function definition
    const definition = {
      name: funcData.name,
      type: funcData.type,
      lineStart: funcData.lineStart,
      lineEnd: funcData.lineEnd,
      ...(funcData.class && { class: funcData.class }),
    };

    return {
      definition,
      callees: {
        count: callees.length,
        functions: callees,
      },
      callers: {
        count: callers.length,
        functions: callers,
      },
    };
  }

  /**
   * Get call chain: trace what a function calls recursively
   */
  async getCallChain(filePath, functionName, maxDepth = 3) {
    const content = await fs.readFile(filePath, 'utf-8');
    const tree = this.parser.parse(content);

    const functions = this.extractFunctions(tree.rootNode, content);
    const callGraph = this.buildCallGraph(functions);

    const visited = new Set();
    const chain = this.buildCallChain(functionName, callGraph, functions, visited, 0, maxDepth);

    return {
      function: functionName,
      file: filePath,
      maxDepth,
      chain,
    };
  }

  /**
   * Recursively build call chain
   */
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
