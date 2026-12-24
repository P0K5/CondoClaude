/**
 * Component tests for MarkdownContent
 *
 * Tests component wiring, props handling, and integration with react-markdown.
 * Real sanitization validation lives in components/__tests__/markdown-sanitize.test.ts
 * (which runs against the unmodified unified/remark/rehype pipeline via tsx).
 * This file uses a mock of react-markdown to verify component logic only.
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { MarkdownContent } from "./markdown-content";

// Mock react-markdown to focus on component integration, not sanitization
jest.mock("react-markdown", () => {
  return function DummyMarkdown({ children }: { children: string }) {
    return React.createElement("div", null, children);
  };
});

jest.mock("rehype-sanitize", () => ({
  __esModule: true,
  default: undefined,
  defaultSchema: {},
}));

jest.mock("remark-gfm", () => ({
  __esModule: true,
  default: () => {},
}));

describe("MarkdownContent", () => {
  it("renders with data-testid attribute", () => {
    render(<MarkdownContent content="Hello **world**" />);
    expect(screen.getByTestId("markdown-content")).toBeInTheDocument();
  });

  it("handles empty content without error", () => {
    render(<MarkdownContent content="" />);
    expect(screen.getByTestId("markdown-content")).toBeInTheDocument();
  });

  it("handles malformed markdown without error", () => {
    render(
      <MarkdownContent content="**unclosed bold\n* list without proper\n### heading" />,
    );
    expect(screen.getByTestId("markdown-content")).toBeInTheDocument();
  });

  it("applies prose typography classes", () => {
    render(<MarkdownContent content="Test" />);
    const container = screen.getByTestId("markdown-content");
    expect(container).toHaveClass("prose");
    expect(container).toHaveClass("prose-sm");
  });

  it("merges custom className with prose classes", () => {
    render(<MarkdownContent content="Test" className="custom-class" />);
    const container = screen.getByTestId("markdown-content");
    expect(container).toHaveClass("custom-class");
    expect(container).toHaveClass("prose");
    expect(container).toHaveClass("prose-sm");
  });

  it("forwards content to react-markdown", () => {
    render(<MarkdownContent content="Hello world" />);
    expect(screen.getByTestId("markdown-content")).toHaveTextContent(
      "Hello world",
    );
  });

  it("applies max-width constraint", () => {
    render(<MarkdownContent content="Test" />);
    const container = screen.getByTestId("markdown-content");
    expect(container).toHaveClass("max-w-none");
  });
});
