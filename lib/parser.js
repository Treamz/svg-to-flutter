"use strict";

/**
 * A small XML parser for SVG markup, producing the plain tree the converter
 * expects: {tag, attrs, children}. Tags lose their namespace prefix (the way
 * the browser's localName does); attribute names keep it, because xlink:href
 * and xml:space are real attribute names. Text nodes are dropped: the
 * converter skips them anyway, and <style> content is not applied.
 *
 * It handles what SVG files contain in practice: the XML declaration,
 * comments, a DOCTYPE, CDATA sections, quoted and unquoted attribute values,
 * self-closing tags, and the five predefined entities plus numeric ones.
 * It is not a validating parser and does not try to be one.
 */

var ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, function (m, body) {
    if (body.charAt(0) === "#") {
      var code = body.charAt(1) === "x" || body.charAt(1) === "X"
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      return isFinite(code) ? String.fromCodePoint(code) : m;
    }
    var e = ENTITIES[body];
    return e != null ? e : m;
  });
}

function localName(name) {
  var c = name.indexOf(":");
  return c >= 0 ? name.slice(c + 1) : name;
}

function parseAttrs(str) {
  var attrs = {};
  var re = /([^\s=\/>]+)\s*(=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  var m;
  while ((m = re.exec(str)) !== null) {
    var name = m[1];
    if (name === "/" ) continue;
    var value = m[4] != null ? m[4] : m[5] != null ? m[5] : m[6] != null ? m[6] : "";
    attrs[name] = decodeEntities(value);
  }
  return attrs;
}

/**
 * Parses SVG markup into a tree. Returns the root node, or throws on markup
 * that is not well-formed enough for the converter.
 */
function parseSvg(markup) {
  var i = 0;
  var n = markup.length;
  var stack = [];
  var root = null;

  function skipUntil(close) {
    var end = markup.indexOf(close, i);
    if (end < 0) throw new Error("Unterminated " + close);
    i = end + close.length;
  }

  while (i < n) {
    var lt = markup.indexOf("<", i);
    if (lt < 0) break;
    // Text between tags is ignored.
    i = lt;

    var c2 = markup.charAt(i + 1);

    // Comment.
    if (markup.startsWith("<!--", i)) {
      skipUntil("-->");
      continue;
    }
    // CDATA: keep the text as a text node marker (the converter ignores it).
    if (markup.startsWith("<![CDATA[", i)) {
      skipUntil("]]>");
      continue;
    }
    // Declaration or DOCTYPE.
    if (c2 === "?" || markup.startsWith("<!", i)) {
      skipUntil(">");
      continue;
    }
    // Closing tag.
    if (c2 === "/") {
      var gtClose = markup.indexOf(">", i);
      if (gtClose < 0) throw new Error("Unterminated closing tag");
      var name = localName(markup.slice(i + 2, gtClose).trim());
      var top = stack.pop();
      if (!top || top.tag !== name) {
        throw new Error("Mismatched closing tag </" + name + ">");
      }
      i = gtClose + 1;
      continue;
    }
    // Opening tag.
    if (/[A-Za-z_]/.test(c2)) {
      // Find the tag name.
      var j = i + 1;
      while (j < n && /[^\s/>]/.test(markup.charAt(j))) j++;
      var tagName = localName(markup.slice(i + 1, j));

      // Find the end of the start tag, respecting quoted attribute values.
      var k = j;
      var selfClosing = false;
      var quote = null;
      while (k < n) {
        var ch = markup.charAt(k);
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === ">") {
          if (markup.charAt(k - 1) === "/") selfClosing = true;
          break;
        }
        k++;
      }
      if (k >= n) throw new Error("Unterminated start tag <" + tagName + ">");

      var attrText = markup.slice(j, selfClosing ? k - 1 : k);
      var node = { tag: tagName, attrs: parseAttrs(attrText), children: [] };

      if (stack.length) stack[stack.length - 1].children.push(node);
      else if (!root) root = node;

      if (!selfClosing) stack.push(node);
      i = k + 1;
      continue;
    }

    // Anything else between tags (stray "<"): skip one character.
    i++;
  }

  if (stack.length) {
    throw new Error("Unclosed tag <" + stack[stack.length - 1].tag + ">");
  }
  if (!root) throw new Error("No element found in the markup");
  return root;
}

module.exports = { parseSvg: parseSvg, decodeEntities: decodeEntities };