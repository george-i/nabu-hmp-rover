import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ChatMarkdown, { MarkdownPreview } from '../src/ChatMarkdown.js';

const render = text => renderToStaticMarkup(createElement(ChatMarkdown, { text }));

test('chat messages render Markdown formatting, line breaks, code and GFM tables', () => {
  const html = render([
    '## Run notes', '', '**Passed** with *electric* power.', 'See `TRACE-12`.', '',
    '- Record the result', '', '> 1 km traveled.', '',
    '```js', 'const result = "<passed>";', '```', '',
    '| Planet | Result |', '| --- | --- |', '| Earth | ~~Failed~~ Passed |',
  ].join('\n'));
  assert.match(html, /<h2>Run notes<\/h2>/);
  assert.match(html, /<strong>Passed<\/strong> with <em>electric<\/em>/);
  assert.match(html, /<br\s*\/>\s*See <code>TRACE-12<\/code>/);
  assert.match(html, /<li>Record the result<\/li>/);
  assert.match(html, /<blockquote>/);
  assert.match(html, /<pre><code class="language-js">.*&lt;passed&gt;/);
  assert.match(html, /<div class="chat-markdown-table"><table>/);
  assert.match(html, /<del>Failed<\/del> Passed/);
});

test('chat renders safe links without enabling raw HTML, script links, or remote images', () => {
  const html = render([
    '[Guide](https://example.com/guide)', '[Unsafe](javascript:alert%281%29)',
    '![Rover sketch](https://example.com/tracker.png)', '',
    '<img src="https://example.com/raw.png" onerror="alert(1)">',
  ].join('\n'));
  assert.match(html, /href="https:\/\/example\.com\/guide"[^>]*rel="noopener noreferrer"/);
  assert.match(html, /<span>Unsafe<\/span>/);
  assert.match(html, /Rover sketch/);
  assert.doesNotMatch(html, /javascript:|<img|tracker\.png|raw\.png|onerror/);
});

test('collapsed research previews show Markdown as non-interactive plain text', () => {
  const text = '## Neptune findings\n\n**Result:** See [the trace](https://example.com/trace) for `thrusters`.';
  const html = renderToStaticMarkup(createElement(MarkdownPreview, { text }));
  assert.match(html, /^<span class="research-preview">Neptune findings\s+Result: See the trace for thrusters\.<\/span>$/);
});
