import assert from 'node:assert/strict';
import test from 'node:test';
import { renderLLMMarkdown } from '../dist/index.js';

test('link and image URLs preserve named and numeric entities', () => {
  for (const ampersand of ['&', '&amp;', '&#38;', '&#x26;']) {
    const url = `https://example.com/?a=1${ampersand}b=2`;
    const escaped = ampersand === '&' ? url.replace('&', '&amp;') : url;
    assert.ok(renderLLMMarkdown(`[x](${url})`).includes(`href="${escaped}"`));
    assert.ok(renderLLMMarkdown(`![x](${url})`).includes(`src="${escaped}"`));
  }
});

test('image alt text preserves entities and escapes literal markup', () => {
  assert.ok(renderLLMMarkdown('![A & B &amp; C &#38; D &#x26; E &copy;](https://example.com/image)')
    .includes('alt="A &amp; B &amp; C &#38; D &#x26; E &copy;"'));
  assert.ok(renderLLMMarkdown('![<b> &quot; onerror=&quot;bad](https://example.com/image)')
    .includes('alt="&lt;b&gt; &quot; onerror=&quot;bad"'));
});

test('link and image titles preserve existing entities', () => {
  for (const prefix of ['', '!']) {
    const html = renderLLMMarkdown(`${prefix}[x](https://example.com/ "A &amp; B &quot; C &copy;")`);
    assert.ok(html.includes('title="A &amp; B &quot; C &copy;"'));
  }
});

test('nested entities retain one level of decoding', () => {
  const html = renderLLMMarkdown('![&amp;quot;](https://example.com/?a=1&amp;amp;b=2)');
  assert.ok(html.includes('src="https://example.com/?a=1&amp;amp;b=2"'));
  assert.ok(html.includes('alt="&amp;quot;"'));
});

test('unsafe URLs remain blocked with either link decoration setting', () => {
  for (const sanitizeLinks of [true, false]) {
    for (const url of ['javascript:alert', 'jav&#x61;script:alert', 'javascript&colon;alert', 'java&#9;script:alert', 'data:text/html,x']) {
      const options = { sanitizeLinks };
      assert.equal(renderLLMMarkdown(`[x](${url})`, options), '<p>x</p>\n');
      assert.equal(renderLLMMarkdown(`![A &amp; B](${url})`, options), '<p>A &amp; B</p>\n');
    }
  }
});
