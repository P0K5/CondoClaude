/**
 * Unit tests for scripts/ai-reviewer.mjs — the deterministic parts (diff
 * budgeting, verdict parsing, acceptance-criteria extraction, the
 * generated-path filter, and the in-place-comment lookup). Network calls
 * (GitHub REST, DeepSeek) are not exercised here.
 *
 * Run with `npx tsx scripts/__tests__/ai-reviewer.test.ts` or as part of
 * `npm run test:unit` (scripts/run-tsx-tests.mjs picks up every *.test.ts
 * outside lib/).
 */

import {
  budget,
  getDiffMaxChars,
  isGeneratedPath,
  extractLinkedIssueNumbers,
  extractReferencedIssueNumbers,
  extractAcceptanceCriteria,
  parseVerdict,
  buildDiffFromFiles,
  buildReviewPacket,
  findExistingCommentId,
  callDeepSeek,
  DeepSeekContextLengthError,
  DeepSeekUnavailableError,
  COMMENT_MARKER,
  DIFF_MAX_CHARS,
  DIFF_FALLBACK_MAX_CHARS,
} from "../ai-reviewer.mjs";

// ---------------------------------------------------------------------------
// Test runner (minimal) — same shape as services/__tests__/*.test.ts
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  FAIL  ${name}\n         ${msg}`);
    failed++;
  }
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning ai-reviewer tests…\n");

  // ── budget ────────────────────────────────────────────────────────────

  await test("budget returns text unchanged when under the cap", () => {
    const [text, truncated] = budget("hello", 10);
    assert(text === "hello", "text should be unchanged");
    assert(truncated === false, "should not report truncation");
  });

  await test("budget truncates and reports it when over the cap", () => {
    const [text, truncated] = budget("hello world", 5);
    assert(text === "hello", `expected "hello", got "${text}"`);
    assert(truncated === true, "should report truncation");
  });

  await test("budget is exact at the boundary (no truncation)", () => {
    const [text, truncated] = budget("hello", 5);
    assert(text === "hello", "text should be unchanged at exact boundary");
    assert(truncated === false, "boundary-length text is not truncated");
  });

  // ── getDiffMaxChars ───────────────────────────────────────────────────

  await test("getDiffMaxChars defaults when env var is unset", () => {
    const value = getDiffMaxChars({});
    assert(
      value === DIFF_MAX_CHARS,
      `expected default ${DIFF_MAX_CHARS}, got ${value}`,
    );
  });

  await test("getDiffMaxChars honors a valid positive override", () => {
    const value = getDiffMaxChars({ AI_REVIEW_DIFF_MAX_CHARS: "12345" });
    assert(value === 12345, `expected 12345, got ${value}`);
  });

  await test("getDiffMaxChars falls back to default on a non-numeric value", () => {
    const value = getDiffMaxChars({ AI_REVIEW_DIFF_MAX_CHARS: "not-a-number" });
    assert(
      value === DIFF_MAX_CHARS,
      `expected fallback to default ${DIFF_MAX_CHARS}, got ${value}`,
    );
  });

  await test("getDiffMaxChars falls back to default on zero or negative", () => {
    const zero = getDiffMaxChars({ AI_REVIEW_DIFF_MAX_CHARS: "0" });
    const negative = getDiffMaxChars({ AI_REVIEW_DIFF_MAX_CHARS: "-5" });
    assert(zero === DIFF_MAX_CHARS, "zero should fall back to default");
    assert(negative === DIFF_MAX_CHARS, "negative should fall back to default");
  });

  // ── isGeneratedPath ───────────────────────────────────────────────────

  await test("isGeneratedPath flags package-lock.json", () => {
    assert(isGeneratedPath("package-lock.json"), "should flag lockfile");
  });

  await test("isGeneratedPath flags .next/ build output", () => {
    assert(isGeneratedPath(".next/cache/foo.json"), "should flag .next/ paths");
  });

  await test("isGeneratedPath flags jest snapshots", () => {
    assert(
      isGeneratedPath("components/__snapshots__/Foo.test.tsx.snap"),
      "should flag __snapshots__/ directory",
    );
    assert(
      isGeneratedPath("components/Foo.snap"),
      "should flag .snap extension",
    );
  });

  await test("isGeneratedPath does not flag real source files", () => {
    assert(
      !isGeneratedPath("services/payment.service.ts"),
      "should not flag a normal source file",
    );
    assert(
      !isGeneratedPath("messages/pt.json"),
      "should not flag a non-generated JSON file",
    );
  });

  // ── extractLinkedIssueNumbers / extractReferencedIssueNumbers ────────

  await test("extractLinkedIssueNumbers finds Closes/Fixes/Resolves", () => {
    const nums = extractLinkedIssueNumbers(
      "Closes #291\n\nAlso fixes #42 and resolves #7.",
    );
    assert(
      nums.join(",") === "291,42,7",
      `expected [291,42,7], got [${nums.join(",")}]`,
    );
  });

  await test("extractLinkedIssueNumbers returns [] when there is no closing keyword", () => {
    const nums = extractLinkedIssueNumbers(
      "Part of #286, see #42 for context.",
    );
    assert(nums.length === 0, `expected no closing matches, got [${nums}]`);
  });

  await test("extractReferencedIssueNumbers finds Part of / Refs / Related to", () => {
    const nums = extractReferencedIssueNumbers(
      "Part of #286. Refs #287, #288 and #289. Related to #290.",
    );
    assert(
      nums.join(",") === "286,287,288,289,290",
      `expected [286,287,288,289,290], got [${nums.join(",")}]`,
    );
  });

  // ── extractAcceptanceCriteria ─────────────────────────────────────────

  await test("extractAcceptanceCriteria extracts an ATX heading section", () => {
    const body = [
      "## Context",
      "Some context.",
      "",
      "## Acceptance criteria",
      "- [ ] First criterion",
      "- [ ] Second criterion",
      "",
      "## Dependencies",
      "Not part of AC.",
    ].join("\n");
    const [text, truncated] = extractAcceptanceCriteria(body);
    assert(!truncated, "should not truncate a short section");
    assert(
      text.includes("First criterion") && text.includes("Second criterion"),
      `expected both criteria in extracted text, got: ${text}`,
    );
    assert(!text.includes("Dependencies"), "should stop at the next heading");
    assert(
      !text.includes("Not part of AC"),
      "should not include later content",
    );
  });

  await test("extractAcceptanceCriteria recognizes a bold heading too", () => {
    const body = [
      "**Acceptance Criteria**",
      "- [ ] Only item",
      "",
      "## Next",
    ].join("\n");
    const [text] = extractAcceptanceCriteria(body);
    assert(text.includes("Only item"), `expected "Only item", got: ${text}`);
  });

  await test("extractAcceptanceCriteria returns a sentinel when no section exists", () => {
    const [text, truncated] = extractAcceptanceCriteria(
      "## Context\nNo AC here.",
    );
    assert(text === "(none extracted)", `expected sentinel, got: ${text}`);
    assert(!truncated, "sentinel case should not report truncation");
  });

  await test("extractAcceptanceCriteria handles an empty/missing body", () => {
    const [text, truncated] = extractAcceptanceCriteria("");
    assert(text === "(none extracted)", `expected sentinel, got: ${text}`);
    assert(!truncated, "empty body should not report truncation");
  });

  await test("extractAcceptanceCriteria keeps wrapped/continuation and nested bullet lines", () => {
    const body = [
      "## Acceptance criteria",
      "- First item that wraps across",
      "  a second physical line",
      "  - a nested sub-bullet",
      "## Next heading",
    ].join("\n");
    const [text] = extractAcceptanceCriteria(body);
    assert(
      text.includes("a second physical line"),
      "should keep wrapped lines",
    );
    assert(text.includes("a nested sub-bullet"), "should keep nested bullets");
  });

  // ── parseVerdict ──────────────────────────────────────────────────────

  await test("parseVerdict recognizes VERDICT: PASS", () => {
    const verdict = parseVerdict("## Findings\nNone\n\nVERDICT: PASS");
    assert(verdict === "PASS", `expected PASS, got ${verdict}`);
  });

  await test("parseVerdict recognizes VERDICT: BLOCK", () => {
    const verdict = parseVerdict(
      "## Findings\n- [blocker] x\n\nVERDICT: BLOCK",
    );
    assert(verdict === "BLOCK", `expected BLOCK, got ${verdict}`);
  });

  await test("parseVerdict is case-insensitive", () => {
    const verdict = parseVerdict("verdict: pass");
    assert(verdict === "PASS", `expected PASS, got ${verdict}`);
  });

  await test("parseVerdict defaults to BLOCK on an ambiguous response (fail closed)", () => {
    const verdict = parseVerdict("I am not sure what to say here.");
    assert(verdict === "BLOCK", `expected BLOCK default, got ${verdict}`);
  });

  // ── buildDiffFromFiles ────────────────────────────────────────────────

  await test("buildDiffFromFiles includes real files and skips generated ones", () => {
    const diff = buildDiffFromFiles([
      { filename: "services/payment.service.ts", patch: "@@ -1 +1 @@\n-a\n+b" },
      { filename: "package-lock.json", patch: "@@ -1 +1 @@\n-x\n+y" },
      { filename: ".next/cache/foo.json", patch: "@@ -1 +1 @@\n-x\n+y" },
    ]);
    assert(
      diff.includes("services/payment.service.ts"),
      "should include the real source file's diff",
    );
    assert(
      !diff.includes("package-lock.json"),
      "should exclude the lockfile diff",
    );
    assert(
      !diff.includes(".next/cache/foo.json"),
      "should exclude the build-output diff",
    );
  });

  await test("buildDiffFromFiles skips files without a patch (binary/too large)", () => {
    const diff = buildDiffFromFiles([
      { filename: "public/logo.png", patch: undefined },
    ]);
    assert(diff === "", `expected empty diff, got: ${diff}`);
  });

  // ── buildReviewPacket (diff truncation integration) ───────────────────

  await test("buildReviewPacket truncates the diff section at the given cap", () => {
    const bigPatch = "+line\n".repeat(1000); // 6000 chars
    const packet = buildReviewPacket({
      prMeta: {
        number: 1,
        title: "t",
        body: "Closes #1",
        user: {},
        base: {},
        head: {},
      },
      changedFiles: [{ filename: "a.ts", patch: bigPatch, status: "modified" }],
      linkedIssues: [],
      policySummary: "(policy)",
      diffMaxChars: 50,
    });
    assert(
      packet.includes("(diff truncated)"),
      "packet should note the diff was truncated",
    );
  });

  await test("buildReviewPacket flags an empty PR body as a policy violation", () => {
    const packet = buildReviewPacket({
      prMeta: { number: 1, title: "t", body: "", user: {}, base: {}, head: {} },
      changedFiles: [],
      linkedIssues: [],
      policySummary: "(policy)",
      diffMaxChars: 100,
    });
    assert(
      packet.includes("PR body is empty"),
      "packet should flag an empty PR body",
    );
  });

  // ── findExistingCommentId (in-place comment update) ───────────────────

  await test("findExistingCommentId finds a comment carrying the marker", () => {
    const comments = [
      { id: 1, body: "unrelated comment" },
      { id: 2, body: `${COMMENT_MARKER}\n## AI Code Review (DeepSeek)` },
    ];
    const id = findExistingCommentId(comments);
    assert(id === 2, `expected comment id 2, got ${id}`);
  });

  await test("findExistingCommentId returns null when no comment carries the marker", () => {
    const comments = [{ id: 1, body: "unrelated comment" }];
    const id = findExistingCommentId(comments);
    assert(id === null, `expected null, got ${id}`);
  });

  // ── callDeepSeek ──────────────────────────────────────────────────────
  //
  // callDeepSeek's injectable fetchFn is typed as the real global `fetch`
  // (its default value), but these mocks only need the subset of `Response`
  // the implementation actually reads (`ok`, `status`, `json`/`text`) — cast
  // through `unknown` rather than stub the rest of the `Response` interface.

  function fakeOkResponse(content: string) {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content } }],
        usage: {},
      }),
    } as unknown as Response;
  }

  function fakeErrorResponse(status: number, body: string) {
    return { ok: false, status, text: async () => body } as unknown as Response;
  }

  function fakeFetch(impl: () => Promise<Response>): typeof fetch {
    return impl as unknown as typeof fetch;
  }

  await test("callDeepSeek returns the model content on a successful call", async () => {
    let calls = 0;
    const text = await callDeepSeek(
      {
        baseUrl: "https://api.deepseek.com",
        apiKey: "key",
        model: "deepseek-chat",
        systemPrompt: "sys",
        userContent: "user",
      },
      {
        sleepFn: async () => {},
        fetchFn: fakeFetch(async () => {
          calls++;
          return fakeOkResponse("VERDICT: PASS");
        }),
      },
    );
    assert(text === "VERDICT: PASS", `expected model content, got ${text}`);
    assert(calls === 1, `expected exactly one call, got ${calls}`);
  });

  await test("callDeepSeek retries a transient 503 and then succeeds", async () => {
    let calls = 0;
    const text = await callDeepSeek(
      {
        baseUrl: "https://api.deepseek.com",
        apiKey: "key",
        model: "deepseek-chat",
        systemPrompt: "sys",
        userContent: "user",
      },
      {
        sleepFn: async () => {},
        fetchFn: fakeFetch(async () => {
          calls++;
          if (calls < 2) return fakeErrorResponse(503, "service unavailable");
          return fakeOkResponse("VERDICT: PASS");
        }),
      },
    );
    assert(
      text === "VERDICT: PASS",
      `expected success after retry, got ${text}`,
    );
    assert(calls === 2, `expected exactly two calls, got ${calls}`);
  });

  await test("callDeepSeek throws DeepSeekUnavailableError after exhausting retries", async () => {
    let calls = 0;
    let threw: unknown = null;
    try {
      await callDeepSeek(
        {
          baseUrl: "https://api.deepseek.com",
          apiKey: "key",
          model: "deepseek-chat",
          systemPrompt: "sys",
          userContent: "user",
        },
        {
          sleepFn: async () => {},
          fetchFn: fakeFetch(async () => {
            calls++;
            return fakeErrorResponse(500, "still down");
          }),
        },
      );
    } catch (err) {
      threw = err;
    }
    assert(
      threw instanceof DeepSeekUnavailableError,
      `expected DeepSeekUnavailableError, got ${threw}`,
    );
    assert(calls === 3, `expected all 3 attempts used, got ${calls}`);
  });

  await test("callDeepSeek throws DeepSeekContextLengthError on a 400 context-length rejection without retrying", async () => {
    let calls = 0;
    let threw: unknown = null;
    try {
      await callDeepSeek(
        {
          baseUrl: "https://api.deepseek.com",
          apiKey: "key",
          model: "deepseek-chat",
          systemPrompt: "sys",
          userContent: "user",
        },
        {
          sleepFn: async () => {},
          fetchFn: fakeFetch(async () => {
            calls++;
            return fakeErrorResponse(
              400,
              "This model's maximum context length is 65536 tokens.",
            );
          }),
        },
      );
    } catch (err) {
      threw = err;
    }
    assert(
      threw instanceof DeepSeekContextLengthError,
      `expected DeepSeekContextLengthError, got ${threw}`,
    );
    assert(calls === 1, `expected no internal retry, got ${calls} calls`);
  });

  await test("callDeepSeek does not misclassify an unrelated 400 as a context-length error", async () => {
    let threw: unknown = null;
    try {
      await callDeepSeek(
        {
          baseUrl: "https://api.deepseek.com",
          apiKey: "key",
          model: "deepseek-chat",
          systemPrompt: "sys",
          userContent: "user",
        },
        {
          sleepFn: async () => {},
          fetchFn: fakeFetch(async () =>
            fakeErrorResponse(400, "invalid api key"),
          ),
        },
      );
    } catch (err) {
      threw = err;
    }
    assert(
      !(threw instanceof DeepSeekContextLengthError),
      "an unrelated 400 should not be treated as a context-length error",
    );
    assert(threw instanceof Error, `expected a plain Error, got ${threw}`);
  });

  await test("buildReviewPacket honors the fallback diff cap used on a context-length retry", () => {
    const bigPatch = "+line\n".repeat(1000);
    const packet = buildReviewPacket({
      prMeta: {
        number: 1,
        title: "t",
        body: "Closes #1",
        user: {},
        base: {},
        head: {},
      },
      changedFiles: [{ filename: "a.ts", patch: bigPatch, status: "modified" }],
      linkedIssues: [],
      policySummary: "(policy)",
      diffMaxChars: DIFF_FALLBACK_MAX_CHARS,
    });
    assert(
      packet.includes("+line"),
      "a 6000-char patch should fit well within the 80_000-char fallback cap",
    );
    assert(
      !packet.includes("(diff truncated)"),
      "should not truncate when the diff is smaller than the fallback cap",
    );
  });

  // ── Summary ───────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unexpected test runner error:", err);
  process.exit(1);
});
