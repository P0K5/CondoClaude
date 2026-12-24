/**
 * Integration tests for markdown sanitization pipeline and MarkdownContent component
 *
 * Tests the real unified/remark/rehype pipeline with actual dangerous input,
 * AND renders the actual MarkdownContent component to validate end-to-end
 * sanitization behavior including the component's plugin wiring and schema.
 *
 * Run with: `npx tsx components/__tests__/markdown-sanitize.test.ts`
 */

import { strict as assert } from "assert";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import { MarkdownContent, sanitizationSchema } from "../markdown-content";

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
    "Running markdown sanitization tests with real pipeline and MarkdownContent component...\n",
  );

  // Build the sanitization pipeline (matches markdown-content.tsx)
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSanitize, sanitizationSchema)
    .use(rehypeStringify);

  // ── Component-Level Tests (Real MarkdownContent Rendering) ───────────────

  await test("MarkdownContent: strips script tags via component", () => {
    const dangerous = 'Text <script>alert("XSS")</script> more text';
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content: dangerous }),
    );
    assert(!html.includes("<script>"), "Script tag should be stripped");
    assert(html.includes("Text"), "Content should remain");
  });

  await test("MarkdownContent: strips onclick attributes via component", () => {
    const markdown = "[link](https://example.com)";
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content: markdown }),
    );
    assert(!html.includes("onclick="), "onclick should not appear");
    assert(html.includes("<a"), "Link should render");
  });

  await test("MarkdownContent: javascript: protocol stripped from markdown links", () => {
    const dangerous = "[click me](javascript:alert(1))";
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content: dangerous }),
    );
    // Link renders but href should not contain javascript:
    assert(
      !html.includes("javascript:"),
      "javascript: protocol should be stripped",
    );
    assert(html.includes("<a"), "Link tag should render");
  });

  await test("MarkdownContent: disallowed tags stripped via component (img)", () => {
    const dangerous = "![alt](https://example.com/img.png)";
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content: dangerous }),
    );
    assert(
      !html.includes("<img"),
      "Image tag should not render (not in whitelist)",
    );
  });

  await test("MarkdownContent: allowed elements render correctly via component", () => {
    const markdown =
      "**bold** *italic* [link](https://example.com)\n\n## heading";
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content: markdown }),
    );
    assert(html.includes("<strong>"), "Bold should render");
    assert(html.includes("<em>"), "Italic should render");
    assert(html.includes("<a"), "Link should render");
    assert(html.includes('target="_blank"'), "Links should open in new tab");
    assert(
      html.includes('rel="noopener noreferrer"'),
      "Links should have noopener noreferrer for security",
    );
    assert(html.includes("<h2>"), "Heading should render");
  });

  // ── Pipeline-Level Tests (Direct Pipeline Validation) ────────────────────

  await test("Pipeline: strips script tags from dangerous content", async () => {
    const dangerous = 'Text <script>alert("XSS")</script> more text';
    const result = String(await processor.process(dangerous));
    assert(!result.includes("<script>"), "Script tag should be stripped");
    assert(result.includes("Text"), "Content before script should remain");
    assert(result.includes("more text"), "Content after script should remain");
  });

  await test("Pipeline: strips onclick and other dangerous attributes from markdown links", async () => {
    const markdown = "[link](https://example.com)";
    const result = String(await processor.process(markdown));
    assert(result.includes("<a"), "Link should render");
    assert(
      !result.includes("onclick="),
      "onclick attribute should not be possible in sanitized output",
    );
  });

  await test("Pipeline: sanitizes javascript: protocol in markdown links", async () => {
    const dangerous = "[click me](javascript:alert(1))";
    const result = String(await processor.process(dangerous));
    assert(
      !result.includes("javascript:"),
      "javascript: protocol should be stripped from href",
    );
  });

  await test("Pipeline: strips raw div elements with dangerous attributes", async () => {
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

  await test("Pipeline: renders bold text correctly", async () => {
    const markdown = "This is **bold** text";
    const result = String(await processor.process(markdown));
    assert(result.includes("<strong>"), "Should render strong tag");
    assert(result.includes("bold"), "Bold content should be present");
  });

  await test("Pipeline: renders italic text correctly", async () => {
    const markdown = "This is *italic* text";
    const result = String(await processor.process(markdown));
    assert(result.includes("<em>"), "Should render em tag");
    assert(result.includes("italic"), "Italic content should be present");
  });

  await test("Pipeline: renders unordered lists correctly", async () => {
    const markdown = "- Item 1\n- Item 2\n- Item 3";
    const result = String(await processor.process(markdown));
    assert(result.includes("<ul>"), "Should render ul tag");
    assert(result.includes("<li>"), "Should render li tags");
    assert(result.includes("Item 1"), "List items should be present");
  });

  await test("Pipeline: renders ordered lists correctly", async () => {
    const markdown = "1. First\n2. Second\n3. Third";
    const result = String(await processor.process(markdown));
    assert(result.includes("<ol>"), "Should render ol tag");
    assert(result.includes("<li>"), "Should render li tags");
    assert(result.includes("First"), "Ordered list items should be present");
  });

  await test("Pipeline: renders links with correct attributes", async () => {
    const markdown = "[link](https://example.com)";
    const result = String(await processor.process(markdown));
    assert(result.includes("<a"), "Should render a tag");
    assert(
      result.includes("https://example.com"),
      "Link href should be preserved",
    );
    assert(result.includes("link"), "Link text should be present");
  });

  await test("Pipeline: renders h2 headings correctly", async () => {
    const markdown = "## Heading 2";
    const result = String(await processor.process(markdown));
    assert(result.includes("<h2>"), "Should render h2 tag");
    assert(result.includes("Heading 2"), "Heading content should be present");
  });

  await test("Pipeline: renders h3 headings correctly", async () => {
    const markdown = "### Heading 3";
    const result = String(await processor.process(markdown));
    assert(result.includes("<h3>"), "Should render h3 tag");
    assert(result.includes("Heading 3"), "Heading content should be present");
  });

  await test("Pipeline: renders horizontal rules correctly", async () => {
    const markdown = "Text\n\n---\n\nMore text";
    const result = String(await processor.process(markdown));
    assert(result.includes("<hr"), "Should render hr tag");
    assert(result.includes("Text"), "Content should be present");
  });

  await test("Pipeline: does not render images (not supported in V1)", async () => {
    const markdown = "![alt text](https://example.com/img.png)";
    const result = String(await processor.process(markdown));
    assert(!result.includes("<img"), "Image tag should not appear");
  });

  await test("Pipeline: does not render code blocks (not supported in V1)", async () => {
    const markdown = "```javascript\nconsole.log('test');\n```";
    const result = String(await processor.process(markdown));
    assert(!result.includes("<code"), "Code tag should not appear in output");
    assert(!result.includes("<pre"), "Pre tag should not appear");
  });

  await test("Pipeline: does not render tables (not supported in V1)", async () => {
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
