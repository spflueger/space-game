import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import fs from "node:fs";
import { Project } from "ts-morph";

const execFileAsync = promisify(execFile);

const server = new Server(
  {
    name: "code-refactor-tools",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// 1. List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "ast_grep_search",
        description:
          "Perform AST-aware structural search across code files using ast-grep patterns. Works for TypeScript, Rust, Go, Python, etc.",
        inputSchema: {
          type: "object",
          properties: {
            pattern: {
              type: "string",
              description: "AST pattern to match, e.g. '$OBJ.method($$$ARGS)'",
            },
            paths: {
              type: "array",
              items: { type: "string" },
              description: "Paths or glob patterns to search in (defaults to current directory)",
            },
            lang: {
              type: "string",
              description: "Optional language override (e.g. typescript, rust, go, python)",
            },
          },
          required: ["pattern"],
        },
      },
      {
        name: "ast_grep_rewrite",
        description:
          "Perform AST-aware structural search and rewrite across code files using ast-grep. Safely transforms code patterns without regex bugs.",
        inputSchema: {
          type: "object",
          properties: {
            pattern: {
              type: "string",
              description: "AST pattern to match, e.g. '$OBJ.oldMethod($$$ARGS)'",
            },
            rewrite: {
              type: "string",
              description: "Replacement pattern, e.g. '$OBJ.newMethod($$$ARGS)'",
            },
            paths: {
              type: "array",
              items: { type: "string" },
              description: "Paths or files to rewrite (defaults to current directory)",
            },
            lang: {
              type: "string",
              description: "Optional language override (e.g. typescript, rust, go, python)",
            },
          },
          required: ["pattern", "rewrite"],
        },
      },
      {
        name: "ts_move_module",
        description:
          "Move a TypeScript file/module to a new path and automatically update all relative imports in all referencing files across the codebase.",
        inputSchema: {
          type: "object",
          properties: {
            sourcePath: {
              type: "string",
              description: "Relative path to the source file to move",
            },
            targetPath: {
              type: "string",
              description: "Relative path to the target destination",
            },
          },
          required: ["sourcePath", "targetPath"],
        },
      },
      {
        name: "ts_rename_symbol",
        description:
          "Rename an exported TypeScript symbol (function, class, interface, type, or variable) and automatically update all imports and call sites across the codebase.",
        inputSchema: {
          type: "object",
          properties: {
            filePath: {
              type: "string",
              description: "Path to the file declaring the symbol",
            },
            currentName: {
              type: "string",
              description: "Current name of the symbol",
            },
            newName: {
              type: "string",
              description: "New name of the symbol",
            },
          },
          required: ["filePath", "currentName", "newName"],
        },
      },
    ],
  };
});

// 2. Call tool handler
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const projectRoot = process.cwd();

  try {
    switch (name) {
      case "ast_grep_search": {
        const pattern = String(args?.pattern);
        const paths = Array.isArray(args?.paths) ? args.paths.map(String) : ["."];
        const lang = args?.lang ? String(args.lang) : undefined;

        const cmdArgs = ["run", "-p", pattern];
        if (lang) {
          cmdArgs.push("--lang", lang);
        }
        cmdArgs.push(...paths);

        const { stdout, stderr } = await execFileAsync("ast-grep", cmdArgs, {
          cwd: projectRoot,
        });

        return {
          content: [
            {
              type: "text",
              text: stdout || stderr || "No matches found.",
            },
          ],
        };
      }

      case "ast_grep_rewrite": {
        const pattern = String(args?.pattern);
        const rewrite = String(args?.rewrite);
        const paths = Array.isArray(args?.paths) ? args.paths.map(String) : ["."];
        const lang = args?.lang ? String(args.lang) : undefined;

        const cmdArgs = ["run", "-p", pattern, "-r", rewrite, "-U"];
        if (lang) {
          cmdArgs.push("--lang", lang);
        }
        cmdArgs.push(...paths);

        const { stdout, stderr } = await execFileAsync("ast-grep", cmdArgs, {
          cwd: projectRoot,
        });

        return {
          content: [
            {
              type: "text",
              text: stdout || stderr || "Rewrite completed.",
            },
          ],
        };
      }

      case "ts_move_module": {
        const rawSource = String(args?.sourcePath);
        const rawTarget = String(args?.targetPath);
        const sourcePath = path.resolve(projectRoot, rawSource);
        const targetPath = path.resolve(projectRoot, rawTarget);

        if (!fs.existsSync(sourcePath)) {
          return {
            isError: true,
            content: [{ type: "text", text: `Error: Source file does not exist: ${rawSource}` }],
          };
        }

        const tsConfigFilePath = path.resolve(projectRoot, "tsconfig.json");
        const project = new Project({
          tsConfigFilePath: fs.existsSync(tsConfigFilePath) ? tsConfigFilePath : undefined,
        });

        project.addSourceFilesAtPaths([
          "src/**/*.{ts,tsx,js,jsx}",
          "test/**/*.{ts,tsx,js,jsx}",
          "tests/**/*.{ts,tsx,js,jsx}",
        ]);

        const sourceFile =
          project.getSourceFile(sourcePath) || project.addSourceFileAtPath(sourcePath);
        sourceFile.move(targetPath);
        project.saveSync();

        return {
          content: [
            {
              type: "text",
              text: `✔ Successfully moved ${rawSource} to ${rawTarget} and updated import references.`,
            },
          ],
        };
      }

      case "ts_rename_symbol": {
        const rawFile = String(args?.filePath);
        const currentName = String(args?.currentName);
        const newName = String(args?.newName);
        const filePath = path.resolve(projectRoot, rawFile);

        if (!fs.existsSync(filePath)) {
          return {
            isError: true,
            content: [{ type: "text", text: `Error: File does not exist: ${rawFile}` }],
          };
        }

        const tsConfigFilePath = path.resolve(projectRoot, "tsconfig.json");
        const project = new Project({
          tsConfigFilePath: fs.existsSync(tsConfigFilePath) ? tsConfigFilePath : undefined,
        });

        project.addSourceFilesAtPaths([
          "src/**/*.{ts,tsx,js,jsx}",
          "test/**/*.{ts,tsx,js,jsx}",
          "tests/**/*.{ts,tsx,js,jsx}",
        ]);

        const sourceFile =
          project.getSourceFile(filePath) || project.addSourceFileAtPath(filePath);
        const target =
          sourceFile.getFunction(currentName) ||
          sourceFile.getClass(currentName) ||
          sourceFile.getInterface(currentName) ||
          sourceFile.getTypeAlias(currentName) ||
          sourceFile.getVariableDeclaration(currentName);

        if (!target) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `Error: Could not find declaration for "${currentName}" in ${rawFile}`,
              },
            ],
          };
        }

        target.rename(newName);
        project.saveSync();

        return {
          content: [
            {
              type: "text",
              text: `✔ Successfully renamed "${currentName}" to "${newName}" across the codebase.`,
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (err: any) {
    return {
      isError: true,
      content: [{ type: "text", text: `Error: ${err.message || String(err)}` }],
    };
  }
});

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

run().catch((err) => {
  console.error("MCP server failed to start:", err);
  process.exit(1);
});
