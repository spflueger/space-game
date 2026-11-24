import { Project } from "ts-morph";
import path from "node:path";
import fs from "node:fs";

/**
 * CLI tool for moving a TypeScript file and automatically updating
 * all relative imports across the codebase.
 *
 * Usage:
 *   npm run refactor:move <source-path> <target-path>
 */

function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.error("Usage: npm run refactor:move <source-path> <target-path>");
    process.exit(1);
  }

  const [rawSource, rawTarget] = args;
  const projectRoot = process.cwd();
  const sourcePath = path.resolve(projectRoot, rawSource);
  const targetPath = path.resolve(projectRoot, rawTarget);

  if (!fs.existsSync(sourcePath)) {
    console.error(`Error: Source file does not exist: ${rawSource}`);
    process.exit(1);
  }

  const tsConfigFilePath = path.resolve(projectRoot, "tsconfig.json");
  const project = new Project({
    tsConfigFilePath: fs.existsSync(tsConfigFilePath) ? tsConfigFilePath : undefined,
  });

  // Ensure all workspace TypeScript files are loaded so their import references get updated
  project.addSourceFilesAtPaths([
    "src/**/*.{ts,tsx,js,jsx}",
    "test/**/*.{ts,tsx,js,jsx}",
    "tests/**/*.{ts,tsx,js,jsx}",
  ]);

  const sourceFile = project.getSourceFile(sourcePath) || project.addSourceFileAtPath(sourcePath);

  console.log(`Relocating: ${rawSource} -> ${rawTarget}`);
  sourceFile.move(targetPath);
  project.saveSync();

  console.log(`✔ Successfully moved ${rawSource} to ${rawTarget} and updated import references.`);
}

main();
