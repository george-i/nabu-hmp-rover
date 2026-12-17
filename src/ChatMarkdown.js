import { createElement, memo } from 'react';
import Markdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';

const remarkPlugins = [remarkGfm, remarkBreaks];
const previewElements = [];
const components = {
  a: ({ node, href, children, ...props }) => href
    ? createElement('a', { ...props, href, target: '_blank', rel: 'noopener noreferrer' }, children)
    : createElement('span', null, children),
  // Keep the description without fetching images supplied by chat messages.
  img: ({ alt }) => alt || null,
  table: ({ node, ...props }) => createElement('div', { className: 'chat-markdown-table' }, createElement('table', props)),
};

export default memo(function ChatMarkdown({ text }) {
  return createElement('div', { className: 'chat-markdown' },
    createElement(Markdown, { remarkPlugins, components, skipHtml: true }, text));
});

export const MarkdownPreview = memo(function MarkdownPreview({ text }) {
  return createElement('span', { className: 'research-preview' },
    createElement(Markdown, { remarkPlugins, allowedElements: previewElements, unwrapDisallowed: true, skipHtml: true }, text));
});
