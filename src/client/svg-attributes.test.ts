import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Preact sets SVG attributes verbatim: `textAnchor="middle"` becomes a literal `textAnchor`
 * attribute that browsers ignore (the correct name is `text-anchor`). TypeScript accepts both
 * spellings, so nothing else catches this. Presentation attributes must be kebab-case, or be
 * set through CSS.
 */
const CAMEL_SVG_ATTRIBUTES = [
  "strokeWidth",
  "strokeLinecap",
  "strokeLinejoin",
  "strokeDasharray",
  "strokeDashoffset",
  "strokeOpacity",
  "fillOpacity",
  "fillRule",
  "clipRule",
  "textAnchor",
  "dominantBaseline",
  "fontSize",
  "fontWeight",
  "fontFamily",
  "letterSpacing",
  "pointerEvents",
  "stopColor",
  "stopOpacity",
];

const clientDir = path.dirname(fileURLToPath(import.meta.url));

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules") return [];
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return tsxFiles(full);
    return full.endsWith(".tsx") ? [full] : [];
  });
}

describe("client SVG attributes", () => {
  it("uses no camelCase SVG presentation attributes in JSX (Preact would ignore them)", () => {
    const attr = new RegExp(`\\s(${CAMEL_SVG_ATTRIBUTES.join("|")})=`);
    const offenders: string[] = [];
    for (const file of tsxFiles(clientDir)) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          const m = attr.exec(line);
          if (m) offenders.push(`${path.relative(clientDir, file)}:${i + 1} ${m[1]}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
