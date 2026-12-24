/**
 * Component tests for MarkdownContent
 *
 * Covers #96: markdown rendering with sanitization, supporting bold, italic,
 * lists, links, headings, and horizontal rules, while preventing XSS via HTML sanitization.
 */

import { render, screen } from "@testing-library/react";
import { MarkdownContent } from "./markdown-content";

describe("MarkdownContent", () => {
  describe("supported markdown elements", () => {
    it("renders bold text correctly", () => {
      render(<MarkdownContent content="This is **bold** text" />);
      const bold = screen
        .getByTestId("markdown-content")
        .querySelector("strong");
      expect(bold).toBeInTheDocument();
      expect(bold).toHaveTextContent("bold");
    });

    it("renders italic text correctly", () => {
      render(<MarkdownContent content="This is *italic* text" />);
      const italic = screen.getByTestId("markdown-content").querySelector("em");
      expect(italic).toBeInTheDocument();
      expect(italic).toHaveTextContent("italic");
    });

    it("renders unordered lists correctly", () => {
      const markdown = `- Item 1
- Item 2
- Item 3`;
      render(<MarkdownContent content={markdown} />);
      const ul = screen.getByTestId("markdown-content").querySelector("ul");
      const items = screen
        .getByTestId("markdown-content")
        .querySelectorAll("li");
      expect(ul).toBeInTheDocument();
      expect(items).toHaveLength(3);
      expect(items[0]).toHaveTextContent("Item 1");
    });

    it("renders ordered lists correctly", () => {
      const markdown = `1. First
2. Second
3. Third`;
      render(<MarkdownContent content={markdown} />);
      const ol = screen.getByTestId("markdown-content").querySelector("ol");
      const items = screen
        .getByTestId("markdown-content")
        .querySelectorAll("li");
      expect(ol).toBeInTheDocument();
      expect(items).toHaveLength(3);
    });

    it("renders links with target and rel attributes", () => {
      render(
        <MarkdownContent content="Check [this link](https://example.com)" />,
      );
      const link = screen.getByRole("link", { name: "this link" });
      expect(link).toHaveAttribute("href", "https://example.com");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });

    it("renders h2 headings correctly", () => {
      render(<MarkdownContent content="## Heading 2" />);
      const heading = screen.getByRole("heading", { level: 2 });
      expect(heading).toBeInTheDocument();
      expect(heading).toHaveTextContent("Heading 2");
    });

    it("renders h3 headings correctly", () => {
      render(<MarkdownContent content="### Heading 3" />);
      const heading = screen.getByRole("heading", { level: 3 });
      expect(heading).toBeInTheDocument();
      expect(heading).toHaveTextContent("Heading 3");
    });

    it("renders horizontal rules correctly", () => {
      render(<MarkdownContent content="Text\n\n---\n\nMore text" />);
      const hr = screen.getByTestId("markdown-content").querySelector("hr");
      expect(hr).toBeInTheDocument();
    });
  });

  describe("sanitization (XSS prevention)", () => {
    it("sanitizes script tags and renders text safely", () => {
      const maliciousContent =
        'Normal text <script>alert("XSS")</script> after script';
      render(<MarkdownContent content={maliciousContent} />);
      const container = screen.getByTestId("markdown-content");
      // Script tag should be removed by sanitization
      expect(container.querySelector("script")).not.toBeInTheDocument();
      // Text content should still be present
      expect(container).toHaveTextContent("Normal text");
      expect(container).toHaveTextContent("after script");
    });

    it("strips onclick and other dangerous attributes from HTML", () => {
      const dangerousContent =
        '<a href="https://example.com" onclick="alert(\'XSS\')">click me</a>';
      render(<MarkdownContent content={dangerousContent} />);
      const link = screen.getByRole("link", { name: "click me" });
      // onclick attribute should be stripped by sanitization
      expect(link).not.toHaveAttribute("onclick");
      expect(link).toHaveAttribute("href", "https://example.com");
    });

    it("sanitizes img tags with javascript: protocol", () => {
      const maliciousContent = '![x](javascript:alert(1))';
      render(<MarkdownContent content={maliciousContent} />);
      const container = screen.getByTestId("markdown-content");
      // Image tags should not be rendered (not in whitelist)
      expect(container.querySelector("img")).not.toBeInTheDocument();
    });

    it("does not render raw HTML script injection attempts", () => {
      const rawHtmlContent =
        '<div onclick="alert(1)"><strong>text</strong></div>';
      render(<MarkdownContent content={rawHtmlContent} />);
      const container = screen.getByTestId("markdown-content");
      // Raw div with onclick should be stripped
      const divs = container.querySelectorAll("div[onclick]");
      expect(divs).toHaveLength(0);
    });
  });

  describe("disallowed elements (not supported in V1)", () => {
    it("does not render images", () => {
      render(<MarkdownContent content="![alt text](https://example.com/img.png)" />);
      const container = screen.getByTestId("markdown-content");
      expect(container.querySelector("img")).not.toBeInTheDocument();
    });

    it("does not render code blocks", () => {
      const markdown = `\`\`\`javascript
console.log('test');
\`\`\``;
      render(<MarkdownContent content={markdown} />);
      const container = screen.getByTestId("markdown-content");
      expect(container.querySelector("code")).not.toBeInTheDocument();
      expect(container.querySelector("pre")).not.toBeInTheDocument();
    });

    it("does not render tables", () => {
      const markdown = `| Header 1 | Header 2 |
| -------- | -------- |
| Cell 1   | Cell 2   |`;
      render(<MarkdownContent content={markdown} />);
      const container = screen.getByTestId("markdown-content");
      expect(container.querySelector("table")).not.toBeInTheDocument();
    });
  });

  describe("edge cases", () => {
    it("renders empty content without errors", () => {
      render(<MarkdownContent content="" />);
      const container = screen.getByTestId("markdown-content");
      expect(container).toBeInTheDocument();
    });

    it("renders malformed markdown gracefully", () => {
      const malformed =
        "**unclosed bold\n* list without proper\n### heading without space";
      render(<MarkdownContent content={malformed} />);
      const container = screen.getByTestId("markdown-content");
      expect(container).toBeInTheDocument();
      expect(container).toHaveTextContent("unclosed bold");
    });

    it("applies custom className along with prose classes", () => {
      render(
        <MarkdownContent content="Test content" className="custom-class" />,
      );
      const container = screen.getByTestId("markdown-content");
      expect(container).toHaveClass("custom-class");
      expect(container).toHaveClass("prose");
      expect(container).toHaveClass("prose-sm");
    });

    it("renders combined markdown formatting correctly", () => {
      const markdown = `## Section

**Bold** and *italic* text with a [link](https://example.com).

- Bullet point 1
- Bullet point 2

1. Numbered item
2. Another item`;
      render(<MarkdownContent content={markdown} />);
      const container = screen.getByTestId("markdown-content");
      expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
      expect(screen.getByRole("link")).toBeInTheDocument();
      expect(container.querySelectorAll("li")).toHaveLength(4);
    });
  });
});
