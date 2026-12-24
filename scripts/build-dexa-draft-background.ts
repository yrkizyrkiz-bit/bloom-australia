#!/usr/bin/env bun
/**
 * Bundle the Claude DEXA draft background job for Netlify (~15 min runtime).
 */
// @ts-nocheck
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(root, "scripts/dexa-draft-background-entry.ts");
const outdir = join(root, "netlify/functions");

mkdirSync(outdir, { recursive: true });
rmSync(join(outdir, "dexa-draft-background.js"), { force: true });
rmSync(join(outdir, "dexa-draft-background.mjs"), { force: true });

const result = await Bun.build({
  entrypoints: [entry],
  outdir,
  target: "node",
  format: "esm",
  sourcemap: "none",
  minify: false,
  naming: "dexa-draft-background.mjs",
  external: [
    "@prisma/client",
    ".prisma/client",
    "@anthropic-ai/sdk",
    "next",
    "next-auth",
    "next-auth/providers/*",
  ],
});

if (!result.success) {
  console.error(result.logs);
  process.exit(1);
}

const output = result.outputs?.[0]?.path || join(outdir, "dexa-draft-background.mjs");
console.log(`Wrote ${output}`);
