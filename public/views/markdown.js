// A small markdown reader for engine answers, following the report template's reader: one paragraph per line, headings, lists,
// pipe tables, code, bold, inline code and links.
// It returns a tree of plain data and never HTML, so the page builds text nodes and nothing in an answer can inject markup.
import { safeHttpUrl } from "./safe-url.js";

// **bold**, `code`, or [label](address). The address may hold one level of brackets, e.g. a "(1)" in a URL.
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\((?:[^()\s]|\([^()\s]*\))+\))/g;
const LINK = /^\[([^\]]+)\]\((.+)\)$/;

const mergeText = (parts) =>
  parts.reduce((out, part) => {
    const last = out[out.length - 1];
    if (part.t === "text" && last?.t === "text") last.v += part.v;
    else out.push(part);
    return out;
  }, []);

function inline(source) {
  const parts = [];
  let at = 0;
  for (const m of source.matchAll(INLINE)) {
    if (m.index > at) parts.push({ t: "text", v: source.slice(at, m.index) });
    const token = m[0];
    if (token.startsWith("**")) parts.push({ t: "b", v: token.slice(2, -2) });
    else if (token.startsWith("`")) parts.push({ t: "code", v: token.slice(1, -1) });
    else {
      const [, label, address] = LINK.exec(token);
      const href = safeHttpUrl(address);
      parts.push(href ? { t: "a", v: label, href } : { t: "text", v: label });
    }
    at = m.index + token.length;
  }
  if (at < source.length) parts.push({ t: "text", v: source.slice(at) });
  return separateLinks(mergeText(parts));
}

// Two links with nothing between them read as one run of text, so the template puts a dot between them.
const separateLinks = (parts) =>
  parts.flatMap((part, i) => (part.t === "a" && parts[i - 1]?.t === "a" ? [{ t: "sep", v: "·" }, part] : [part]));

// Table rows: a line starting with a pipe. The second row must be the dashes line, or it is shown as plain text.
const cellsOf = (row) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
function tableBlock(rows) {
  if (rows.length > 1 && DIVIDER.test(rows[1])) return { type: "table", head: cellsOf(rows[0]).map(inline), rows: rows.slice(2).map((r) => cellsOf(r).map(inline)) };
  return { type: "code", text: rows.join("\n") };
}

export function parseMarkdown(input) {
  const lines = String(input ?? "").replace(/\r\n?/g, "\n").replace(/<visual_element[^>]*>/g, "").split("\n");
  const blocks = [];
  let table = [];
  let list = null;

  const flushTable = () => {
    if (table.length) blocks.push(tableBlock(table));
    table = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*\|/.test(line)) {
      flushList();
      table.push(line);
      continue;
    }
    flushTable();
    if (line.trim().startsWith("```")) {
      flushList();
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flushList();
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      flushList();
      blocks.push({ type: "h", inline: inline(heading[1].trim()) });
      continue;
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line) ?? /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (item) {
      const type = /^\s*[-*]\s/.test(line) ? "ul" : "ol";
      if (list?.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push(inline(item[1].trim()));
      continue;
    }
    flushList();
    blocks.push({ type: "p", inline: inline(line.trim()) });
  }
  flushTable();
  flushList();
  return blocks;
}
