import fs from 'node:fs';
import path from 'node:path';

/**
 * Validates internal markdown links across documentation and repository root.
 * Ensures:
 * 1. Referenced files exist.
 * 2. Markdown anchors (#anchor-slug) match headers in destination files.
 * 3. Information is cross-referenced properly.
 */

const ROOT_DIR = process.cwd();

// Directories and files to check
const SCAN_DIRS = ['docs'];
const SCAN_FILES = ['README.md', 'AGENTS.md'];

interface DocLink {
  sourceFile: string;
  line: number;
  rawText: string;
  targetPath: string;
  anchor?: string;
}

interface ValidationIssue {
  sourceFile: string;
  line: number;
  rawText: string;
  message: string;
}

function slugifyHeader(headerText: string): string {
  return headerText
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');
}

function extractHeaders(content: string): Set<string> {
  const headers = new Set<string>();
  const lines = content.split('\n');

  for (const line of lines) {
    const match = line.match(/^#{1,6}\s+(.+)$/);
    if (match) {
      const headerText = match[1].trim();
      headers.add(slugifyHeader(headerText));
    }
  }

  return headers;
}

function getAllMarkdownFiles(): string[] {
  const mdFiles: string[] = [];

  for (const file of SCAN_FILES) {
    const fullPath = path.join(ROOT_DIR, file);
    if (fs.existsSync(fullPath)) {
      mdFiles.push(file);
    }
  }

  function walkDir(dir: string) {
    const entries = fs.readdirSync(path.join(ROOT_DIR, dir), { withFileTypes: true });
    for (const entry of entries) {
      const relative = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkDir(relative);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        mdFiles.push(relative);
      }
    }
  }

  for (const dir of SCAN_DIRS) {
    const fullPath = path.join(ROOT_DIR, dir);
    if (fs.existsSync(fullPath)) {
      walkDir(dir);
    }
  }

  return mdFiles;
}

function extractLinks(filePath: string): DocLink[] {
  const fullPath = path.join(ROOT_DIR, filePath);
  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split('\n');
  const links: DocLink[] = [];

  // Match [text](target) - ignore external links (http/https/mailto)
  const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;

  let inCodeBlock = false;

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      return;
    }

    if (inCodeBlock) return;

    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(line)) !== null) {
      const href = match[2].trim();

      // Skip external links, mailto, image/badge URLs, or template placeholders (e.g. ..., <placeholder>, https://...)
      if (
        href.startsWith('http://') ||
        href.startsWith('https://') ||
        href.startsWith('mailto:') ||
        href === '...' ||
        href.startsWith('<')
      ) {
        continue;
      }

      const [targetPart, anchorPart] = href.split('#');

      links.push({
        sourceFile: filePath,
        line: index + 1,
        rawText: match[0],
        targetPath: targetPart,
        anchor: anchorPart ? anchorPart.toLowerCase() : undefined,
      });
    }
  });

  return links;
}

export function validateDocLinks(): ValidationIssue[] {
  const mdFiles = getAllMarkdownFiles();
  const fileHeadersMap = new Map<string, Set<string>>();

  // Cache headers for all md files
  for (const file of mdFiles) {
    const fullPath = path.join(ROOT_DIR, file);
    const content = fs.readFileSync(fullPath, 'utf8');
    fileHeadersMap.set(file, extractHeaders(content));
  }

  const issues: ValidationIssue[] = [];

  for (const file of mdFiles) {
    const links = extractLinks(file);
    const sourceDir = path.dirname(path.join(ROOT_DIR, file));

    for (const link of links) {
      // 1. Same-file anchor link: e.g. [heading](#some-heading)
      if (!link.targetPath && link.anchor) {
        const headers = fileHeadersMap.get(file);
        if (headers && !headers.has(link.anchor)) {
          issues.push({
            sourceFile: link.sourceFile,
            line: link.line,
            rawText: link.rawText,
            message: `Anchor #${link.anchor} not found in current file ${file}`,
          });
        }
        continue;
      }

      // 2. Target file resolution
      let resolvedTarget: string;
      if (link.targetPath.startsWith('/')) {
        // Absolute from repo root
        resolvedTarget = path.relative(ROOT_DIR, path.join(ROOT_DIR, link.targetPath.slice(1)));
      } else {
        // Relative to source file
        const absTarget = path.resolve(sourceDir, link.targetPath);
        resolvedTarget = path.relative(ROOT_DIR, absTarget);
      }

      const targetFullPath = path.join(ROOT_DIR, resolvedTarget);

      if (!fs.existsSync(targetFullPath)) {
        issues.push({
          sourceFile: link.sourceFile,
          line: link.line,
          rawText: link.rawText,
          message: `Referenced file does not exist: '${link.targetPath}' (resolved to '${resolvedTarget}')`,
        });
        continue;
      }

      // If target has an anchor and is a markdown file, verify anchor exists
      if (link.anchor && resolvedTarget.endsWith('.md')) {
        let headers = fileHeadersMap.get(resolvedTarget);
        if (!headers) {
          const content = fs.readFileSync(targetFullPath, 'utf8');
          headers = extractHeaders(content);
          fileHeadersMap.set(resolvedTarget, headers);
        }

        if (!headers.has(link.anchor)) {
          issues.push({
            sourceFile: link.sourceFile,
            line: link.line,
            rawText: link.rawText,
            message: `Anchor #${link.anchor} not found in target file ${resolvedTarget}`,
          });
        }
      }
    }
  }

  return issues;
}

export function validateSkillCommandSymlinks(): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const skillsDir = path.join(ROOT_DIR, '.pi', 'skills');
  const commandsDir = path.join(ROOT_DIR, '.claude', 'commands');

  if (!fs.existsSync(skillsDir) || !fs.existsSync(commandsDir)) {
    return issues;
  }

  const skillDirs = fs
    .readdirSync(skillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(skillsDir, d.name, 'SKILL.md')));

  for (const dir of skillDirs) {
    const cmdFile = path.join(commandsDir, `${dir.name}.md`);
    const expectedRelTarget = `../../.pi/skills/${dir.name}/SKILL.md`;

    if (!fs.existsSync(cmdFile)) {
      issues.push({
        sourceFile: path.relative(ROOT_DIR, cmdFile),
        line: 1,
        rawText: `${dir.name}.md`,
        message: `Missing symlink in .claude/commands/ for skill '${dir.name}'. Expected symlink: ${expectedRelTarget}`,
      });
      continue;
    }

    try {
      const stats = fs.lstatSync(cmdFile);
      if (!stats.isSymbolicLink()) {
        issues.push({
          sourceFile: path.relative(ROOT_DIR, cmdFile),
          line: 1,
          rawText: `${dir.name}.md`,
          message: `.claude/commands/${dir.name}.md is not a symbolic link. It must symlink to ${expectedRelTarget} to avoid duplication.`,
        });
      } else {
        const linkTarget = fs.readlinkSync(cmdFile);
        if (linkTarget !== expectedRelTarget) {
          issues.push({
            sourceFile: path.relative(ROOT_DIR, cmdFile),
            line: 1,
            rawText: linkTarget,
            message: `Symlink target mismatch for .claude/commands/${dir.name}.md: found '${linkTarget}', expected '${expectedRelTarget}'`,
          });
        }
      }
    } catch (err) {
      issues.push({
        sourceFile: path.relative(ROOT_DIR, cmdFile),
        line: 1,
        rawText: `${dir.name}.md`,
        message: `Failed to inspect symlink .claude/commands/${dir.name}.md: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  // Also check if .claude/commands has any orphaned files
  const cmdEntries = fs.readdirSync(commandsDir, { withFileTypes: true });
  for (const entry of cmdEntries) {
    if (!entry.name.endsWith('.md')) continue;
    const skillName = entry.name.replace(/\.md$/, '');
    const skillFile = path.join(skillsDir, skillName, 'SKILL.md');
    if (!fs.existsSync(skillFile)) {
      issues.push({
        sourceFile: path.relative(ROOT_DIR, path.join(commandsDir, entry.name)),
        line: 1,
        rawText: entry.name,
        message: `Orphaned command in .claude/commands/${entry.name} with no corresponding skill at .pi/skills/${skillName}/SKILL.md`,
      });
    }
  }

  return issues;
}

/**
 * Prototype task ids must be unique across docs/prototype/TASKS.md and TASKS-DONE.md, and the
 * "Next free task ID" line in TASKS.md must be higher than every id in use. Skipped when the
 * prototype docs are gone (the prototype graduated).
 */
export function validateTaskIds(): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const files = ['docs/prototype/TASKS.md', 'docs/prototype/TASKS-DONE.md'];
  const seen = new Map<number, string>();
  let maxId = 0;
  let nextFree: { id: number; line: number } | null = null;
  let tasksFileExists = false;

  for (const rel of files) {
    const full = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(full)) continue;
    if (rel.endsWith('TASKS.md')) tasksFileExists = true;
    const lines = fs.readFileSync(full, 'utf-8').split('\n');
    lines.forEach((text, i) => {
      const task = text.match(/^- \[[ x]\] \*\*T(\d+)\./);
      if (task) {
        const id = Number(task[1]);
        maxId = Math.max(maxId, id);
        const first = seen.get(id);
        if (first) {
          issues.push({
            sourceFile: rel,
            line: i + 1,
            rawText: text.slice(0, 80),
            message: `Duplicate task id T${id} (first used at ${first}). Use the "Next free task ID" from TASKS.md.`,
          });
        } else {
          seen.set(id, `${rel}:${i + 1}`);
        }
      }
      const next = text.match(/Next free task ID: \*{0,2}T(\d+)/);
      if (next && rel.endsWith('TASKS.md')) nextFree = { id: Number(next[1]), line: i + 1 };
    });
  }

  if (tasksFileExists) {
    const info = nextFree as { id: number; line: number } | null;
    if (!info) {
      issues.push({
        sourceFile: files[0],
        line: 1,
        rawText: '',
        message: 'Missing "Next free task ID: T<n>" line in TASKS.md.',
      });
    } else if (info.id <= maxId) {
      issues.push({
        sourceFile: files[0],
        line: info.line,
        rawText: `Next free task ID: T${info.id}`,
        message: `"Next free task ID" must be above the highest used id (T${maxId}), expected T${maxId + 1} or higher.`,
      });
    }
  }
  return issues;
}

// CLI execution
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const docIssues = validateDocLinks();
  const symlinkIssues = validateSkillCommandSymlinks();
  const allIssues = [...docIssues, ...symlinkIssues, ...validateTaskIds()];

  if (allIssues.length > 0) {
    console.error(`\x1b[31mFound ${allIssues.length} documentation / symlink issue(s):\x1b[0m\n`);
    for (const issue of allIssues) {
      console.error(`  \x1b[33m${issue.sourceFile}:${issue.line}\x1b[0m: ${issue.message}`);
      console.error(`    Context: ${issue.rawText}\n`);
    }
    process.exit(1);
  } else {
    console.log('\x1b[32m✔ All documentation links, anchors, skill/command symlinks, and task ids are valid.\x1b[0m');
  }
}
