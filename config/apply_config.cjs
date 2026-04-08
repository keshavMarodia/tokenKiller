#!/usr/bin/env node
/**
 * Config application helper for Code Outline MCP Server.
 *
 * Handles loading JSON templates, substituting runtime variables,
 * merging into existing config files, and removing entries.
 * Uses only Node.js built-ins (no npm dependencies required).
 *
 * Usage:
 *   node apply_config.js <action> [args...]
 *
 * Actions:
 *   check-aisuite            <registry_path> <expected_start_script>
 *   apply-aisuite            <registry_path> <template_dir> <vars_json>
 *   apply-hooks              <hooks_json_path> <template_dir> <vars_json>
 *   apply-claude-cli-plugin  <plugin_dir> <template_dir>
 *   apply-claude-cli-mcp     <plugin_dir> <template_dir> <vars_json>
 *   apply-claude-cli-settings <settings_path> <template_dir> <vars_json>
 *   apply-cursor             <config_path> <template_dir> <vars_json>
 *   apply-claude-desktop     <config_path> <template_dir> <vars_json>
 *   remove                   <platform> <config_path>
 *   remove-hooks             <hooks_json_path>
 */

const fs = require("fs");
const path = require("path");

// ── Helpers ─────────────────────────────────────────────────────────────────

function loadTemplate(templateDir, filename, variables) {
  const filePath = path.join(templateDir, filename);
  let content = fs.readFileSync(filePath, "utf8");

  if (variables) {
    for (const [key, value] of Object.entries(variables)) {
      content = content.split(`{{${key}}}`).join(value);
    }
  }

  const remaining = content.match(/\{\{(\w+)\}\}/g);
  if (remaining) {
    throw new Error(
      `Unresolved placeholders in ${filename}: ${remaining.join(", ")}`
    );
  }

  return JSON.parse(content);
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n");
}

function backup(filePath) {
  if (fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, filePath + ".backup");
    return filePath + ".backup";
  }
  return null;
}

// ── Apply Actions ───────────────────────────────────────────────────────────

function checkAisuite(registryPath, expectedStartScript) {
  try {
    const data = readJson(registryPath);
    const mcp =
      ((data.plugins || {})["code-outline"] || {}).mcpServer || {};

    const aisuiteHttpProxy =
      mcp.type === "http" &&
      typeof mcp.url === "string" &&
      mcp.url.includes("localhost:29051");

    const needsFix = !aisuiteHttpProxy && mcp.command !== expectedStartScript;
    process.stdout.write(needsFix ? "true" : "false");
  } catch {
    process.stdout.write("true");
  }
}

function applyAisuite(registryPath, templateDir, variables) {
  const pluginEntry = loadTemplate(templateDir, "aisuite-plugin.json", variables);

  backup(registryPath);
  const data = readJson(registryPath);
  if (!data.plugins) data.plugins = {};
  data.plugins["code-outline"] = pluginEntry;
  writeJson(registryPath, data);

  if (variables.CONFIG_DIR) {
    writeJson(
      path.join(variables.CONFIG_DIR, "aisuite-code-outline.json"),
      pluginEntry
    );
  }

  console.log("   ✅ AI Suite configured (native mode)");
}

function applyHooks(hooksJsonPath, templateDir, variables) {
  const hooksData = loadTemplate(templateDir, "aisuite-hooks.json", variables);

  backup(hooksJsonPath);
  writeJson(hooksJsonPath, hooksData);

  if (variables.CONFIG_DIR) {
    writeJson(
      path.join(variables.CONFIG_DIR, "aisuite-hooks.json"),
      hooksData
    );
  }

  console.log("   ✅ Hooks installed (automatic suggestions for large files)");
}

function applyClaudeCliPlugin(pluginDir, templateDir) {
  const pluginData = loadTemplate(templateDir, "claude-cli-plugin.json");

  const claudePluginDir = path.join(pluginDir, ".claude-plugin");
  fs.mkdirSync(claudePluginDir, { recursive: true });
  writeJson(path.join(claudePluginDir, "plugin.json"), pluginData);
}

function applyClaudeCliMcp(pluginDir, templateDir, variables) {
  const mcpData = loadTemplate(templateDir, "claude-cli-mcp.json", variables);

  fs.mkdirSync(pluginDir, { recursive: true });
  writeJson(path.join(pluginDir, ".mcp.json"), mcpData);

  if (variables.CONFIG_DIR) {
    writeJson(
      path.join(variables.CONFIG_DIR, "claude-cli-mcp.json"),
      mcpData
    );
  }

  console.log("   Claude CLI .mcp.json created (native mode)");
}

function applyClaudeCliMarketplace(marketplaceDir, templateDir, variables) {
  const templateData = loadTemplate(
    templateDir,
    "local-marketplace.json",
    variables
  );
  const codeOutlinePlugin = templateData.plugins.find(p => p.name === "code-outline");

  const marketplacePath = path.join(marketplaceDir, "marketplace.json");

  if (fs.existsSync(marketplacePath)) {
    backup(marketplacePath);
    const existing = readJson(marketplacePath);

    // Ensure plugins array exists
    if (!existing.plugins) existing.plugins = [];

    // Find and update or append code-outline plugin
    const existingIdx = existing.plugins.findIndex(p => p.name === "code-outline");
    if (existingIdx >= 0) {
      existing.plugins[existingIdx] = codeOutlinePlugin;
      console.log("   📋 Updated code-outline in marketplace.json");
    } else {
      existing.plugins.push(codeOutlinePlugin);
      console.log("   📋 Added code-outline to marketplace.json");
    }

    writeJson(marketplacePath, existing);
  } else {
    // Create new marketplace.json with template data
    writeJson(marketplacePath, templateData);
    console.log("   📋 Created marketplace.json");
  }

  if (variables.CONFIG_DIR) {
    writeJson(
      path.join(variables.CONFIG_DIR, "local-marketplace.json"),
      templateData
    );
  }
}

function applyClaudeCliSettings(settingsPath, templateDir, variables) {
  const defaults = loadTemplate(
    templateDir,
    "claude-cli-settings.json",
    variables
  );

  if (fs.existsSync(settingsPath)) {
    backup(settingsPath);
    const data = readJson(settingsPath);

    if (!data.enabledPlugins) data.enabledPlugins = {};
    Object.assign(data.enabledPlugins, defaults.enabledPlugins);

    if (!data.extraKnownMarketplaces) data.extraKnownMarketplaces = {};
    if (!data.extraKnownMarketplaces.local) {
      data.extraKnownMarketplaces.local =
        defaults.extraKnownMarketplaces.local;
    }

    writeJson(settingsPath, data);
  } else {
    writeJson(settingsPath, defaults);
  }

  console.log("   ✅ Claude CLI configured");
}

function applyCursor(configPath, templateDir, variables) {
  const serverEntry = loadTemplate(templateDir, "cursor-mcp.json", variables);

  backup(configPath);
  const data = readJson(configPath);
  if (!data.mcpServers) data.mcpServers = {};
  data.mcpServers["code-outline"] = serverEntry;
  writeJson(configPath, data);

  if (variables.CONFIG_DIR) {
    writeJson(
      path.join(variables.CONFIG_DIR, "cursor-code-outline.json"),
      serverEntry
    );
  }

  console.log("   ✅ Cursor configured (native mode)");
}

function applyClaudeDesktop(configPath, templateDir, variables) {
  const serverEntry = loadTemplate(
    templateDir,
    "claude-desktop-mcp.json",
    variables
  );

  backup(configPath);
  const data = readJson(configPath);
  if (!data.mcpServers) data.mcpServers = {};
  data.mcpServers["code-outline"] = serverEntry;
  writeJson(configPath, data);

  if (variables.CONFIG_DIR) {
    writeJson(
      path.join(variables.CONFIG_DIR, "claude-desktop-code-outline.json"),
      serverEntry
    );
  }

  console.log("   ✅ Claude Desktop configured (native mode)");
}

// ── Remove Actions ──────────────────────────────────────────────────────────

function removeFromConfig(platform, configPath) {
  if (!fs.existsSync(configPath)) return false;

  fs.copyFileSync(configPath, configPath + ".uninstall-backup");
  const data = readJson(configPath);

  if (platform === "aisuite") {
    if (data.plugins && data.plugins["code-outline"]) {
      delete data.plugins["code-outline"];
    } else {
      return false;
    }
  } else if (platform === "cursor" || platform === "claude-desktop") {
    if (data.mcpServers && data.mcpServers["code-outline"]) {
      delete data.mcpServers["code-outline"];
    } else {
      return false;
    }
  } else if (platform === "claude-cli-settings") {
    if (data.enabledPlugins && data.enabledPlugins["code-outline@local"] !== undefined) {
      delete data.enabledPlugins["code-outline@local"];
    } else {
      return false;
    }
  } else {
    console.error(`   ❌ Unknown platform: ${platform}`);
    return false;
  }

  writeJson(configPath, data);
  console.log(`   ✅ Removed from ${platform}`);
  return true;
}

function removeHooks(hooksJsonPath) {
  if (!fs.existsSync(hooksJsonPath)) return false;

  fs.copyFileSync(hooksJsonPath, hooksJsonPath + ".uninstall-backup");
  const data = readJson(hooksJsonPath);

  const readHook =
    ((data.hooks || {}).beforeToolCall || {}).Read;

  if (
    readHook &&
    typeof readHook === "object" &&
    typeof readHook.script === "string" &&
    readHook.script.includes("check_file_size.sh")
  ) {
    delete data.hooks.beforeToolCall.Read;
    if (Object.keys(data.hooks.beforeToolCall).length === 0)
      delete data.hooks.beforeToolCall;
    if (Object.keys(data.hooks).length === 0) delete data.hooks;

    writeJson(hooksJsonPath, data);
    console.log("   ✅ Removed from hooks.json");
    return true;
  }

  return false;
}

// ── CLI Dispatch ────────────────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);
  const action = args[0];

  if (!action) {
    console.error("Usage: node apply_config.js <action> [args...]");
    process.exit(1);
  }

  try {
    switch (action) {
      case "check-aisuite":
        checkAisuite(args[1], args[2]);
        break;
      case "apply-aisuite":
        applyAisuite(args[1], args[2], JSON.parse(args[3]));
        break;
      case "apply-hooks":
        applyHooks(args[1], args[2], JSON.parse(args[3]));
        break;
      case "apply-claude-cli-plugin":
        applyClaudeCliPlugin(args[1], args[2]);
        break;
      case "apply-claude-cli-mcp":
        applyClaudeCliMcp(args[1], args[2], JSON.parse(args[3]));
        break;
      case "apply-claude-cli-marketplace":
        applyClaudeCliMarketplace(args[1], args[2], JSON.parse(args[3]));
        break;
      case "apply-claude-cli-settings":
        applyClaudeCliSettings(args[1], args[2], JSON.parse(args[3]));
        break;
      case "apply-cursor":
        applyCursor(args[1], args[2], JSON.parse(args[3]));
        break;
      case "apply-claude-desktop":
        applyClaudeDesktop(args[1], args[2], JSON.parse(args[3]));
        break;
      case "remove":
        if (!removeFromConfig(args[1], args[2])) process.exit(1);
        break;
      case "remove-hooks":
        if (!removeHooks(args[1])) process.exit(1);
        break;
      default:
        console.error(`Unknown action: ${action}`);
        process.exit(1);
    }
  } catch (e) {
    console.error(`   ❌ Error (${action}): ${e.message}`);
    process.exit(1);
  }
}

main();
