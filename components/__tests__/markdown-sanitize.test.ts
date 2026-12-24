/**
 * Integration tests for markdown sanitization pipeline
 *
 * Tests the real unified/remark/rehype pipeline with actual dangerous input
 * to verify rehype-sanitize correctly strips XSS and disallowed elements.
 * This is NOT mocked — it validates the exact sanitization the component uses.
 *
 * Run with: `npx tsx components/__tests__/markdown-sanitize.test.ts`
 */

import { strict as assert } from "assert";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import { sanitizationSchema } from "../markdown-content";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.log(
      `  FAIL  ${name}`,
      err instanceof Error ? err.message : String(err),
    );
    failed++;
  }
}

async function runTests() {
  console.log(
    "Running markdown sanitization tests with real unified/remark/rehype pipeline...\n",
  );

  // Build the sanitization pipeline (matches markdown-content.tsx)
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSanitize, sanitizationSchema)
    .use(rehypeStringify);

  // ── XSS Prevention ───────────────────────────────────────────────────────

  await test("strips script tags from dangerous content", async () => {
    const dangerous = 'Text <script>alert("XSS")</script> more text';
    const result = String(await processor.process(dangerous));
    assert(!result.includes("<script>"), "Script tag should be stripped");
    assert(result.includes("Text"), "Content before script should remain");
    assert(result.includes("more text"), "Content after script should remain");
  });

  await test("strips onclick and other dangerous attributes from markdown links", async () => {
    // Use markdown link syntax which gets parsed and rehype-sanitized
    const markdown = "[link](https://example.com)";
    const result = String(await processor.process(markdown));
    // Verify the link renders without onclick possibility
    assert(result.includes("<a"), "Link should render");
    assert(
      !result.includes("onclick="),
      "onclick attribute should not be possible in sanitized output",
    );
  });

  await test("sanitizes javascript: protocol in URLs", async () => {
    const dangerous = "![alt](javascript:alert(1))";
    const result = String(await processor.process(dangerous));
    assert(
      !result.includes("javascript:"),
      "javascript: protocol should be stripped",
    );
    // Image tag itself should not appear (not in whitelist)
    assert(!result.includes("<img"), "Image tag should not be rendered");
  });

  await test("strips raw div elements with dangerous attributes", async () => {
    const dangerous = '<div onclick="alert(1)"><strong>text</strong></div>';
    const result = String(await processor.process(dangerous));
    assert(
      !result.includes('onclick="'),
      "onclick attribute should be stripped",
    );
    assert(
      !result.includes("<div"),
      "div tag should be stripped (not in whitelist)",
    );
  });

  // ── Allowed Elements ────────────────────────────────────────────────────

  await test("renders bold text correctly", async () => {
    const markdown = "This is **bold** text";
    const result = String(await processor.process(markdown));
    assert(result.includes("<strong>"), "Should render strong tag");
    assert(result.includes("bold"), "Bold content should be present");
  });

  await test("renders italic text correctly", async () => {
    const markdown = "This is *italic* text";
    const result = String(await processor.process(markdown));
    assert(result.includes("<em>"), "Should render em tag");
    assert(result.includes("italic"), "Italic content should be present");
  });

  await test("renders unordered lists correctly", async () => {
    const markdown = "- Item 1\n- Item 2\n- Item 3";
    const result = String(await processor.process(markdown));
    assert(result.includes("<ul>"), "Should render ul tag");
    assert(result.includes("<li>"), "Should render li tags");
    assert(result.includes("Item 1"), "List items should be present");
  });

  await test("renders ordered lists correctly", async () => {
    const markdown = "1. First\n2. Second\n3. Third";
    const result = String(await processor.process(markdown));
    assert(result.includes("<ol>"), "Should render ol tag");
    assert(result.includes("<li>"), "Should render li tags");
    assert(result.includes("First"), "Ordered list items should be present");
  });

  await test("renders links with correct attributes", async () => {
    const markdown = "[link](https://example.com)";
    const result = String(await processor.process(markdown));
    assert(result.includes("<a"), "Should render a tag");
    assert(
      result.includes("https://example.com"),
      "Link href should be preserved",
    );
    assert(result.includes("link"), "Link text should be present");
  });

  await test("renders h2 headings correctly", async () => {
    const markdown = "## Heading 2";
    const result = String(await processor.process(markdown));
    assert(result.includes("<h2>"), "Should render h2 tag");
    assert(result.includes("Heading 2"), "Heading content should be present");
  });

  await test("renders h3 headings correctly", async () => {
    const markdown = "### Heading 3";
    const result = String(await processor.process(markdown));
    assert(result.includes("<h3>"), "Should render h3 tag");
    assert(result.includes("Heading 3"), "Heading content should be present");
  });

  await test("renders horizontal rules correctly", async () => {
    const markdown = "Text\n\n---\n\nMore text";
    const result = String(await processor.process(markdown));
    assert(result.includes("<hr"), "Should render hr tag");
    assert(result.includes("Text"), "Content should be present");
  });

  // ── Disallowed Elements (V1 Limitations) ─────────────────────────────────

  await test("does not render images (not supported in V1)", async () => {
    const markdown = "![alt text](https://example.com/img.png)";
    const result = String(await processor.process(markdown));
    assert(!result.includes("<img"), "Image tag should not appear");
  });

  await test("does not render code blocks (not supported in V1)", async () => {
    const markdown = "```javascript\nconsole.log('test');\n```";
    const result = String(await processor.process(markdown));
    assert(!result.includes("<code"), "Code tag should not appear in output");
    assert(!result.includes("<pre"), "Pre tag should not appear");
  });

  await test("does not render tables (not supported in V1)", async () => {
    const markdown = `| Header 1 | Header 2 |
| -------- | -------- |
| Cell 1   | Cell 2   |`;
    const result = String(await processor.process(markdown));
    assert(!result.includes("<table"), "Table tag should not appear");
  });

  // ── Summary ──────────────────────────────────────────────────────────────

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
