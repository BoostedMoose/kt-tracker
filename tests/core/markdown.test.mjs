import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, stripMarkdown } from '../../app/src/core/markdown.js';
import { escapeHtml } from '../../app/src/core/util.js';

test('escapes HTML: texts are data', () => {
  const out = renderMarkdown('<script>alert("x")</script> & <img src=x onerror=alert(1)>');
  assert.ok(!out.includes('<script>'));
  assert.ok(!out.includes('<img'));
  assert.equal(out, '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &lt;img src=x onerror=alert(1)&gt;</p>');
  assert.equal(escapeHtml(`'"`), '&#39;&quot;');
});

test('bold, also around escaped content', () => {
  assert.equal(renderMarkdown('a **b** c'), '<p>a <strong>b</strong> c</p>');
  assert.equal(renderMarkdown('**<b>**'), '<p><strong>&lt;b&gt;</strong></p>');
  assert.equal(renderMarkdown('2 ** 3 and **x'), '<p>2 ** 3 and **x</p>');
});

test('line breaks and paragraphs', () => {
  assert.equal(renderMarkdown('one\ntwo'), '<p>one<br>two</p>');
  assert.equal(renderMarkdown('one\n\ntwo'), '<p>one</p><p>two</p>');
  assert.equal(renderMarkdown(''), '');
  assert.equal(renderMarkdown(null), '');
});

test('bullet and numbered lists', () => {
  assert.equal(renderMarkdown('Intro:\n- a\n- **b**\nOutro'), '<p>Intro:</p><ul><li>a</li><li><strong>b</strong></li></ul><p>Outro</p>');
  assert.equal(renderMarkdown('1. x\n2. y'), '<ol><li>x</li><li>y</li></ol>');
  assert.equal(renderMarkdown('3. x\n4. y'), '<ol start="3"><li>x</li><li>y</li></ol>');
  assert.equal(renderMarkdown('- a\n1. b'), '<ul><li>a</li></ul><ol><li>b</li></ol>');
});

test('stripMarkdown for search/previews', () => {
  assert.equal(stripMarkdown('**Wann:** x\n- a\n1. b'), 'Wann: x a b');
});
