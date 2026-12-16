// The small markdown reader used for engine answers. It builds a tree, never HTML, so nothing in an answer can inject markup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMarkdown } from "../public/views/markdown.js";

const text = (v) => ({ t: "text", v });

test("empty or missing input gives no blocks", () => {
  assert.deepEqual(parseMarkdown(""), []);
  assert.deepEqual(parseMarkdown(null), []);
  assert.deepEqual(parseMarkdown(undefined), []);
});

test("every non-blank line is its own paragraph, as in the report template", () => {
  const blocks = parseMarkdown("First line\nsecond line\n\nNext paragraph");
  assert.deepEqual(blocks, [
    { type: "p", inline: [text("First line")] },
    { type: "p", inline: [text("second line")] },
    { type: "p", inline: [text("Next paragraph")] },
  ]);
});

test("a pipe table becomes a table block with a header row and body rows", () => {
  const blocks = parseMarkdown("| Plan | Price |\n| --- | :---: |\n| Basic | **$9** |\n| Pro | $19 |\nAfter");
  assert.deepEqual(blocks, [
    { type: "table", head: [[text("Plan")], [text("Price")]], rows: [[[text("Basic")], [{ t: "b", v: "$9" }]], [[text("Pro")], [text("$19")]]] },
    { type: "p", inline: [text("After")] },
  ]);
});

test("pipe lines without a separator row stay as preformatted text", () => {
  assert.deepEqual(parseMarkdown("| just | text |"), [{ type: "code", text: "| just | text |" }]);
});

test("<visual_element> tags the engines add are dropped", () => {
  assert.deepEqual(parseMarkdown('Hello <visual_element id="x"> world'), [{ type: "p", inline: [text("Hello  world")] }]);
});

test("links that sit side by side get a separator between them", () => {
  const [p] = parseMarkdown("[A](https://a.com)[B](https://b.com)");
  assert.deepEqual(p.inline, [{ t: "a", v: "A", href: "https://a.com" }, { t: "sep", v: "·" }, { t: "a", v: "B", href: "https://b.com" }]);
});

test("headings of any level become one heading block", () => {
  assert.deepEqual(parseMarkdown("## Top picks"), [{ type: "h", inline: [text("Top picks")] }]);
  assert.deepEqual(parseMarkdown("### Deeper"), [{ type: "h", inline: [text("Deeper")] }]);
});

test("bullet and numbered lists", () => {
  assert.deepEqual(parseMarkdown("- one\n* two"), [{ type: "ul", items: [[text("one")], [text("two")]] }]);
  assert.deepEqual(parseMarkdown("1. one\n2. two"), [{ type: "ol", items: [[text("one")], [text("two")]] }]);
});

test("bold and inline code", () => {
  assert.deepEqual(parseMarkdown("Try **Stripe** or `curl`."), [
    { type: "p", inline: [text("Try "), { t: "b", v: "Stripe" }, text(" or "), { t: "code", v: "curl" }, text(".")] },
  ]);
});

test("links keep only http and https addresses", () => {
  assert.deepEqual(parseMarkdown("[Docs](https://stripe.com/docs)")[0].inline, [{ t: "a", v: "Docs", href: "https://stripe.com/docs" }]);
  assert.deepEqual(parseMarkdown("[Docs](javascript:alert(1))")[0].inline, [text("Docs")]);
  assert.deepEqual(parseMarkdown("[Docs](data:text/html;base64,AAAA)")[0].inline, [text("Docs")]);
});

test("fenced code is kept verbatim as one block", () => {
  assert.deepEqual(parseMarkdown("Before\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nAfter"), [
    { type: "p", inline: [text("Before")] },
    { type: "code", text: "const a = 1;\n\nconst b = 2;" },
    { type: "p", inline: [text("After")] },
  ]);
});

test("html in an answer stays plain text", () => {
  assert.deepEqual(parseMarkdown("<script>alert(1)</script>"), [{ type: "p", inline: [text("<script>alert(1)</script>")] }]);
});
