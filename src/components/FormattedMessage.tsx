"use client";

import React from "react";

interface FormattedMessageProps {
  content: string;
}

const HAS_LEADING_EMOJI = /^[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u;

function decorateHeading(text: string): string {
  const trimmed = text.trim();
  if (HAS_LEADING_EMOJI.test(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  if (/(nutrition|calorie|kcal|macro|protein|carb|fuel)/.test(lower)) {
    return `⚡ ${trimmed}`;
  }
  if (/(ingredient|grocery|pantry|cart)/.test(lower)) {
    return `🧺 ${trimmed}`;
  }
  if (/(step|method|instruction|prepare|cook)/.test(lower)) {
    return `👨‍🍳 ${trimmed}`;
  }
  if (/(menu|dish|option|pick|recommend|restaurant)/.test(lower)) {
    return `🍽️ ${trimmed}`;
  }
  if (/(order|confirm|deliver|summary|total)/.test(lower)) {
    return `✅ ${trimmed}`;
  }
  if (/(tip|note|health|comfort)/.test(lower)) {
    return `💡 ${trimmed}`;
  }
  return `✨ ${trimmed}`;
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.length > 4 && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#1C1917]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.length > 2 && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-[#EBE5DC]/80 px-1.5 py-0.5 font-mono text-[10px] text-[#9A3412]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Structured, expressive formatter for Genie chat replies with crisp visual
 * hierarchy, scannable lists, and tasteful contextual emojis.
 */
export function FormattedMessage({ content }: FormattedMessageProps) {
  const cleaned = (content ?? "")
    .replace(/<\/?untrusted_data>/gi, "")
    .replace(/<\/?restaurant_data>/gi, "")
    .trim();

  if (!cleaned) return null;

  const lines = cleaned.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; text: string }> = [];

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`list-${keyBase}`}
        className={`my-1.5 space-y-1.5 rounded-xl border border-[#1C1917]/[0.06] bg-white/75 px-3.5 py-2.5 text-[12px] leading-relaxed ${
          isOrdered ? "list-decimal pl-7" : "list-none"
        }`}
      >
        {listItems.map((it, i) => (
          <li key={i} className={isOrdered ? "pl-1" : "flex items-start gap-2"}>
            {!isOrdered && (
              <span
                aria-hidden="true"
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#EA580C]"
              />
            )}
            <span className="min-w-0 flex-1">{renderInline(it.text)}</span>
          </li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line || line === "***" || line === "---") {
      flushList(idx);
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    const numMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (numMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: true, text: numMatch[1] });
      return;
    }

    flushList(idx);

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const decorated = decorateHeading(headingMatch[1].replace(/\*\*/g, ""));
      blocks.push(
        <p
          key={`h-${idx}`}
          className="mt-2 border-b border-[#1C1917]/[0.07] pb-1 text-[12.5px] font-bold tracking-tight text-[#1C1917]"
        >
          {decorated}
        </p>,
      );
      return;
    }

    // Add a warm opening emoji on the first conversational paragraph if none is present
    const displayLine =
      blocks.length === 0 && !HAS_LEADING_EMOJI.test(line)
        ? `✨ ${line}`
        : line;

    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed text-[#292524]">
        {renderInline(displayLine)}
      </p>,
    );
  });

  flushList(lines.length);

  return <div className="space-y-1.5 text-[12px] text-[#292524]">{blocks}</div>;
}
