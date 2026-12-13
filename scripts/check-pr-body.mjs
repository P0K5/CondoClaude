#!/usr/bin/env node
// CI guard for the PR body (issue #287). Offline: no network, all inputs are
// passed as CLI args / files by the workflow.
//
// Ported from MeteoEdge's scripts/check_pr_body.py for this Node/Next.js
// repo, which has no Python toolchain. Two deterministic rules, nothing more
// (the PM reviews the rest manually):
//
// 1. The body has a non-empty "## How to test" section (the exact heading
//    from this repo's `.github/pull_request_template.md`): at least one line
//    of real content below it. A section holding only the template's
//    placeholder / HTML comments fails.
// 2. Every issue number in a closing keyword (Closes/Fixes/Resolves #N,
//    comma lists too) also appears in the head branch name, the PR title, or
//    a commit message of the PR. Catches a body written for the wrong PR.
//    "Part of/Refs #N" is exempt.
//
// NOTE: closing keywords in PROSE count (GitHub itself closes the issue on
// merge wherever "Closes #N" appears, even in prose). Write examples without
// the literal keyword+hash (e.g. "closes issue 944") or inside a `code span`
// / fenced block, both of which this script ignores.
//
// Exempt: bot authors ("*[bot]").
//
// Usage:
//   node scripts/check-pr-body.mjs --body-file F [--branch B] [--title T]
//       [--commits-file F] [--author A]
// Exit 0 = OK/exempt, 1 = violation, 2 = usage error.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const TEMPLATE_HINT = "See .github/pull_request_template.md.";

const COMMENT_RE = /<!--[\s\S]*?-->/g;
const FENCE_RE = /```[\s\S]*?```/g;
const INLINE_RE = /`[^`\n]*`/g;
const HEADING_RE = /^#{2}\s+how to test\b.*$/im;
const NEXT_HEADING_RE = /^#{1,2}\s+\S/m;
const CLOSING_RE =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b\s*:?\s*(#\d+(?:\s*(?:,|and|&)\s*#\d+)*)/gi;

export function isExempt(author) {
  return /\[bot\]$/i.test((author || "").trim());
}

/**
 * Returns an error string if the "## How to test" section is missing or
 * empty, otherwise null.
 */
export function howToTestSectionError(body) {
  const text = body.replace(COMMENT_RE, "");
  const m = HEADING_RE.exec(text);
  if (!m) return "missing a '## How to test' section";
  const rest = text.slice(m.index + m[0].length);
  const next = NEXT_HEADING_RE.exec(rest);
  const section = next ? rest.slice(0, next.index) : rest;
  for (const line of section.split("\n")) {
    if (line.trim().length > 0) return null; // real content found
  }
  return "'## How to test' is empty: describe how you tested the change";
}

/** Issue numbers referenced by a closing keyword, in first-seen order. */
export function closingIssues(body) {
  const text = body
    .replace(COMMENT_RE, "")
    .replace(FENCE_RE, "")
    .replace(INLINE_RE, "");
  const found = [];
  let m;
  CLOSING_RE.lastIndex = 0;
  while ((m = CLOSING_RE.exec(text)) !== null) {
    for (const n of m[1].match(/#(\d+)/g) || []) found.push(n.slice(1));
  }
  return [...new Set(found)];
}

export function mismatchErrors(body, branch, title, commits) {
  const hay = [branch || "", title || "", commits || ""].join("\n");
  const errs = [];
  for (const n of closingIssues(body)) {
    const re = new RegExp(`(?<!\\d)${n}(?!\\d)`);
    if (!re.test(hay)) {
      errs.push(
        `body closes #${n} but #${n} appears in none of: head branch ` +
          `'${branch || ""}', PR title, commit messages (wrong body for this PR?)`,
      );
    }
  }
  return errs;
}

/**
 * Returns a list of violation strings (empty = pass).
 * @param {string} body
 * @param {{branch?: string, title?: string, commits?: string, author?: string}} [opts]
 */
export function check(
  body,
  { branch = "", title = "", commits = "", author = "" } = {},
) {
  if (isExempt(author)) return [];
  if (!(body || "").trim()) return [`PR body is empty. ${TEMPLATE_HINT}`];
  const errs = [];
  const sectionError = howToTestSectionError(body);
  if (sectionError) errs.push(sectionError);
  errs.push(...mismatchErrors(body, branch, title, commits));
  return errs;
}

function parseArgs(argv) {
  const opts = {
    "body-file": "",
    branch: "",
    title: "",
    "commits-file": "",
    author: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    if (!(key in opts)) continue;
    opts[key] = argv[++i] ?? "";
  }
  return opts;
}

function readOrEmpty(path) {
  if (!path) return "";
  return readFileSync(path, "utf8");
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (!opts["body-file"]) {
    console.error("check-pr-body: --body-file is required");
    return 2;
  }
  let body, commits;
  try {
    body = readOrEmpty(opts["body-file"]);
    commits = readOrEmpty(opts["commits-file"]);
  } catch (err) {
    console.error(`check-pr-body: cannot read input: ${err.message}`);
    return 2;
  }
  const errs = check(body, {
    branch: opts.branch,
    title: opts.title,
    commits,
    author: opts.author,
  });
  if (errs.length > 0) {
    for (const e of errs) console.log(`PR body check FAILED: ${e}`);
    console.log(TEMPLATE_HINT);
    return 1;
  }
  console.log("PR body check OK");
  return 0;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  process.exit(main());
}
