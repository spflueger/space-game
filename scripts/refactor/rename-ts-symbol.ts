import { Project } from "ts-morph";
import path from "node:path";
import fs from "node:fs";

/**
 * CLI tool for renaming an exported TypeScript symbol and updating
 * all references and imports across the codebase.
 *
 * Usage:
 *   npm run refactor:rename <file-path> <current-name> <new-name>
 */

function main() {
  const args = process.argv.slice(2);
  if (args.length < 3) {
    console.error("Usage: npm run refactor:rename <file-path> <current-name> <new-name>");
    process.exit(1);
  }

  const [rawFile, currentName, newName] = args;
  const projectRoot = process.cwd();
  const filePath = path.resolve(projectRoot, rawFile);

  if (!fs.existsSync(filePath)) {
    console.error(`Error: File does not exist: ${rawFile}`);
    process.exit(1);
  }

  const tsConfigFilePath = path.resolve(projectRoot, "tsconfig.json");
  const project = new Project({
    tsConfigFilePath: fs.existsSync(tsConfigFilePath) ? tsConfigFilePath : undefined,
  });

  // Ensure all workspace TypeScript files are loaded so their call sites and imports get updated
  project.addSourceFilesAtPaths([
    "src/**/*.{ts,tsx,js,jsx}",
    "test/**/*.{ts,tsx,js,jsx}",
    "tests/**/*.{ts,tsx,js,jsx}",
  ]);

  const sourceFile = project.getSourceFile(filePath) || project.addSourceFileAtPath(filePath);

  const fn = sourceFile.getFunction(currentName);
  const cls = sourceFile.getClass(currentName);
  const iface = sourceFile.getInterface(currentName);
  const typeAlias = sourceFile.getTypeAlias(currentName);
  const variable = sourceFile.getVariableDeclaration(currentName);

  const target = fn || cls || iface || typeAlias || variable;

  if (!target) {
    console.error(`Error: Could not find declaration for "${currentName}" in ${rawFile}`);
    process.exit(1);
  }

  console.log(`Renaming "${currentName}" -> "${newName}" across codebase...`);
  target.rename(newName);
  project.saveSync();

  console.log(`✔ Successfully renamed "${currentName}" to "${newName}" across all files.`);
}

main();
