# Contributing to Code Outline MCP

Thank you for your interest in contributing! 🎉

## 🚀 Quick Start

1. **Fork** the repository
2. **Clone** your fork
3. **Install** dependencies: `npm install` or `bun install`
4. **Make** your changes
5. **Test** your changes
6. **Submit** a pull request

## 🧪 Testing

### Manual Testing

```bash
# Test the server
npm start
# or
node src/index.js

# Test with a file
node src/test.js path/to/your/file.java
```

### Test with Your Platform

Follow the setup instructions in [QUICKSTART.md](QUICKSTART.md) to test in:
- AI Suite
- Cursor  
- Claude Desktop

## 📝 Code Style

- Use **clear variable names**
- Add **JSDoc comments** for functions
- Follow existing **code patterns**
- Keep functions **focused and small**

## 🌟 Areas for Contribution

### 1. Add Language Support

Want to add support for TypeScript, Go, Rust, or another language?

1. Install the tree-sitter grammar:
   ```bash
   npm install tree-sitter-LANGUAGE
   ```

2. Create `src/parsers/LANGUAGE-parser.js`:
   ```javascript
   import BaseParser from './base-parser.js';
   import Parser from 'tree-sitter';
   import LanguageGrammar from 'tree-sitter-LANGUAGE';

   export default class LanguageParser extends BaseParser {
     getSupportedExtensions() {
       return ['.ext'];
     }

     async parse(filePath, fileContent) {
       // Implement parsing logic
     }
   }
   ```

3. Register in `src/outline-generator.js`
4. Add tests
5. Update README.md

### 2. Improve Parsing

- Better error handling
- More detailed metadata extraction
- Support for nested structures
- Extract documentation/comments

### 3. Enhance Features

- **Semantic search**: Search by functionality, not just name
- **Diff mode**: Show only changed methods
- **Call graph**: Track method dependencies
- **Symbol resolution**: Follow imports

### 4. Documentation

- Add more examples
- Create video tutorials
- Write blog posts
- Improve troubleshooting guides

### 5. Performance

- Optimize caching strategy
- Improve parsing speed
- Reduce memory usage
- Benchmark results

## 🐛 Bug Reports

When reporting bugs, please include:

1. **Platform**: AI Suite / Cursor / Claude Desktop
2. **OS**: macOS / Linux / Windows
3. **Runtime**: Node.js version or Bun version
4. **Error logs**: From startup.log or console
5. **Steps to reproduce**
6. **Expected vs actual behavior**

## 💡 Feature Requests

We love new ideas! Please describe:

1. **Use case**: Why is this needed?
2. **Proposed solution**: How should it work?
3. **Alternatives**: What else did you consider?
4. **Examples**: Show mockups or code samples

## 📋 Pull Request Process

1. **Create an issue** first (for major changes)
2. **Update documentation** if needed
3. **Add tests** for new features
4. **Keep commits clean** and descriptive
5. **Reference issues** in commit messages
6. **Update CHANGELOG** (if applicable)

### Commit Message Format

```
type: Short description

Longer explanation if needed.

Fixes #123
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `style`: Code style (formatting)
- `refactor`: Code restructuring
- `perf`: Performance improvement
- `test`: Adding tests
- `chore`: Maintenance tasks

## 🎯 Code Review

All submissions require review. We'll look for:

- ✅ Code quality
- ✅ Test coverage
- ✅ Documentation
- ✅ Follows existing patterns
- ✅ No breaking changes (or justified if needed)

## 📄 License

By contributing, you agree that your contributions will be licensed under the MIT License.

## 🤝 Community

- Be respectful and inclusive
- Help others learn and grow
- Share knowledge generously
- Celebrate contributions

## 📞 Questions?

- Open an issue with the `question` label
- Check existing issues and discussions
- Read the [README.md](../README.md) thoroughly

---

**Thank you for contributing!** 🙏

Every contribution, no matter how small, makes this project better for everyone.
