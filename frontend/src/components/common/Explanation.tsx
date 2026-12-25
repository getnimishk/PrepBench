// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box, Link, Typography } from '@mui/material';
import { MONO_STACK, NARROW_QUERY } from '../../theme/tokens';

/**
 * Question explanations, rendered rather than printed.
 *
 * Every one of the 709 explanations in the bank is written in Markdown --
 * bold lead-ins and a bulleted "why the other options are wrong" list -- and
 * every surface displayed it raw, so the most carefully written text in the
 * product read as `**Why the incorrect options are wrong:**`. That is the
 * paragraph review exists to deliver.
 *
 * This handles the four constructs the bank actually contains, plus https links
 * (the study guides cite their sources), and nothing else. A study-guide chapter
 * (`guide`) also gets `### ` subheadings, `> ` quotes and *italic*, which the
 * Kafka guide's v3 is written with; the bank never sees them. It builds React elements rather than HTML, so a question imported
 * from somewhere untrusted cannot inject markup; and it is fifteen lines
 * rather than a dependency, because the alternative is shipping a general
 * Markdown engine to render bold text.
 */

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g;
/** As INLINE, plus *italic*: one asterisk each side, hugging the text, never part of `**`. */
const INLINE_GUIDE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^)\s]+\)|(?<![*\w])\*[^*\s](?:[^*]*[^*\s])?\*(?![*\w]))/g;
const LINK = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/;

/** Bold and code spans, and https links, within a line (and *italic* in a guide). */
const inline = (text: string, guide = false): React.ReactNode[] =>
  text.split(guide ? INLINE_GUIDE : INLINE).filter(Boolean).map((part, i) => {
    const link = part.match(LINK);
    if (link) {
      // Only https targets are matched, so a guide can cite its sources but never smuggle in
      // a javascript: or data: URL.
      return (
        <Link key={i} href={link[2]} target="_blank" rel="noopener noreferrer">
          {link[1]}
        </Link>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      // In a guide, a bold command or setting keeps its code look instead of showing its backticks.
      return <strong key={i}>{guide ? inline(part.slice(2, -2)) : part.slice(2, -2)}</strong>;
    }
    if (guide && part.length > 2 && part.startsWith('*') && part.endsWith('*')) {
      // Code and bold inside an italic phrase still draw (one level: no italic within italic).
      return <em key={i}>{inline(part.slice(1, -1))}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <Box
          key={i}
          component="code"
          sx={{ fontFamily: 'monospace', fontSize: '0.9em', bgcolor: 'action.hover', px: 0.5, borderRadius: 0.5 }}
        >
          {part.slice(1, -1)}
        </Box>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });

/** One line of inline Markdown (a guide's table cell): bold, code, https links and *italic*. */
export const InlineMarkdown: React.FC<{ text: string }> = ({ text }) => <>{inline(text, true)}</>;

export const Explanation: React.FC<{
  text: string;
  variant?: 'body1' | 'body2';
  /** A study-guide chapter block: also draw `### ` as an h3 (the block's own heading is an h2), `> ` quotes and *italic*. */
  guide?: boolean;
}> = ({ text, variant = 'body2', guide = false }) => {
  const lines = text.split('\n');
  // A fenced block (three backticks) is kept as one code example; everything else is read line by line.
  const items: ({ code: string[] } | { raw: string })[] = [];
  for (let k = 0; k < lines.length; k += 1) {
    if (lines[k].trimStart().startsWith('```')) {
      const code: string[] = [];
      k += 1;
      while (k < lines.length && !lines[k].trimStart().startsWith('```')) {
        code.push(lines[k]);
        k += 1;
      }
      items.push({ code });
    } else {
      items.push({ raw: lines[k] });
    }
  }

  return (
    <Box>
      {items.map((item, i) => {
        if ('code' in item) {
          return (
            <Box
              key={i}
              component="pre"
              // Focusable so a wide example scrolls by keyboard. A group, not a region: a chapter
              // can hold several examples, and same-named regions are duplicate landmarks.
              tabIndex={0}
              role="group"
              aria-label="Code example"
              sx={{
                m: 0,
                my: 1,
                p: 1.5,
                overflowX: 'auto',
                maxWidth: '100%',
                bgcolor: 'pb.surface2',
                border: 1,
                borderColor: 'divider',
                borderRadius: 1,
                fontFamily: MONO_STACK,
                fontSize: (t) => t.typography.pxToRem(12.5),
                lineHeight: 1.5,
                '&:focus-visible': { outline: '2px solid', outlineColor: 'pb.accent' },
              }}
            >
              <code>{item.code.join('\n')}</code>
            </Box>
          );
        }
        const raw = item.raw;
        const line = raw.trimEnd();
        if (!line.trim()) return <Box key={i} sx={{ height: 10 }} />;

        // A line that is only `![alt](/assets/...)` is a figure. Only the app's own /assets
        // folder is accepted, so a guide cannot pull in an image from elsewhere.
        const image = line.match(/^!\[([^\]]*)\]\((\/assets\/[^)\s]+)\)$/);
        if (image) {
          return (
            // On a phone the figure keeps its natural size and scrolls sideways, so a wide diagram's labels stay readable.
            <Box
              key={i}
              component="figure"
              tabIndex={0}
              role="region"
              aria-label={image[1]}
              sx={{ m: 0, my: 1, overflowX: 'auto', maxWidth: '100%', '&:focus-visible': { outline: '2px solid', outlineColor: 'pb.accent' } }}
            >
              <Link href={image[2]} target="_blank" rel="noopener noreferrer" aria-label={`${image[1]} (opens full size)`} sx={{ display: 'block', width: 'fit-content', maxWidth: '100%', [NARROW_QUERY]: { maxWidth: 'none' } }}>
                <Box
                  component="img"
                  src={image[2]}
                  alt={image[1]}
                  sx={{ display: 'block', maxWidth: '100%', height: 'auto', border: 1, borderColor: 'divider', borderRadius: 1, [NARROW_QUERY]: { maxWidth: 'none' } }}
                />
              </Link>
            </Box>
          );
        }

        if (guide) {
          const subheading = line.match(/^###\s+(.*)$/);
          if (subheading) {
            return (
              <Typography
                key={i}
                variant="h6"
                component="h3"
                sx={{ mt: 1.5, mb: 0.5, fontWeight: 700, fontSize: (t) => t.typography.pxToRem(15.5) }}
              >
                {inline(subheading[1], true)}
              </Typography>
            );
          }
          const quote = line.match(/^>\s?(.*)$/);
          if (quote) {
            return (
              <Box key={i} component="blockquote" sx={{ m: 0, my: 1, pl: 1.5, borderLeft: 3, borderColor: 'pb.accent' }}>
                <Typography variant={variant} sx={{ lineHeight: 1.7 }}>{inline(quote[1], true)}</Typography>
              </Box>
            );
          }
        }

        const bullet = line.match(/^\s*[-*]\s+(.*)$/);
        const numbered = line.match(/^\s*(\d+)\.\s+(.*)$/);

        if (bullet || numbered) {
          return (
            <Box key={i} sx={{ display: 'flex', alignItems: 'baseline', gap: 1, pl: 0.5, mt: 0.4 }}>
              {/* A real bullet, bold and at text colour: the old middle dot was tiny and faint. */}
              <Typography
                variant={variant}
                component="span"
                aria-hidden="true"
                sx={{
                  flexShrink: 0,
                  fontWeight: 700,
                  color: 'text.primary',
                  minWidth: numbered ? undefined : '0.9em',
                  lineHeight: 1,
                  ...(numbered ? {} : { fontSize: (t) => t.typography.pxToRem(22) }),
                }}
              >
                {numbered ? `${numbered[1]}.` : '•'}
              </Typography>
              <Typography variant={variant} sx={{ lineHeight: 1.65 }}>
                {inline(numbered ? numbered[2] : bullet![1], guide)}
              </Typography>
            </Box>
          );
        }

        return (
          <Typography key={i} variant={variant} sx={{ lineHeight: 1.7 }}>
            {inline(line, guide)}
          </Typography>
        );
      })}
    </Box>
  );
};
