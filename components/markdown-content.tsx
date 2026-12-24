"use client";

import ReactMarkdown from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

interface MarkdownContentProps {
  /**
   * Markdown content to render
   */
  content: string;
  /**
   * Optional className for styling
   */
  className?: string;
}

/**
 * Sanitization schema for allowed HTML elements
 * Whitelists only safe elements: bold, italic, lists, links, h2/h3, horizontal rules
 */
export const sanitizationSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    a: ["href", "title"],
  },
  tagNames: [
    "strong",
    "em",
    "b",
    "i",
    "ul",
    "ol",
    "li",
    "a",
    "h2",
    "h3",
    "hr",
    "br",
    "p",
  ],
};

/**
 * MarkdownContent component
 * Renders markdown with sanitization to prevent XSS attacks
 * Supports: bold, italic, lists, links, headings (h2/h3), horizontal rules
 * Applies Tailwind prose typography classes for consistent styling
 */
export function MarkdownContent({ content, className }: MarkdownContentProps) {
  return (
    <div
      className={cn("prose prose-sm max-w-none", className)}
      data-testid="markdown-content"
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSanitize, sanitizationSchema]]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              {children}
            </a>
          ),
        }}
      >
        {content || ""}
      </ReactMarkdown>
    </div>
  );
}
