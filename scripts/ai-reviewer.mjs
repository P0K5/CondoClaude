#!/usr/bin/env node
/**
 * AI Code Reviewer — context pipeline + DeepSeek call.
 *
 * Ported from MeteoEdge's `scripts/ai_reviewer.py` (see issue #291): keeps
 * the diff budget/truncation logic, the generated-path filter, linked-issue
 * + acceptance-criteria extraction, a check run carrying the PASS/BLOCK
 * verdict, a single PR comment updated in place, and DeepSeek retries with
 * backoff. Drops MeteoEdge's graphify context (no knowledge graph here) and
 * its CLAUDE.md policy-file scraping — this repo's policy context is
 * `.claude/team-profile.md`, read in full (see loadPolicySummary).
 *
 * Workflow env vars (see .github/workflows/ai-review.yml):
 *   GITHUB_TOKEN, PR_NUMBER, PR_HEAD_SHA, REPO_OWNER, REPO_NAME — required.
 *   DEEPSEEK_API_KEY — optional. When absent, the review is SKIPPED with a
 *     neutral check-run conclusion, never a failure (#291: the secret is
 *     added by the repo owner separately).
 *   DEEPSEEK_BASE_URL — default https://api.deepseek.com
 *   DEEPSEEK_MODEL — default deepseek-chat
 *   AI_REVIEW_DIFF_MAX_CHARS — diff cap in chars (positive int), default
 *     DIFF_MAX_CHARS below.
 *
 * Never logs DEEPSEEK_API_KEY or GITHUB_TOKEN — only their presence/absence.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const CHECK_NAME = "AI / DeepSeek review";
const GITHUB_API = "https://api.github.com";

const DEEPSEEK_DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEEPSEEK_DEFAULT_MODEL = "deepseek-chat";

// Initial budgets, not yet tuned against real incidents in this repo (unlike
// MeteoEdge's, which carry incident history in comments) — deepseek-chat has
// a 128K-token context (~4 chars/token), so 200_000 chars of diff plus the
// smaller PR/issue-body budgets below leaves ample room for the rest of the
// packet. Override via AI_REVIEW_DIFF_MAX_CHARS if a real PR needs more.
export const DIFF_MAX_CHARS = 200_000;
// Used for exactly one retry when DeepSeek rejects the request as exceeding
// the model's context window (see callDeepSeek / run below) — ported from
// MeteoEdge's DIFF_FALLBACK_MAX_CHARS fallback.
export const DIFF_FALLBACK_MAX_CHARS = 80_000;
const DIFF_MAX_CHARS_ENV = "AI_REVIEW_DIFF_MAX_CHARS";
const SUMMARY_MAX_CHARS = 65_535; // GitHub check-run output.summary limit

export const PR_BODY_MAX_CHARS = 20_000;
export const ISSUE_BODY_MAX_CHARS = 16_000;
export const AC_TEXT_MAX_CHARS = 4_000;
export const POLICY_SUMMARY_MAX_CHARS = 20_000;

const DEEPSEEK_MAX_ATTEMPTS = 3;
const DEEPSEEK_RETRY_BACKOFF_MS = [10_000, 30_000];
const DEEPSEEK_TIMEOUT_MS = 150_000;
const DEEPSEEK_RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

// Marker embedded (as an HTML comment, invisible when rendered) in the PR
// comment so re-runs on the same PR update it in place instead of posting a
// new comment per push.
export const COMMENT_MARKER = "<!-- ai-review:deepseek -->";

// ---------------------------------------------------------------------------
// Budget / truncation helpers
// ---------------------------------------------------------------------------

/** Return [possibly-truncated text, wasTruncated]. */
export function budget(text, maxChars) {
  if (text.length <= maxChars) return [text, false];
  return [text.slice(0, maxChars), true];
}

/** Return the diff cap: env AI_REVIEW_DIFF_MAX_CHARS if a positive int,
 * else DIFF_MAX_CHARS (invalid values fall back with a stderr log line).
 * @param {Record<string, string | undefined>} [env] */
export function getDiffMaxChars(env = process.env) {
  const raw = (env[DIFF_MAX_CHARS_ENV] ?? "").trim();
  if (!raw) return DIFF_MAX_CHARS;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    console.error(
      `[ai-reviewer] Invalid ${DIFF_MAX_CHARS_ENV}=${JSON.stringify(raw)} ` +
        `(need a positive integer); using default ${DIFF_MAX_CHARS}`,
    );
    return DIFF_MAX_CHARS;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Generated-path filter
// ---------------------------------------------------------------------------

const GENERATED_PATH_EXACT = new Set(["package-lock.json"]);
const GENERATED_PATH_PREFIXES = [".next/"];

/** Paths excluded from the review diff because they are machine-generated
 * or snapshot noise, not meaningful for a code review (#291 AC). Still
 * listed under "Changed Files" so the reviewer knows they changed. */
export function isGeneratedPath(filename) {
  if (GENERATED_PATH_EXACT.has(filename)) return true;
  if (GENERATED_PATH_PREFIXES.some((prefix) => filename.startsWith(prefix)))
    return true;
  if (filename.includes("__snapshots__/")) return true;
  if (filename.endsWith(".snap")) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Linked-issue resolver
// ---------------------------------------------------------------------------

const CLOSING_PATTERN = /(?:closes|fixes|resolves)\s+#(\d+)/gi;
const REFERENCE_PATTERN =
  /(?:refs?|references?|related(?: to)?|part of|see(?: also)?)\s+(#\d+(?:\s*(?:,|and|&)\s*#\d+)*)/gi;
const HASH_NUMBER_PATTERN = /#(\d+)/g;

export function extractLinkedIssueNumbers(text) {
  if (!text) return [];
  return [...text.matchAll(CLOSING_PATTERN)].map((m) => Number(m[1]));
}

export function extractReferencedIssueNumbers(text) {
  if (!text) return [];
  const nums = [];
  for (const match of text.matchAll(REFERENCE_PATTERN)) {
    for (const numMatch of match[1].matchAll(HASH_NUMBER_PATTERN)) {
      nums.push(Number(numMatch[1]));
    }
  }
  return nums;
}

// ---------------------------------------------------------------------------
// Acceptance-criteria extractor
// ---------------------------------------------------------------------------

const ATX_HEADING_PREFIX = /^#{1,6}\s*/;
const ATX_HEADING = /^#{1,6}\s+\S/;
const STANDALONE_BOLD_HEADING = /^(?:\*\*[^*]+\*\*|__[^_]+__):?$/;
const BOLD_OR_ITALIC_EDGE = /^[*_]{1,2}|[*_]{1,2}$/g;

function headingText(line) {
  let s = line.trim();
  if (s.startsWith("#")) s = s.replace(ATX_HEADING_PREFIX, "");
  s = s.replace(BOLD_OR_ITALIC_EDGE, "");
  return s.trim().replace(/:$/, "").trim();
}

function isAcHeading(line) {
  return headingText(line).toLowerCase() === "acceptance criteria";
}

function isMarkdownHeading(line) {
  const s = line.trim();
  if (!s) return false;
  if (ATX_HEADING.test(s)) return true;
  if (STANDALONE_BOLD_HEADING.test(s)) return true;
  return false;
}

/** Return [acText, wasTruncated] for the first "Acceptance criteria"
 * section in issueBody — ATX headings (`#`..`######`) or a standalone bold
 * `**Acceptance Criteria**`/`__..__` line, with or without a trailing
 * colon. Stops at the next heading of either form. Capped at
 * AC_TEXT_MAX_CHARS. Returns ["(none extracted)", false] when no section is
 * found. */
export function extractAcceptanceCriteria(issueBody) {
  if (!issueBody) return ["(none extracted)", false];

  const collected = [];
  let inAc = false;
  for (const line of issueBody.split("\n")) {
    if (!inAc) {
      if (isAcHeading(line)) inAc = true;
      continue;
    }
    if (isMarkdownHeading(line)) break;
    const stripped = line.trim();
    if (stripped) collected.push(stripped);
  }

  if (collected.length === 0) return ["(none extracted)", false];
  return budget(collected.join("\n"), AC_TEXT_MAX_CHARS);
}

// ---------------------------------------------------------------------------
// Verdict parsing
// ---------------------------------------------------------------------------

/** Return 'PASS' or 'BLOCK' from the DeepSeek response text. Defaults to
 * BLOCK on an ambiguous/missing verdict line — fail closed. */
export function parseVerdict(responseText) {
  const upper = responseText.toUpperCase();
  if (upper.includes("VERDICT: PASS")) return "PASS";
  if (upper.includes("VERDICT: BLOCK")) return "BLOCK";
  return "BLOCK";
}

// ---------------------------------------------------------------------------
// Diff assembly
// ---------------------------------------------------------------------------

/** Assemble the review diff from each changed file's own `patch` hunk,
 * skipping generated paths entirely (so they can never crowd out real code)
 * and files GitHub omits a patch for (binary, or too large for one entry). */
export function buildDiffFromFiles(changedFiles) {
  const parts = [];
  for (const f of changedFiles) {
    const filename = f.filename ?? "";
    if (isGeneratedPath(filename)) continue;
    if (!f.patch) continue;
    parts.push(`diff --git a/${filename} b/${filename}\n${f.patch}`);
  }
  return parts.join("\n");
}

// ---------------------------------------------------------------------------
// Policy summary — this repo's team profile, read in full (no graphify,
// no CLAUDE.md scraping: see module docstring).
// ---------------------------------------------------------------------------

export function loadPolicySummary(repoRoot) {
  const profilePath = path.join(repoRoot, ".claude", "team-profile.md");
  let text;
  try {
    text = readFileSync(profilePath, "utf8");
  } catch {
    return "(.claude/team-profile.md not found)";
  }
  const [text2, truncated] = budget(text, POLICY_SUMMARY_MAX_CHARS);
  return truncated
    ? `${text2}\n\n[... team-profile.md truncated for the model's context budget.]`
    : text2;
}

// ---------------------------------------------------------------------------
// Review packet
// ---------------------------------------------------------------------------

function formatMetadataSection(prMeta, closingNums, referenceNums) {
  const closingTxt = closingNums.length
    ? closingNums.map((n) => `#${n}`).join(", ")
    : "(none)";
  const referenceTxt = referenceNums.length
    ? referenceNums.map((n) => `#${n}`).join(", ")
    : "(none)";
  return [
    "## PR Metadata",
    `- PR #${prMeta.number ?? "?"}: ${prMeta.title ?? ""}`,
    `- Author: ${prMeta.user?.login ?? "unknown"}`,
    `- Base: ${prMeta.base?.ref ?? "?"} ← ${prMeta.head?.ref ?? "?"}`,
    "- Issue linkage — DETERMINISTIC FACT, computed by regex over the PR " +
      "body below. This is ground truth: do not independently re-derive, " +
      "dispute, or second-guess it.",
    `    - Closing keywords (auto-closes on merge): ${closingTxt}`,
    `    - Non-closing references (Refs/Part of/Related to/See): ${referenceTxt}`,
    "    - A PR with at least one number in EITHER list has satisfied the " +
      "issue-linking requirement.",
  ];
}

function formatDescriptionSection(prBody) {
  const section = ["## PR Description"];
  if (!prBody.trim()) {
    section.push(
      "(PR body is empty — this is a policy violation: the PR body must " +
        "state what changed, why, and how to test.)",
    );
    return section;
  }
  const [text, truncated] = budget(prBody, PR_BODY_MAX_CHARS);
  section.push(text);
  if (truncated) {
    section.push(
      `\n[... PR body truncated to ${PR_BODY_MAX_CHARS} characters. ` +
        "Content beyond this point is unverifiable, not missing.]",
    );
  }
  return section;
}

function formatChangedFilesSection(changedFiles) {
  const section = ["## Changed Files"];
  for (const f of changedFiles) {
    const suffix = isGeneratedPath(f.filename ?? "")
      ? " (generated, diff omitted)"
      : "";
    section.push(
      `- ${f.filename ?? "?"} [${f.status ?? ""}] +${f.additions ?? 0}/-${f.deletions ?? 0}${suffix}`,
    );
  }
  return section;
}

function formatDiffSection(changedFiles, diffMaxChars) {
  const diff = buildDiffFromFiles(changedFiles);
  const truncatedDiff =
    diff.length <= diffMaxChars
      ? diff
      : `${diff.slice(0, diffMaxChars)}\n... (diff truncated)`;
  return ["## Diff", "```diff", truncatedDiff, "```"];
}

function formatLinkedIssuesSection(linkedIssues, closingNums, allLinkedNums) {
  const section = ["## Linked Issues"];
  if (allLinkedNums.length === 0) {
    section.push(
      "(no closing keywords or non-closing references in the PR body — " +
        "judge from the PR Description whether this PR legitimately needs " +
        "none before flagging a linkage violation.)",
    );
    return section;
  }
  const fetchedNums = new Set(linkedIssues.map((issue) => issue.number));
  const missingNums = allLinkedNums.filter((n) => !fetchedNums.has(n));
  if (missingNums.length > 0) {
    section.push(
      `(issue(s) ${missingNums.map((n) => `#${n}`).join(", ")} unavailable ` +
        "— access restricted or fetch failed; linkage is already confirmed " +
        "in PR Metadata. Mark their criteria unverifiable, not unmet.)",
    );
  }
  for (const issue of linkedIssues) {
    const linkageType = closingNums.includes(issue.number)
      ? "closing"
      : "referenced, non-closing";
    const issueBody = issue.body ?? "";
    const [acText, acTruncated] = extractAcceptanceCriteria(issueBody);
    const acBlock = acTruncated
      ? `${acText}\n[... acceptance criteria truncated to ${AC_TEXT_MAX_CHARS} characters; treat criteria beyond this as unverifiable, not unmet.]`
      : acText;

    let bodyBlock;
    if (!issueBody.trim()) {
      bodyBlock = "(issue body is empty)";
    } else {
      const [bodyText, bodyTruncated] = budget(issueBody, ISSUE_BODY_MAX_CHARS);
      bodyBlock = bodyTruncated
        ? `${bodyText}\n[... issue body truncated to ${ISSUE_BODY_MAX_CHARS} characters. Treat criteria beyond this point as unverifiable, not unmet.]`
        : bodyText;
    }

    section.push(
      `### Issue #${issue.number} (${linkageType}): ${issue.title ?? ""}`,
      `Body:\n${bodyBlock}`,
      `Acceptance Criteria:\n${acBlock}`,
      "",
    );
  }
  return section;
}

/** Assemble the per-PR user message for the DeepSeek call. Policy Summary
 * goes first (the only section stable across PRs, so consecutive calls
 * share a cacheable prefix — see MeteoEdge #1512), then the PR-variable
 * sections. No Graphify Context section (dropped, see module docstring). */
export function buildReviewPacket({
  prMeta,
  changedFiles,
  linkedIssues,
  policySummary,
  diffMaxChars,
}) {
  const prBody = prMeta.body ?? "";
  const closingNums = extractLinkedIssueNumbers(prBody);
  const referenceNums = extractReferencedIssueNumbers(prBody).filter(
    (n) => !closingNums.includes(n),
  );
  const allLinkedNums = [...closingNums, ...referenceNums];

  const sections = [
    ["## Policy Summary", policySummary],
    formatDiffSection(changedFiles, diffMaxChars ?? getDiffMaxChars()),
    formatMetadataSection(prMeta, closingNums, referenceNums),
    formatDescriptionSection(prBody),
    formatChangedFilesSection(changedFiles),
    formatLinkedIssuesSection(linkedIssues, closingNums, allLinkedNums),
  ];

  return sections.map((section) => section.join("\n")).join("\n\n");
}

// ---------------------------------------------------------------------------
// GitHub REST helpers
// ---------------------------------------------------------------------------

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function githubGet(pathname, token) {
  const resp = await fetch(`${GITHUB_API}${pathname}`, {
    headers: githubHeaders(token),
  });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`GitHub GET ${pathname} failed: ${resp.status} ${body}`);
  }
  return resp.json();
}

async function githubPost(pathname, token, payload) {
  const resp = await fetch(`${GITHUB_API}${pathname}`, {
    method: "POST",
    headers: { ...githubHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`GitHub POST ${pathname} failed: ${resp.status} ${body}`);
  }
  return resp.json();
}

async function githubPatch(pathname, token, payload) {
  const resp = await fetch(`${GITHUB_API}${pathname}`, {
    method: "PATCH",
    headers: { ...githubHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`GitHub PATCH ${pathname} failed: ${resp.status} ${body}`);
  }
  return resp.json();
}

export async function fetchPrMetadata(owner, repo, prNumber, token) {
  return githubGet(`/repos/${owner}/${repo}/pulls/${prNumber}`, token);
}

export async function fetchPrFiles(owner, repo, prNumber, token) {
  return githubGet(
    `/repos/${owner}/${repo}/pulls/${prNumber}/files?per_page=100`,
    token,
  );
}

/** Fetch a linked issue's title/body. Returns null (logged, never thrown)
 * on failure — a missing issue degrades the packet, it never fails the
 * review (mirrors MeteoEdge's fetch_issue; also covers the case where this
 * workflow's minimal `issues` permission scope cannot read it). */
export async function fetchIssue(owner, repo, issueNumber, token) {
  try {
    return await githubGet(
      `/repos/${owner}/${repo}/issues/${issueNumber}`,
      token,
    );
  } catch (err) {
    console.error(
      `[ai-reviewer] Failed to fetch issue #${issueNumber}: ${err.message}`,
    );
    return null;
  }
}

/** Find an existing review comment on the PR by its hidden marker, so a
 * re-run updates it in place instead of posting a new comment per push. */
export function findExistingCommentId(comments, marker = COMMENT_MARKER) {
  const existing = comments.find((c) => (c.body ?? "").includes(marker));
  return existing ? existing.id : null;
}

export async function upsertPrComment(
  owner,
  repo,
  prNumber,
  token,
  reviewText,
) {
  const body = `${COMMENT_MARKER}\n## AI Code Review (DeepSeek)\n\n${reviewText}`;
  const comments = await githubGet(
    `/repos/${owner}/${repo}/issues/${prNumber}/comments?per_page=100`,
    token,
  );
  const existingId = findExistingCommentId(comments);
  if (existingId) {
    return githubPatch(
      `/repos/${owner}/${repo}/issues/comments/${existingId}`,
      token,
      { body },
    );
  }
  return githubPost(
    `/repos/${owner}/${repo}/issues/${prNumber}/comments`,
    token,
    {
      body,
    },
  );
}

export async function createCheckRun(
  owner,
  repo,
  headSha,
  token,
  { conclusion, title, summary },
) {
  return githubPost(`/repos/${owner}/${repo}/check-runs`, token, {
    name: CHECK_NAME,
    head_sha: headSha,
    status: "completed",
    conclusion,
    output: { title, summary: summary.slice(0, SUMMARY_MAX_CHARS) },
  });
}

// ---------------------------------------------------------------------------
// DeepSeek call
// ---------------------------------------------------------------------------

export class DeepSeekUnavailableError extends Error {}

/** Raised when DeepSeek rejects the request (HTTP 400) because the input
 * exceeds the model's context window. Callers get exactly one chance to
 * retry with a smaller diff cap (see run()) — never retried internally. */
export class DeepSeekContextLengthError extends Error {}

const CONTEXT_LENGTH_RE =
  /context[ _-]?length|context window|maximum context|too many tokens|exceeds? the (?:model'?s? )?(?:maximum|max|context)|reduce the length of the messages/i;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callDeepSeek(
  { baseUrl, apiKey, model, systemPrompt, userContent },
  { sleepFn = sleep, fetchFn = fetch } = {},
) {
  const url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const payload = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    max_tokens: 2000,
    temperature: 0.1,
  };
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  for (let attempt = 1; attempt <= DEEPSEEK_MAX_ATTEMPTS; attempt++) {
    const isLastAttempt = attempt === DEEPSEEK_MAX_ATTEMPTS;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DEEPSEEK_TIMEOUT_MS);

    let resp;
    try {
      resp = await fetchFn(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      if (isLastAttempt) {
        throw new DeepSeekUnavailableError(
          `DeepSeek model ${model} failed after ${DEEPSEEK_MAX_ATTEMPTS} attempts: ${err.message}`,
        );
      }
      console.error(
        `[ai-reviewer] DeepSeek call errored (attempt ${attempt}/${DEEPSEEK_MAX_ATTEMPTS}): ${err.message}, retrying...`,
      );
      await sleepFn(
        DEEPSEEK_RETRY_BACKOFF_MS[
          Math.min(attempt - 1, DEEPSEEK_RETRY_BACKOFF_MS.length - 1)
        ],
      );
      continue;
    } finally {
      clearTimeout(timeout);
    }

    if (resp.ok) {
      const data = await resp.json();
      const usage = data.usage ?? {};
      console.error(
        `[ai-reviewer] DeepSeek prompt cache usage — hit=${usage.prompt_cache_hit_tokens} ` +
          `miss=${usage.prompt_cache_miss_tokens} prompt_tokens=${usage.prompt_tokens} ` +
          `total_tokens=${usage.total_tokens}`,
      );
      return data.choices[0].message.content;
    }

    const bodyText = await resp.text();

    if (resp.status === 400 && CONTEXT_LENGTH_RE.test(bodyText)) {
      // Not retried here — the caller gets exactly one retry with a smaller
      // diff cap (see run()).
      throw new DeepSeekContextLengthError(
        `DeepSeek model ${model} rejected the input as exceeding the model context: ${bodyText}`,
      );
    }

    if (DEEPSEEK_RETRYABLE_STATUS.has(resp.status)) {
      if (isLastAttempt) {
        throw new DeepSeekUnavailableError(
          `DeepSeek model ${model} kept returning HTTP ${resp.status} after ${DEEPSEEK_MAX_ATTEMPTS} attempts: ${bodyText}`,
        );
      }
      console.error(
        `[ai-reviewer] DeepSeek returned HTTP ${resp.status} (attempt ${attempt}/${DEEPSEEK_MAX_ATTEMPTS}), retrying...`,
      );
      await sleepFn(
        DEEPSEEK_RETRY_BACKOFF_MS[
          Math.min(attempt - 1, DEEPSEEK_RETRY_BACKOFF_MS.length - 1)
        ],
      );
      continue;
    }

    throw new Error(`DeepSeek API ${resp.status}: ${bodyText}`);
  }
  throw new DeepSeekUnavailableError(
    `DeepSeek model ${model} gave no response`,
  );
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const REQUIRED_ENV = [
  "GITHUB_TOKEN",
  "PR_NUMBER",
  "PR_HEAD_SHA",
  "REPO_OWNER",
  "REPO_NAME",
];

function requireEnv(env) {
  const missing = REQUIRED_ENV.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`,
    );
  }
}

/** The skip path (#291 AC): when DEEPSEEK_API_KEY is absent, post a neutral
 * check run and return — never fail. This never logs the key itself, only
 * whether it is present. */
async function runSkipPath({ owner, repo, headSha, token }) {
  const message =
    "AI review skipped: `DEEPSEEK_API_KEY` is not configured for this " +
    "repository yet. This is not a verdict — no code was reviewed. Once " +
    "the secret is added, this check will run a real DeepSeek review.";
  console.error(`[ai-reviewer] ${message}`);
  await createCheckRun(owner, repo, headSha, token, {
    conclusion: "neutral",
    title: "AI Review: SKIPPED (no DEEPSEEK_API_KEY)",
    summary: message,
  });
}

export async function run(env = process.env) {
  requireEnv(env);
  const owner = env.REPO_OWNER;
  const repo = env.REPO_NAME;
  const prNumber = env.PR_NUMBER;
  const headSha = env.PR_HEAD_SHA;
  const token = env.GITHUB_TOKEN;
  const apiKey = env.DEEPSEEK_API_KEY;

  if (!apiKey) {
    await runSkipPath({ owner, repo, headSha, token });
    return;
  }

  const baseUrl = env.DEEPSEEK_BASE_URL || DEEPSEEK_DEFAULT_BASE_URL;
  const model = env.DEEPSEEK_MODEL || DEEPSEEK_DEFAULT_MODEL;
  const repoRoot = path.resolve(
    fileURLToPath(new URL(".", import.meta.url)),
    "..",
  );

  console.error(`[ai-reviewer] Reviewing PR #${prNumber} in ${owner}/${repo}`);

  const prMeta = await fetchPrMetadata(owner, repo, prNumber, token);
  const changedFiles = await fetchPrFiles(owner, repo, prNumber, token);

  const prBody = prMeta.body ?? "";
  const closingNums = extractLinkedIssueNumbers(prBody);
  const referenceNums = extractReferencedIssueNumbers(prBody).filter(
    (n) => !closingNums.includes(n),
  );
  const linkedNums = [...closingNums, ...referenceNums];

  const linkedIssues = [];
  for (const num of linkedNums) {
    const issue = await fetchIssue(owner, repo, num, token);
    if (issue) linkedIssues.push(issue);
  }

  const policySummary = loadPolicySummary(repoRoot);
  const diffMaxChars = getDiffMaxChars(env);

  let reviewPacket = buildReviewPacket({
    prMeta,
    changedFiles,
    linkedIssues,
    policySummary,
    diffMaxChars,
  });

  const promptPath = path.join(
    repoRoot,
    ".github",
    "ai-review",
    "reviewer-prompt.md",
  );
  const systemPrompt = readFileSync(promptPath, "utf8");

  let reviewText;
  try {
    try {
      reviewText = await callDeepSeek({
        baseUrl,
        apiKey,
        model,
        systemPrompt,
        userContent: reviewPacket,
      });
    } catch (err) {
      if (!(err instanceof DeepSeekContextLengthError)) throw err;
      // Input exceeded the model context: retry exactly once with the
      // smaller fallback cap. A second failure (of any kind) propagates to
      // the outer catch below.
      console.error(
        `[ai-reviewer] Input exceeded model context (${err.message}); ` +
          `retrying once with diff cap ${DIFF_FALLBACK_MAX_CHARS}`,
      );
      reviewPacket = buildReviewPacket({
        prMeta,
        changedFiles,
        linkedIssues,
        policySummary,
        diffMaxChars: DIFF_FALLBACK_MAX_CHARS,
      });
      reviewText = await callDeepSeek({
        baseUrl,
        apiKey,
        model,
        systemPrompt,
        userContent: reviewPacket,
      });
      reviewText += `\n\n> Note: the diff was truncated to ${DIFF_FALLBACK_MAX_CHARS} characters to fit the model context.`;
    }
  } catch (err) {
    if (err instanceof DeepSeekUnavailableError) {
      const message =
        `AI review did not run: DeepSeek model \`${model}\` was unavailable ` +
        `after ${DEEPSEEK_MAX_ATTEMPTS} attempts.\n\n` +
        "**This is not a verdict.** No code was reviewed.\n\n" +
        `Error detail: ${err.message}`;
      console.error(`[ai-reviewer] ${message}`);
      await createCheckRun(owner, repo, headSha, token, {
        conclusion: "neutral",
        title: "AI Review: UNAVAILABLE",
        summary: message,
      });
      return;
    }
    throw err;
  }

  const verdict = parseVerdict(reviewText);
  console.error(`[ai-reviewer] Verdict: ${verdict}`);

  await createCheckRun(owner, repo, headSha, token, {
    conclusion: verdict === "PASS" ? "success" : "failure",
    title: `AI Review: ${verdict}`,
    summary: reviewText,
  });

  await upsertPrComment(owner, repo, prNumber, token, reviewText);

  console.error(`[ai-reviewer] Done — verdict=${verdict}`);
}

async function main() {
  try {
    await run(process.env);
  } catch (err) {
    const owner = process.env.REPO_OWNER;
    const repo = process.env.REPO_NAME;
    const headSha = process.env.PR_HEAD_SHA;
    const token = process.env.GITHUB_TOKEN;
    const safeError = `AI reviewer failed: ${err.message}`;
    console.error(safeError);
    if (owner && repo && headSha && token) {
      try {
        await createCheckRun(owner, repo, headSha, token, {
          conclusion: "failure",
          title: "AI Review: ERROR",
          summary: safeError,
        });
      } catch {
        // Best-effort — we are already in an error path.
      }
    }
    process.exitCode = 1;
  }
}

const isDirectRun =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  // No top-level await: tsx/esbuild transforms *.test.ts imports of this
  // module to CJS, which rejects top-level await. main() already catches
  // its own errors and sets process.exitCode, so a fire-and-forget call is
  // enough for the direct-run (workflow) case.
  main();
}
