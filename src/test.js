/**
 * Test script for Code Outline Generator
 *
 * Usage:
 *   node src/test.js <file-path>
 *
 * Example:
 *   node src/test.js src/main/java/com/example/myproject/DataProcessor.java
 */

import { OutlineGenerator } from './outline-generator.js';
import fs from 'fs';

async function test() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.error('Usage: node src/test.js <file-path>');
    console.error('');
    console.error('Example:');
    console.error('  node src/test.js src/main/java/com/example/myproject/DataProcessor.java');
    process.exit(1);
  }

  const filePath = args[0];

  // Check if file exists
  if (!fs.existsSync(filePath)) {
    console.error(`Error: File not found: ${filePath}`);
    process.exit(1);
  }

  console.log('═══════════════════════════════════════════════════════════');
  console.log('Code Outline Generator - Test Run');
  console.log('═══════════════════════════════════════════════════════════');
  console.log(`File: ${filePath}\n`);

  const generator = new OutlineGenerator();

  try {
    // Test 1: Generate outline
    console.log('📋 Test 1: Generating outline...');
    const outline = await generator.generateOutline(filePath, false);

    console.log(`✅ Success!`);
    console.log(`   Language: ${outline.language}`);
    console.log(`   Total lines: ${outline.totalLines}`);
    console.log(`   Full file tokens: ~${outline.estimatedTokens.toLocaleString()}`);
    console.log(`   Outline tokens: ~${outline.outlineTokens.toLocaleString()}`);
    console.log(`   Token reduction: ${outline.tokenReduction}x`);
    console.log(`   Classes: ${outline.classes?.length || 0}`);

    if (outline.classes && outline.classes.length > 0) {
      const cls = outline.classes[0];
      console.log(`   First class: ${cls.name}`);
      console.log(`   Methods: ${cls.methods?.length || 0}`);
      console.log(`   Fields: ${cls.fields?.length || 0}`);
    }

    // Test 2: Extract lines
    if (outline.classes && outline.classes[0]?.methods?.length > 0) {
      console.log('\n📄 Test 2: Extracting method lines...');
      const method = outline.classes[0].methods[0];
      console.log(`   Extracting: ${method.name} (lines ${method.lineStart}-${method.lineEnd})`);

      const extracted = await generator.extractLines(
        filePath,
        method.lineStart,
        method.lineEnd,
        2
      );

      console.log(`✅ Success!`);
      console.log(`   Extracted lines: ${extracted.lines.length}`);
      console.log(`   Tokens: ~${extracted.estimatedTokens}`);
      console.log(`\n   First 5 lines:`);

      const preview = extracted.lines.slice(0, 5);
      preview.forEach((line, idx) => {
        const lineNum = extracted.actualRange.start_line + idx;
        console.log(`   ${lineNum.toString().padStart(5, ' ')}│ ${line}`);
      });

      if (extracted.lines.length > 5) {
        console.log(`   ... (${extracted.lines.length - 5} more lines)`);
      }
    }

    // Test 3: Search
    if (outline.classes && outline.classes[0]?.methods?.length > 0) {
      console.log('\n🔍 Test 3: Searching for methods...');
      const searchTerm = outline.classes[0].methods[0].name.substring(0, 5);
      console.log(`   Searching for: "${searchTerm}"`);

      const results = await generator.searchByName(filePath, searchTerm);

      console.log(`✅ Found ${results.count} match(es):`);
      results.matches.slice(0, 3).forEach((match) => {
        console.log(
          `   - ${match.type}: ${match.name} (lines ${match.lineStart}-${match.lineEnd})`
        );
      });
      if (results.count > 3) {
        console.log(`   ... and ${results.count - 3} more`);
      }
    }

    // Test 4: Cache
    console.log('\n💾 Test 4: Cache statistics...');
    const stats = generator.getCacheStats();
    console.log(`✅ Cached files: ${stats.cachedFiles}`);
    console.log(`   Supported: ${stats.supportedExtensions.join(', ')}`);

    // Test 5: Re-read (should use cache)
    console.log('\n🔄 Test 5: Re-reading from cache...');
    const cachedOutline = await generator.generateOutline(filePath, true);
    console.log(
      `✅ ${cachedOutline.fromCache ? 'Loaded from cache!' : 'Not cached (file changed?)'}`
    );

    console.log('\n═══════════════════════════════════════════════════════════');
    console.log('All tests passed! 🎉');
    console.log('═══════════════════════════════════════════════════════════');

    // Save outline to file
    const outlineFile = filePath + '.outline.json';
    await fs.promises.writeFile(outlineFile, JSON.stringify(outline, null, 2));
    console.log(`\n📁 Outline saved to: ${outlineFile}`);
    console.log('   You can inspect it or use it as a reference.\n');
  } catch (error) {
    console.error('\n❌ Test failed:');
    console.error(`   ${error.message}`);
    console.error(`\n   Stack trace:\n${error.stack}`);
    process.exit(1);
  }
}

test();
