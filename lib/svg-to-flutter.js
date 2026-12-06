(function () {
  "use strict";

  /* ---------- numbers ---------- */

  var NUM_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
  var NUM_RE_G = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;

  function numbers(str) {
    return (String(str || "").match(NUM_RE_G) || []).map(Number);
  }

  /** A number for code: rounded to `decimals`, no trailing zeros, never "-0". */
  function fmt(v, decimals) {
    var r = Number(v.toFixed(decimals));
    if (r === 0) r = 0;
    return String(r);
  }

  /* ---------- path data ---------- */

  /**
   * Parses SVG path data into absolute segments:
   * ["M",x,y] ["L",x,y] ["C",x1,y1,x2,y2,x,y] ["Q",x1,y1,x,y] ["Z"].
   * H/V become L, S and T become C and Q with the reflected control point, A becomes cubics.
   * Like a browser, it keeps everything up to the first error and reports the error.
   */
  function parsePath(d) {
    d = String(d || "");
    var i = 0, n = d.length, segs = [], error = null;
    var cmd = null, cx = 0, cy = 0, sx = 0, sy = 0;
    var lastC = null, lastQ = null, closed = false;

    function skip() {
      while (i < n) {
        var ch = d.charCodeAt(i);
        if (ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 12 || ch === 44) i++;
        else break;
      }
    }
    function num() {
      skip();
      NUM_RE.lastIndex = i;
      var m = NUM_RE.exec(d);
      if (!m) return null;
      i = NUM_RE.lastIndex;
      return Number(m[0]);
    }
    function flag() {
      skip();
      var ch = d[i];
      if (ch === "0" || ch === "1") {
        i++;
        return ch === "1";
      }
      return null;
    }
    function nums(count) {
      var out = [];
      for (var k = 0; k < count; k++) {
        var v = num();
        if (v === null) return null;
        out.push(v);
      }
      return out;
    }
    function ensureStart() {
      // After Z, a drawing command starts a new subpath at the closed one's start.
      if (closed) {
        segs.push(["M", sx, sy]);
        closed = false;
      }
    }

    while (true) {
      skip();
      if (i >= n) break;
      var ch = d[i];
      if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
        cmd = ch;
        i++;
        if (segs.length === 0 && cmd !== "M" && cmd !== "m") {
          error = "Path data must start with M or m.";
          break;
        }
      } else if (cmd === null || cmd === "Z" || cmd === "z") {
        error = 'Unexpected "' + ch + '" at character ' + (i + 1) + ".";
        break;
      } else if (cmd === "M") {
        cmd = "L";
      } else if (cmd === "m") {
        cmd = "l";
      }
      var rel = cmd === cmd.toLowerCase() && cmd !== "z";
      var ox = rel ? cx : 0, oy = rel ? cy : 0;
      var a, upper = cmd.toUpperCase();
      var nextC = null, nextQ = null;

      if (upper === "Z") {
        if (!closed) segs.push(["Z"]);
        cx = sx;
        cy = sy;
        closed = true;
        lastC = lastQ = null;
        continue;
      }
      if (upper === "M") {
        a = nums(2);
        if (!a) break;
        cx = sx = a[0] + ox;
        cy = sy = a[1] + oy;
        segs.push(["M", cx, cy]);
        closed = false;
      } else if (upper === "L") {
        a = nums(2);
        if (!a) break;
        ensureStart();
        cx = a[0] + ox;
        cy = a[1] + oy;
        segs.push(["L", cx, cy]);
      } else if (upper === "H") {
        a = nums(1);
        if (!a) break;
        ensureStart();
        cx = a[0] + ox;
        segs.push(["L", cx, cy]);
      } else if (upper === "V") {
        a = nums(1);
        if (!a) break;
        ensureStart();
        cy = a[0] + (rel ? cy : 0);
        segs.push(["L", cx, cy]);
      } else if (upper === "C") {
        a = nums(6);
        if (!a) break;
        ensureStart();
        segs.push(["C", a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy, a[4] + ox, a[5] + oy]);
        nextC = [a[2] + ox, a[3] + oy];
        cx = a[4] + ox;
        cy = a[5] + oy;
      } else if (upper === "S") {
        a = nums(4);
        if (!a) break;
        ensureStart();
        var c1x = lastC ? 2 * cx - lastC[0] : cx;
        var c1y = lastC ? 2 * cy - lastC[1] : cy;
        segs.push(["C", c1x, c1y, a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy]);
        nextC = [a[0] + ox, a[1] + oy];
        cx = a[2] + ox;
        cy = a[3] + oy;
      } else if (upper === "Q") {
        a = nums(4);
        if (!a) break;
        ensureStart();
        segs.push(["Q", a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy]);
        nextQ = [a[0] + ox, a[1] + oy];
        cx = a[2] + ox;
        cy = a[3] + oy;
      } else if (upper === "T") {
        a = nums(2);
        if (!a) break;
        ensureStart();
        var qx = lastQ ? 2 * cx - lastQ[0] : cx;
        var qy = lastQ ? 2 * cy - lastQ[1] : cy;
        segs.push(["Q", qx, qy, a[0] + ox, a[1] + oy]);
        nextQ = [qx, qy];
        cx = a[0] + ox;
        cy = a[1] + oy;
      } else if (upper === "A") {
        var r = nums(3);
        if (!r) break;
        var fa = flag(), fs = fa === null ? null : flag();
        var end = fs === null ? null : nums(2);
        if (!end) {
          error = "Bad arc arguments near character " + (i + 1) + ".";
          break;
        }
        ensureStart();
        var ex = end[0] + ox, ey = end[1] + oy;
        var arc = arcToCubics(cx, cy, r[0], r[1], r[2], fa, fs, ex, ey);
        for (var k = 0; k < arc.length; k++) segs.push(arc[k]);
        cx = ex;
        cy = ey;
      }
      lastC = nextC;
      lastQ = nextQ;
    }
    if (!error && i < n) error = "Could not read path data near character " + (i + 1) + ".";
    return { segs: segs, error: error };
  }

  /**
   * An elliptical arc as cubic Béziers, following the SVG implementation notes:
   * endpoint to center parameterisation (with out-of-range radii scaled up), then one
   * cubic per quarter turn or less.
   */
  function arcToCubics(x1, y1, rx, ry, angleDeg, largeArc, sweep, x2, y2) {
    if (x1 === x2 && y1 === y2) return [];
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (rx === 0 || ry === 0) return [["L", x2, y2]];
    var phi = ((angleDeg % 360) * Math.PI) / 180;
    var cos = Math.cos(phi), sin = Math.sin(phi);
    var dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    var x1p = cos * dx + sin * dy;
    var y1p = -sin * dx + cos * dy;
    var lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lambda > 1) {
      var s = Math.sqrt(lambda);
      rx *= s;
      ry *= s;
    }
    var rx2 = rx * rx, ry2 = ry * ry;
    var num = rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p;
    var den = rx2 * y1p * y1p + ry2 * x1p * x1p;
    var coef = Math.sqrt(Math.max(0, num / den)) * (largeArc === sweep ? -1 : 1);
    var cxp = (coef * rx * y1p) / ry;
    var cyp = (-coef * ry * x1p) / rx;
    var ccx = cos * cxp - sin * cyp + (x1 + x2) / 2;
    var ccy = sin * cxp + cos * cyp + (y1 + y2) / 2;
    var ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry;
    var vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
    var theta1 = Math.atan2(uy, ux);
    var dtheta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    if (!sweep && dtheta > 0) dtheta -= 2 * Math.PI;
    else if (sweep && dtheta < 0) dtheta += 2 * Math.PI;
    var count = Math.max(1, Math.ceil(Math.abs(dtheta) / (Math.PI / 2) - 1e-9));
    var delta = dtheta / count;
    var k = (4 / 3) * Math.tan(delta / 4);
    var map = function (px, py) {
      return [ccx + rx * px * cos - ry * py * sin, ccy + rx * px * sin + ry * py * cos];
    };
    var out = [];
    for (var i = 0; i < count; i++) {
      var t1 = theta1 + i * delta, t2 = t1 + delta;
      var c1 = map(Math.cos(t1) - k * Math.sin(t1), Math.sin(t1) + k * Math.cos(t1));
      var c2 = map(Math.cos(t2) + k * Math.sin(t2), Math.sin(t2) - k * Math.cos(t2));
      var p = i === count - 1 ? [x2, y2] : map(Math.cos(t2), Math.sin(t2));
      out.push(["C", c1[0], c1[1], c2[0], c2[1], p[0], p[1]]);
    }
    return out;
  }

  /* ---------- transforms: [a, b, c, d, e, f], x' = a x + c y + e, y' = b x + d y + f ---------- */

  var IDENTITY = [1, 0, 0, 1, 0, 0];

  function multiply(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  }

  /** A transform attribute as one matrix; unknown functions are reported in `bad`. */
  function parseTransform(str) {
    var m = IDENTITY, bad = null;
    var re = /([a-zA-Z]+)\s*\(([^)]*)\)/g, part;
    str = String(str || "");
    while ((part = re.exec(str))) {
      var name = part[1], a = numbers(part[2]), t = null;
      if (name === "matrix" && a.length === 6) t = a;
      else if (name === "translate" && a.length >= 1) t = [1, 0, 0, 1, a[0], a[1] || 0];
      else if (name === "scale" && a.length >= 1) t = [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0];
      else if (name === "rotate" && a.length >= 1) {
        var r = (a[0] * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        t = [c, s, -s, c, 0, 0];
        if (a.length >= 3) t = multiply(multiply([1, 0, 0, 1, a[1], a[2]], t), [1, 0, 0, 1, -a[1], -a[2]]);
      } else if (name === "skewX" && a.length >= 1) t = [1, 0, Math.tan((a[0] * Math.PI) / 180), 1, 0, 0];
      else if (name === "skewY" && a.length >= 1) t = [1, Math.tan((a[0] * Math.PI) / 180), 0, 1, 0, 0];
      if (t) m = multiply(m, t);
      else bad = name;
    }
    return { matrix: m, bad: bad };
  }

  function apply(m, x, y) {
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  /** Béziers survive affine transforms exactly: transform every point. */
  function transformSegs(segs, m) {
    if (m === IDENTITY) return segs;
    return segs.map(function (s) {
      var out = [s[0]];
      for (var k = 1; k < s.length; k += 2) {
        var p = apply(m, s[k], s[k + 1]);
        out.push(p[0], p[1]);
      }
      return out;
    });
  }

  /* ---------- colors ---------- */

  var NAMED = {};
  "aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32"
    .split(" ")
    .forEach(function (w, idx, arr) {
      if (idx % 2 === 0) NAMED[w] = arr[idx + 1];
    });

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function hslToRgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    var f = function (t) {
      t = (t + 1) % 1;
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }

  /** A CSS color as [r, g, b, a] (0–255, alpha 0–1), or null if it isn't one. */
  function parseColor(str) {
    var s = String(str || "").trim().toLowerCase();
    if (!s) return null;
    if (s === "transparent") return [0, 0, 0, 0];
    if (NAMED[s]) s = "#" + NAMED[s];
    var m = /^#([0-9a-f]{3,8})$/.exec(s);
    if (m) {
      var h = m[1];
      if (h.length === 3 || h.length === 4) h = h.replace(/./g, "$&$&");
      if (h.length !== 6 && h.length !== 8) return null;
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
        h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
      ];
    }
    m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(s);
    if (m) {
      var parts = m[2].split(/[\s,/]+/).filter(Boolean);
      if (parts.length < 3) return null;
      var val = function (p, scale) {
        var v = parseFloat(p);
        return /%$/.test(p) ? (v / 100) * scale : v;
      };
      var alpha = parts.length > 3 ? clamp01(val(parts[3], 1)) : 1;
      var rgb;
      if (m[1][0] === "r") rgb = [val(parts[0], 255), val(parts[1], 255), val(parts[2], 255)];
      else rgb = hslToRgb(parseFloat(parts[0]), clamp01(val(parts[1], 1) / (/%$/.test(parts[1]) ? 1 : 100)), clamp01(val(parts[2], 1) / (/%$/.test(parts[2]) ? 1 : 100)));
      if (rgb.some(isNaN) || isNaN(alpha)) return null;
      return [
        Math.round(Math.max(0, Math.min(255, rgb[0]))),
        Math.round(Math.max(0, Math.min(255, rgb[1]))),
        Math.round(Math.max(0, Math.min(255, rgb[2]))),
        alpha,
      ];
    }
    return null;
  }

  function hex2(v) {
    return (v < 16 ? "0" : "") + v.toString(16);
  }
  /** Flutter's Color(0xAARRGGBB). */
  function dartColor(c) {
    return "Color(0x" + (hex2(Math.round(clamp01(c[3]) * 255)) + hex2(c[0]) + hex2(c[1]) + hex2(c[2])).toUpperCase() + ")";
  }
  function cssHex(c) {
    return "#" + hex2(c[0]) + hex2(c[1]) + hex2(c[2]);
  }

  /* ---------- styles ---------- */

  var INHERITED = [
    "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
    "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "color", "visibility",
  ];
  var LOCAL = ["opacity", "display", "clip-path", "mask", "filter", "marker-start", "marker-mid", "marker-end"];

  /** The element's own declared properties: presentation attributes, then `style` on top. */
  function declared(attrs) {
    var p = {}, all = INHERITED.concat(LOCAL);
    for (var i = 0; i < all.length; i++) if (attrs[all[i]] != null) p[all[i]] = String(attrs[all[i]]).trim();
    if (attrs.style) {
      String(attrs.style).split(";").forEach(function (decl) {
        var k = decl.indexOf(":");
        if (k < 0) return;
        var name = decl.slice(0, k).trim().toLowerCase();
        var value = decl.slice(k + 1).replace(/!important/i, "").trim();
        if (all.indexOf(name) >= 0 && value) p[name] = value;
      });
    }
    return p;
  }

  var ROOT_STYLE = {
    fill: "black", "fill-opacity": "1", "fill-rule": "nonzero", stroke: "none", "stroke-width": "1",
    "stroke-opacity": "1", "stroke-linecap": "butt", "stroke-linejoin": "miter", "stroke-miterlimit": "4",
    "stroke-dasharray": "none", color: "black", visibility: "visible", opacity: 1,
  };

  /** The computed style of a child: inherited properties pass down, opacity multiplies down. */
  function inherit(parent, own) {
    var s = {};
    for (var k in parent) s[k] = parent[k];
    for (var i = 0; i < INHERITED.length; i++) {
      var name = INHERITED[i], v = own[name];
      if (v != null && v !== "inherit") s[name] = v;
    }
    if (own.opacity != null && own.opacity !== "inherit") {
      var o = parseFloat(own.opacity);
      if (/%$/.test(own.opacity)) o /= 100;
      if (isFinite(o)) s.opacity = parent.opacity * clamp01(o);
    }
    return s;
  }

  /* ---------- lengths ---------- */

  var UNITS = { px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 4 / 3, pc: 16, em: 16, rem: 16, ex: 8 };

  /** A length in user units; `ref` resolves percentages. NaN if missing or unreadable. */
  function len(v, ref) {
    if (v == null) return NaN;
    var m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([a-z%]*)\s*$/i.exec(String(v));
    if (!m) return NaN;
    var n = Number(m[1]), unit = m[2].toLowerCase();
    if (!unit) return n;
    if (unit === "%") return ref == null ? NaN : (n / 100) * ref;
    return UNITS[unit] ? n * UNITS[unit] : NaN;
  }

  /* ---------- shapes ---------- */

  function ellipseSegs(cx, cy, rx, ry) {
    var segs = [["M", cx + rx, cy]];
    var pts = [[cx, cy + ry], [cx - rx, cy], [cx, cy - ry], [cx + rx, cy]];
    var x = cx + rx, y = cy;
    for (var i = 0; i < 4; i++) {
      segs = segs.concat(arcToCubics(x, y, rx, ry, 0, false, true, pts[i][0], pts[i][1]));
      x = pts[i][0];
      y = pts[i][1];
    }
    segs.push(["Z"]);
    return segs;
  }

  /** A basic shape as path segments. `vp` = {w, h} resolves percentages. */
  function shapeSegs(tag, a, vp) {
    var diag = Math.sqrt((vp.w * vp.w + vp.h * vp.h) / 2);
    var X = function (k) { var v = len(a[k], vp.w); return isFinite(v) ? v : 0; };
    var Y = function (k) { var v = len(a[k], vp.h); return isFinite(v) ? v : 0; };
    if (tag === "path") return parsePath(a.d);
    if (tag === "rect") {
      var x = X("x"), y = Y("y"), w = X("width"), h = Y("height");
      if (!(w > 0 && h > 0)) return { segs: [] };
      var rx = len(a.rx, vp.w), ry = len(a.ry, vp.h);
      if (!(rx >= 0) && ry >= 0) rx = ry;
      if (!(ry >= 0) && rx >= 0) ry = rx;
      rx = Math.min(rx >= 0 ? rx : 0, w / 2);
      ry = Math.min(ry >= 0 ? ry : 0, h / 2);
      if (rx === 0 || ry === 0) return { segs: [["M", x, y], ["L", x + w, y], ["L", x + w, y + h], ["L", x, y + h], ["Z"]] };
      var s = [["M", x + rx, y], ["L", x + w - rx, y]];
      var arc = function (x1, y1, x2, y2) { s = s.concat(arcToCubics(x1, y1, rx, ry, 0, false, true, x2, y2)); };
      arc(x + w - rx, y, x + w, y + ry);
      s.push(["L", x + w, y + h - ry]);
      arc(x + w, y + h - ry, x + w - rx, y + h);
      s.push(["L", x + rx, y + h]);
      arc(x + rx, y + h, x, y + h - ry);
      s.push(["L", x, y + ry]);
      arc(x, y + ry, x + rx, y);
      s.push(["Z"]);
      // Drop zero-length lines left by fully rounded sides.
      return {
        segs: s.filter(function (seg, k) {
          if (seg[0] !== "L" || k === 0) return true;
          var prev = s[k - 1];
          return !(seg[1] === prev[prev.length - 2] && seg[2] === prev[prev.length - 1]);
        }),
      };
    }
    if (tag === "circle") {
      var r = len(a.r, diag);
      if (!(r > 0)) return { segs: [] };
      return { segs: ellipseSegs(X("cx"), Y("cy"), r, r) };
    }
    if (tag === "ellipse") {
      var erx = len(a.rx, vp.w), ery = len(a.ry, vp.h);
      if (!(erx >= 0) && ery >= 0) erx = ery;
      if (!(ery >= 0) && erx >= 0) ery = erx;
      if (!(erx > 0 && ery > 0)) return { segs: [] };
      return { segs: ellipseSegs(X("cx"), Y("cy"), erx, ery) };
    }
    if (tag === "line") return { segs: [["M", X("x1"), Y("y1")], ["L", X("x2"), Y("y2")]] };
    if (tag === "polyline" || tag === "polygon") {
      var p = numbers(a.points), out = [];
      for (var k = 0; k + 1 < p.length; k += 2) out.push([k === 0 ? "M" : "L", p[k], p[k + 1]]);
      if (out.length && tag === "polygon") out.push(["Z"]);
      return { segs: out, error: p.length % 2 ? "Odd number of coordinates in points." : null };
    }
    return { segs: [] };
  }

  /** False when every subpath lies on one straight line, so a fill could not cover anything. */
  function hasArea(segs) {
    var sub = [];
    var flat = function () {
      for (var i = 2; i < sub.length; i++) {
        var ax = sub[1][0] - sub[0][0], ay = sub[1][1] - sub[0][1];
        var bx = sub[i][0] - sub[0][0], by = sub[i][1] - sub[0][1];
        var scale = Math.max(Math.hypot(ax, ay), Math.hypot(bx, by), 1e-12);
        if (Math.abs(ax * by - ay * bx) / scale > 1e-9 * Math.max(1, scale)) return false;
      }
      return true;
    };
    for (var k = 0; k < segs.length; k++) {
      var g = segs[k];
      if (g[0] === "M") {
        if (sub.length && !flat()) return true;
        sub = [[g[1], g[2]]];
      } else if (g[0] !== "Z") {
        for (var j = 1; j < g.length; j += 2) {
          var pt = [g[j], g[j + 1]];
          // Keep the first point distinct from the start, so the base direction is real.
          if (sub.length === 1 && pt[0] === sub[0][0] && pt[1] === sub[0][1]) continue;
          sub.push(pt);
        }
      }
    }
    return sub.length > 0 && !flat();
  }

  /* ---------- the document ---------- */

  var SHAPES = ["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"];
  var CONTAINERS = ["g", "a", "switch"];
  var SILENT = ["defs", "title", "desc", "metadata", "symbol", "linearGradient", "radialGradient", "stop", "namedview"];
  var SKIP_LABELS = {
    text: "text", tspan: "text", textPath: "text", image: "embedded images", foreignObject: "foreignObject",
    style: "<style> stylesheets (CSS selectors)", script: "scripts", clipPath: "clipPath", mask: "masks",
    filter: "filters", pattern: "patterns", marker: "markers", animate: "existing SMIL animation",
    animateTransform: "existing SMIL animation", animateMotion: "existing SMIL animation", set: "existing SMIL animation",
  };

  function tagOf(node) {
    var t = node.tag || "";
    var c = t.indexOf(":");
    return c >= 0 ? t.slice(c + 1) : t;
  }

  function parseViewBox(v) {
    var n = numbers(v);
    return n.length === 4 && n[2] > 0 && n[3] > 0 ? { x: n[0], y: n[1], w: n[2], h: n[3] } : null;
  }

  /**
   * Converts a parsed SVG tree ({tag, attrs, children}) into drawable shapes in viewBox units.
   * Returns {viewBox, width, height, shapes, skipped: {label: count}, notes: [], error}.
   */
  function convert(root) {
    var result = { viewBox: null, width: 0, height: 0, shapes: [], skipped: {}, notes: [], error: null };
    if (!root || tagOf(root) !== "svg") {
      result.error = "No <svg> element found.";
      return result;
    }
    var noteSet = {};
    var note = function (text) {
      if (!noteSet[text]) {
        noteSet[text] = true;
        result.notes.push(text);
      }
    };
    var skip = function (label) {
      result.skipped[label] = (result.skipped[label] || 0) + 1;
    };

    var ra = root.attrs || {};
    var vb = parseViewBox(ra.viewBox);
    var w = len(ra.width), h = len(ra.height);
    if (/%/.test(ra.width || "")) w = NaN;
    if (/%/.test(ra.height || "")) h = NaN;
    if (vb) {
      if (!(w > 0) && h > 0) w = (h * vb.w) / vb.h;
      if (!(h > 0) && w > 0) h = (w * vb.h) / vb.w;
      if (!(w > 0)) w = vb.w;
      if (!(h > 0)) h = vb.h;
    } else if (w > 0 && h > 0) {
      vb = { x: 0, y: 0, w: w, h: h };
    }
    var vp = vb ? { w: vb.w, h: vb.h } : { w: 300, h: 150 };

    var ids = {};
    (function index(node) {
      if (node.attrs && node.attrs.id) ids[node.attrs.id] = node;
      (node.children || []).forEach(index);
    })(root);

    function paint(value, style, what) {
      var v = String(value || "").trim();
      if (!v || v === "none") return null;
      if (v === "currentColor" || v === "currentcolor") v = style.color;
      var url = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)\s*(.*)$/.exec(v);
      if (url) {
        var fallback = url[2] ? parseColor(url[2]) : null;
        if (url[2] === "none") return null;
        if (fallback) return fallback;
        var ref = ids[url[1]];
        var t = ref ? tagOf(ref) : "";
        if (t === "linearGradient" || t === "radialGradient") {
          var stops = (ref.children || []).filter(function (c) { return tagOf(c) === "stop"; });
          if (!stops.length && ref.attrs) {
            var href = ref.attrs.href || ref.attrs["xlink:href"];
            var base = href && ids[String(href).slice(1)];
            if (base) stops = (base.children || []).filter(function (c) { return tagOf(c) === "stop"; });
          }
          if (stops.length) {
            var sa = stops[0].attrs || {};
            var css = {};
            String(sa.style || "").split(";").forEach(function (d) {
              var k = d.indexOf(":");
              if (k > 0) css[d.slice(0, k).trim()] = d.slice(k + 1).trim();
            });
            var col = parseColor(css["stop-color"] || sa["stop-color"] || "black") || [0, 0, 0, 1];
            var so = parseFloat(css["stop-opacity"] || sa["stop-opacity"] || "1");
            col = [col[0], col[1], col[2], col[3] * (isFinite(so) ? clamp01(so) : 1)];
            skip("gradients (drawn with their first stop color)");
            return col;
          }
        }
        skip(t === "pattern" ? "pattern paint" : "unresolved url() paint (" + what + ")");
        return null;
      }
      var c = parseColor(v);
      if (!c) note('Unknown color "' + v + '" was drawn black.');
      return c || [0, 0, 0, 1];
    }

    function addShape(tag, node, style, m) {
      if (style.visibility === "hidden" || style.visibility === "collapse") return;
      var a = node.attrs || {};
      var parsed = shapeSegs(tag, a, vp);
      if (parsed.error) note("<" + tag + (a.id ? ' id="' + a.id + '"' : "") + ">: " + parsed.error + " Drew what came before it.");
      var segs = parsed.segs;
      if (!segs.length || (segs.length === 1 && segs[0][0] === "M")) return;
      var fill = tag === "line" || !hasArea(segs) ? null : paint(style.fill, style, "fill");
      var stroke = paint(style.stroke, style, "stroke");
      var sw = len(style["stroke-width"], Math.sqrt((vp.w * vp.w + vp.h * vp.h) / 2));
      if (!(sw > 0)) stroke = null;
      var fo = parseFloat(style["fill-opacity"]), so = parseFloat(style["stroke-opacity"]);
      if (!isFinite(fo)) fo = 1;
      if (!isFinite(so)) so = 1;
      if (fill) fill = [fill[0], fill[1], fill[2], fill[3] * clamp01(fo) * style.opacity];
      if (stroke) stroke = [stroke[0], stroke[1], stroke[2], stroke[3] * clamp01(so) * style.opacity];
      if (fill && fill[3] === 0) fill = null;
      if (stroke && stroke[3] === 0) stroke = null;
      if (!fill && !stroke) {
        skip("invisible shapes (no fill and no stroke)");
        return;
      }
      var own = declared(a);
      if (own["clip-path"] && own["clip-path"] !== "none") skip("clip-path on shapes");
      if (own.mask && own.mask !== "none") skip("masks on shapes");
      if (own.filter && own.filter !== "none") skip("filters on shapes");
      if (own["marker-start"] || own["marker-mid"] || own["marker-end"]) skip("markers");
      if (stroke && style["stroke-dasharray"] && style["stroke-dasharray"] !== "none") note("stroke-dasharray is not drawn: Flutter's Paint has no dashes, so those strokes are solid.");
      var scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      if (stroke && (Math.abs(m[0] * m[2] + m[1] * m[3]) > 1e-9 || Math.abs(Math.hypot(m[0], m[1]) - Math.hypot(m[2], m[3])) > 1e-9)) {
        note("A stroked shape has a non-uniform scale or skew: its stroke width is averaged, so it will not taper the way the SVG's does.");
      }
      var cap = style["stroke-linecap"], join = style["stroke-linejoin"];
      if (join === "miter-clip" || join === "arcs") join = "miter";
      result.shapes.push({
        tag: tag,
        id: a.id || null,
        segs: transformSegs(segs, m),
        fill: fill,
        stroke: stroke,
        strokeWidth: stroke ? sw * scale : 0,
        evenOdd: String(style["fill-rule"]).trim() === "evenodd",
        cap: cap === "round" || cap === "square" ? cap : "butt",
        join: join === "round" || join === "bevel" ? join : "miter",
        miter: parseFloat(style["stroke-miterlimit"]) || 4,
      });
    }

    function walk(node, parentStyle, parentMatrix, useDepth, isRoot) {
      var tag = tagOf(node);
      var a = node.attrs || {};
      var own = declared(a);
      if (own.display === "none") return;
      var style = isRoot ? inherit(ROOT_STYLE, own) : inherit(parentStyle, own);
      var m = parentMatrix;
      if (a.transform) {
        var t = parseTransform(a.transform);
        if (t.bad) note("Unknown transform function " + t.bad + "() was ignored.");
        m = multiply(m, t.matrix);
      }
      if (isRoot || CONTAINERS.indexOf(tag) >= 0 || (tag === "svg" && !isRoot)) {
        if (tag === "svg" && !isRoot) {
          m = multiply(m, [1, 0, 0, 1, len(a.x, vp.w) || 0, len(a.y, vp.h) || 0]);
          if (a.viewBox) note("A nested <svg>'s own viewBox was ignored (its content is placed at its x and y, unscaled).");
        }
        if (!isRoot && (own["clip-path"] || own.mask || own.filter)) {
          if (own["clip-path"] && own["clip-path"] !== "none") skip("clip-path on groups");
          if (own.mask && own.mask !== "none") skip("masks on groups");
          if (own.filter && own.filter !== "none") skip("filters on groups");
        }
        if (!isRoot && own.opacity != null && parseFloat(own.opacity) < 1) note("Group opacity is folded into each shape's color, so overlapping shapes inside a semi-transparent group show through each other.");
        (node.children || []).forEach(function (c) {
          walk(c, style, m, useDepth, false);
        });
        return;
      }
      if (SHAPES.indexOf(tag) >= 0) {
        addShape(tag, node, style, m);
        return;
      }
      if (tag === "use") {
        var href = a.href || a["xlink:href"];
        var target = href && String(href).charAt(0) === "#" ? ids[String(href).slice(1)] : null;
        if (!target || useDepth > 8) {
          skip("<use> with a missing or external target");
          return;
        }
        m = multiply(m, [1, 0, 0, 1, len(a.x, vp.w) || 0, len(a.y, vp.h) || 0]);
        if (tagOf(target) === "symbol") {
          if (target.attrs && target.attrs.viewBox) note("A <symbol>'s viewBox was ignored: its content is drawn in its own units at the <use> position.");
          var symStyle = inherit(style, declared(target.attrs || {}));
          (target.children || []).forEach(function (c) {
            walk(c, symStyle, m, useDepth + 1, false);
          });
        } else {
          walk(target, style, m, useDepth + 1, false);
        }
        return;
      }
      if (node.text != null || tag === "#text" || tag === "") return;
      if (SILENT.indexOf(tag) >= 0) return;
      skip(SKIP_LABELS[tag] || "<" + tag + "> elements");
    }

    walk(root, ROOT_STYLE, IDENTITY, 0, true);

    if (!vb) {
      var b = bounds(result.shapes);
      if (b) {
        var pad = 0;
        result.shapes.forEach(function (s) { pad = Math.max(pad, s.strokeWidth / 2); });
        vb = { x: b.minX - pad, y: b.minY - pad, w: Math.max(1e-6, b.maxX - b.minX + 2 * pad), h: Math.max(1e-6, b.maxY - b.minY + 2 * pad) };
        note("The SVG has no viewBox or size, so the drawing's own bounds were used.");
      } else {
        vb = { x: 0, y: 0, w: 300, h: 150 };
      }
      w = vb.w;
      h = vb.h;
    }
    result.viewBox = vb;
    result.width = w;
    result.height = h;
    if (!result.shapes.length && !result.error) result.error = "Nothing drawable was found: no paths or basic shapes with a fill or stroke.";
    return result;
  }

  function bounds(shapes) {
    var b = null;
    shapes.forEach(function (s) {
      s.segs.forEach(function (seg) {
        for (var k = 1; k < seg.length; k += 2) {
          var x = seg[k], y = seg[k + 1];
          if (!b) b = { minX: x, minY: y, maxX: x, maxY: y };
          else {
            b.minX = Math.min(b.minX, x);
            b.minY = Math.min(b.minY, y);
            b.maxX = Math.max(b.maxX, x);
            b.maxY = Math.max(b.maxY, y);
          }
        }
      });
    });
    return b;
  }

  /* ---------- geometry helpers ---------- */

  /** Points along the segments: `steps` per curve, ends of lines. For tests and length. */
  function samplePoints(segs, steps) {
    steps = steps || 16;
    var pts = [], cx = 0, cy = 0, sx = 0, sy = 0;
    segs.forEach(function (s) {
      if (s[0] === "M") {
        cx = sx = s[1];
        cy = sy = s[2];
        pts.push([cx, cy, true]);
      } else if (s[0] === "L") {
        cx = s[1];
        cy = s[2];
        pts.push([cx, cy]);
      } else if (s[0] === "Z") {
        cx = sx;
        cy = sy;
        pts.push([cx, cy]);
      } else {
        for (var i = 1; i <= steps; i++) {
          var t = i / steps, u = 1 - t, x, y;
          if (s[0] === "C") {
            x = u * u * u * cx + 3 * u * u * t * s[1] + 3 * u * t * t * s[3] + t * t * t * s[5];
            y = u * u * u * cy + 3 * u * u * t * s[2] + 3 * u * t * t * s[4] + t * t * t * s[6];
          } else {
            x = u * u * cx + 2 * u * t * s[1] + t * t * s[3];
            y = u * u * cy + 2 * u * t * s[2] + t * t * s[4];
          }
          pts.push([x, y]);
        }
        cx = s[s.length - 2];
        cy = s[s.length - 1];
      }
    });
    return pts;
  }

  function pathLength(segs) {
    var pts = samplePoints(segs, 32), total = 0;
    for (var i = 1; i < pts.length; i++) {
      if (pts[i][2]) continue;
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    return total;
  }

  function roundSegs(segs, decimals) {
    return segs.map(function (s) {
      var out = [s[0]];
      for (var k = 1; k < s.length; k++) out.push(Number(fmt(s[k], decimals)));
      return out;
    });
  }

  function toPathData(segs, decimals) {
    return segs
      .map(function (s) {
        var out = s[0];
        for (var k = 1; k < s.length; k++) out += (k > 1 ? " " : "") + fmt(s[k], decimals);
        return out;
      })
      .join("");
  }

  /* ---------- Dart ---------- */

  function className(raw) {
    var words = String(raw || "").replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
    var name = words.map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join("");
    if (!name) name = "MyIcon";
    if (/^[0-9]/.test(name)) name = "Svg" + name;
    return name.replace(/Painter$/, "") || "MyIcon";
  }

  function lowerFirst(s) {
    return s.charAt(0).toLowerCase() + s.slice(1);
  }

  function dartPathOps(segs, decimals, indent) {
    var f = function (v) { return fmt(v, decimals); };
    return segs.map(function (s) {
      if (s[0] === "M") return indent + "..moveTo(" + f(s[1]) + ", " + f(s[2]) + ")";
      if (s[0] === "L") return indent + "..lineTo(" + f(s[1]) + ", " + f(s[2]) + ")";
      if (s[0] === "C") return indent + "..cubicTo(" + [1, 2, 3, 4, 5, 6].map(function (k) { return f(s[k]); }).join(", ") + ")";
      if (s[0] === "Q") return indent + "..quadraticBezierTo(" + [1, 2, 3, 4].map(function (k) { return f(s[k]); }).join(", ") + ")";
      return indent + "..close()";
    });
  }

  var CAPS = { round: "StrokeCap.round", square: "StrokeCap.square" };
  var JOINS = { round: "StrokeJoin.round", bevel: "StrokeJoin.bevel" };

  /**
   * Dart for a converted model. opts: {name, decimals, mode: "painter" | "path"}.
   */
  function toDart(model, opts) {
    var name = className(opts && opts.name);
    var dec = opts && opts.decimals != null ? opts.decimals : 2;
    var f = function (v) { return fmt(v, dec); };
    var vb = model.viewBox;
    var vbText = [vb.x, vb.y, vb.w, vb.h].map(function (v) { return fmt(v, 4); }).join(" ");
    var lines = [];

    if (opts && opts.mode === "path") {
      var all = [];
      model.shapes.forEach(function (s) { all = all.concat(s.segs); });
      var even = model.shapes.every(function (s) { return s.evenOdd; });
      lines.push("import 'dart:ui';", "");
      lines.push("/// The outline of the SVG as one Path, in its viewBox units (" + vbText + ").");
      lines.push("/// A Path carries no colors or stroke widths. To fit it into a widget, draw it");
      lines.push("/// after canvas.scale(size.width / " + fmt(vb.w, 4) + ")" + (vb.x || vb.y ? " and canvas.translate(" + fmt(-vb.x, 4) + ", " + fmt(-vb.y, 4) + ")" : "") + ".");
      lines.push("Path " + lowerFirst(name) + "Path() {");
      lines.push("  return Path()");
      if (even) lines.push("    ..fillType = PathFillType.evenOdd");
      var ops = dartPathOps(all, dec, "    ");
      ops[ops.length - 1] += ";";
      lines = lines.concat(ops);
      lines.push("}");
      return lines.join("\n") + "\n";
    }

    var painter = name + "Painter";
    var aspect = vb.h / vb.w;
    lines.push("import 'dart:math' as math;", "", "import 'package:flutter/material.dart';", "");
    lines.push("/// Draws the SVG (viewBox " + vbText + ") scaled to fit the canvas.");
    lines.push("class " + painter + " extends CustomPainter {");
    lines.push("  const " + painter + "();", "");
    lines.push("  @override");
    lines.push("  void paint(Canvas canvas, Size size) {");
    lines.push("    // Fit the viewBox into the canvas, centered, keeping its aspect ratio.");
    lines.push("    final scale = math.min(size.width / " + fmt(vb.w, 4) + ", size.height / " + fmt(vb.h, 4) + ");");
    lines.push("    canvas.save();");
    lines.push("    canvas.translate((size.width - " + fmt(vb.w, 4) + " * scale) / 2, (size.height - " + fmt(vb.h, 4) + " * scale) / 2);");
    lines.push("    canvas.scale(scale);");
    if (vb.x || vb.y) lines.push("    canvas.translate(" + fmt(-vb.x, 4) + ", " + fmt(-vb.y, 4) + ");");
    model.shapes.forEach(function (s, i) {
      var v = "path" + i;
      lines.push("");
      lines.push("    // <" + s.tag + (s.id ? ' id="' + String(s.id).replace(/[\r\n]/g, " ").slice(0, 60) + '"' : "") + ">");
      lines.push("    final " + v + " = Path()");
      if (s.evenOdd && s.fill) lines.push("      ..fillType = PathFillType.evenOdd");
      var ops = dartPathOps(s.segs, dec, "      ");
      ops[ops.length - 1] += ";";
      lines = lines.concat(ops);
      if (s.fill) lines.push("    canvas.drawPath(" + v + ", Paint()..color = const " + dartColor(s.fill) + ");");
      if (s.stroke) {
        lines.push("    canvas.drawPath(");
        lines.push("      " + v + ",");
        lines.push("      Paint()");
        lines.push("        ..style = PaintingStyle.stroke");
        lines.push("        ..strokeWidth = " + f(s.strokeWidth));
        if (CAPS[s.cap]) lines.push("        ..strokeCap = " + CAPS[s.cap]);
        if (JOINS[s.join]) lines.push("        ..strokeJoin = " + JOINS[s.join]);
        if (s.join === "miter" && s.miter !== 4) lines.push("        ..strokeMiterLimit = " + fmt(s.miter, 2));
        lines.push("        ..color = const " + dartColor(s.stroke) + ",");
        lines.push("    );");
      }
    });
    lines.push("");
    lines.push("    canvas.restore();");
    lines.push("  }", "");
    lines.push("  @override");
    lines.push("  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;");
    lines.push("}", "");
    lines.push("/// The painter as a widget. Its height follows the SVG's aspect ratio.");
    lines.push("class " + name + " extends StatelessWidget {");
    lines.push("  const " + name + "({super.key, this.width = " + f(Math.min(model.width || vb.w, 512)) + "});", "");
    lines.push("  final double width;", "");
    lines.push("  @override");
    lines.push("  Widget build(BuildContext context) {");
    lines.push("    return CustomPaint(");
    lines.push("      size: Size(width, width * " + fmt(aspect, 4) + "),");
    lines.push("      painter: const " + painter + "(),");
    lines.push("    );");
    lines.push("  }");
    lines.push("}");
    return lines.join("\n") + "\n";
  }

  /* ---------- draw-on animation ---------- */

  function keyed(points) {
    // points: [[t, value]] with t in 0..1, nondecreasing. Drop repeats of the same time.
    var out = [];
    points.forEach(function (p) {
      var t = Math.max(0, Math.min(1, Number(p[0].toFixed(4))));
      if (out.length && t <= out[out.length - 1][0]) {
        if (t === out[out.length - 1][0] && out.length > 1) out[out.length - 1] = [t, p[1]];
        return;
      }
      out.push([t, p[1]]);
    });
    if (out[out.length - 1][0] !== 1) out.push([1, out[out.length - 1][1]]);
    return {
      keyTimes: out.map(function (p) { return String(p[0]); }).join(";"),
      values: out.map(function (p) { return String(p[1]); }).join(";"),
    };
  }

  /**
   * An SVG that draws every shape on, one after another, by animating stroke-dasharray from
   * "0 L" to "L 0" (svg_animate's renderer drops stroke-dashoffset, so that is the form that works
   * in Flutter as well as in a browser). Fills fade in at the end if `fillAfter`.
   * opts: {duration (s), loop, fillAfter, decimals}.
   */
  function drawOnSvg(model, opts) {
    var dec = opts.decimals != null ? opts.decimals : 2;
    var draw = Math.max(0.2, Number(opts.duration) || 2);
    var fade = opts.fillAfter ? Math.min(0.6, draw * 0.3) : 0;
    var hold = opts.loop ? 1 : 0;
    var total = draw + fade + hold;
    var vb = model.viewBox;
    var defaultWidth = Math.max(vb.w, vb.h) / 64;
    var lengths = model.shapes.map(function (s) { return pathLength(roundSegs(s.segs, dec)); });
    var sum = lengths.reduce(function (a, b) { return a + b; }, 0) || 1;
    var t = function (sec) { return sec / total; };
    var repeat = opts.loop ? 'repeatCount="indefinite"' : 'fill="freeze"';
    var dur = fmt(total, 2) + "s";
    var out = [];
    out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [vb.x, vb.y, vb.w, vb.h].map(function (v) { return fmt(v, 4); }).join(" ") + '" width="' + fmt(model.width || vb.w, 2) + '" height="' + fmt(model.height || vb.h, 2) + '">');
    var acc = 0;
    model.shapes.forEach(function (s, i) {
      var L = Math.ceil(lengths[i]) + 1;
      var start = (acc / sum) * draw;
      acc += lengths[i];
      var end = (acc / sum) * draw;
      var strokeColor = s.stroke || s.fill;
      var outlineOnly = !s.stroke;
      var sw = s.stroke ? s.strokeWidth : defaultWidth;
      var attrs = ' d="' + toPathData(s.segs, dec) + '"';
      if (s.fill && (opts.fillAfter || !outlineOnly)) {
        attrs += ' fill="' + cssHex(s.fill) + '"';
        if (s.evenOdd) attrs += ' fill-rule="evenodd"';
        attrs += ' fill-opacity="' + (opts.fillAfter ? 0 : fmt(s.fill[3], 3)) + '"';
      } else {
        attrs += ' fill="none"';
      }
      attrs += ' stroke="' + cssHex(strokeColor) + '"';
      if (strokeColor[3] < 1) attrs += ' stroke-opacity="' + fmt(strokeColor[3], 3) + '"';
      attrs += ' stroke-width="' + fmt(sw, dec) + '"';
      var cap = outlineOnly ? "round" : s.cap, join = outlineOnly ? "round" : s.join;
      if (cap !== "butt") attrs += ' stroke-linecap="' + cap + '"';
      if (join !== "miter") attrs += ' stroke-linejoin="' + join + '"';
      attrs += ' stroke-dasharray="0 ' + L + '"';
      out.push("  <path" + attrs + ">");
      var k = keyed([[0, "0 " + L], [t(start), "0 " + L], [t(end), L + " 0"], [1, L + " 0"]]);
      out.push('    <animate attributeName="stroke-dasharray" values="' + k.values + '" keyTimes="' + k.keyTimes + '" dur="' + dur + '" ' + repeat + "/>");
      if (opts.fillAfter && s.fill) {
        var kf = keyed([[0, 0], [t(draw), 0], [t(draw + fade), fmt(s.fill[3], 3)], [1, fmt(s.fill[3], 3)]]);
        out.push('    <animate attributeName="fill-opacity" values="' + kf.values + '" keyTimes="' + kf.keyTimes + '" dur="' + dur + '" ' + repeat + "/>");
        if (outlineOnly) {
          var a0 = fmt(strokeColor[3], 3);
          var ks = keyed([[0, a0], [t(draw), a0], [t(draw + fade), 0], [1, 0]]);
          out.push('    <animate attributeName="stroke-opacity" values="' + ks.values + '" keyTimes="' + ks.keyTimes + '" dur="' + dur + '" ' + repeat + "/>");
        }
      }
      out.push("  </path>");
    });
    out.push("</svg>");
    return out.join("\n");
  }

  /** The Flutter side of the draw-on animation, for the svg_animate package. */
  function toAnimateDart(model, opts, svg, version) {
    var name = className(opts && opts.name);
    var widget = name + "DrawOn";
    var constName = lowerFirst(name) + "DrawOnSvg";
    var lines = [];
    lines.push("// pubspec.yaml:");
    lines.push("//   dependencies:");
    lines.push("//     svg_animate: ^" + version);
    lines.push("");
    lines.push("import 'package:flutter/material.dart';");
    lines.push("import 'package:svg_animate/svg_animate.dart';");
    lines.push("");
    lines.push("/// The same artwork, drawn on stroke by stroke. It animates stroke-dasharray,");
    lines.push("/// not stroke-dashoffset, which the renderer does not draw.");
    lines.push("const String " + constName + " = r'''");
    lines.push(svg);
    lines.push("''';");
    lines.push("");
    lines.push("class " + widget + " extends StatelessWidget {");
    lines.push("  const " + widget + "({super.key, this.width = " + fmt(Math.min(model.width || model.viewBox.w, 512), 2) + ", this.controller});");
    lines.push("");
    lines.push("  final double width;");
    lines.push("");
    lines.push("  /// Optional: call controller.play() to draw it again" + (opts.loop ? "" : " after it finishes") + ".");
    lines.push("  final AnimatedSvgController? controller;");
    lines.push("");
    lines.push("  @override");
    lines.push("  Widget build(BuildContext context) {");
    lines.push("    return AnimatedSvgPicture.string(");
    lines.push("      " + constName + ",");
    lines.push("      width: width,");
    lines.push("      controller: controller,");
    lines.push("    );");
    lines.push("  }");
    lines.push("}");
    return lines.join("\n") + "\n";
  }

  /** The converted geometry as plain SVG, to compare with the original. */
  function staticSvg(model, decimals) {
    var vb = model.viewBox;
    var out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [vb.x, vb.y, vb.w, vb.h].map(function (v) { return fmt(v, 4); }).join(" ") + '">'];
    model.shapes.forEach(function (s) {
      var d = toPathData(s.segs, decimals);
      if (s.fill) out.push('<path d="' + d + '" fill="' + cssHex(s.fill) + '" fill-opacity="' + fmt(s.fill[3], 3) + '"' + (s.evenOdd ? ' fill-rule="evenodd"' : "") + "/>");
      if (s.stroke) out.push('<path d="' + d + '" fill="none" stroke="' + cssHex(s.stroke) + '" stroke-opacity="' + fmt(s.stroke[3], 3) + '" stroke-width="' + fmt(s.strokeWidth, decimals) + '" stroke-linecap="' + s.cap + '" stroke-linejoin="' + s.join + '" stroke-miterlimit="' + s.miter + '"/>');
    });
    out.push("</svg>");
    return out.join("");
  }

  var api = {
    parsePath: parsePath,
    arcToCubics: arcToCubics,
    parseTransform: parseTransform,
    multiply: multiply,
    transformSegs: transformSegs,
    parseColor: parseColor,
    dartColor: dartColor,
    shapeSegs: shapeSegs,
    hasArea: hasArea,
    convert: convert,
    samplePoints: samplePoints,
    pathLength: pathLength,
    toPathData: toPathData,
    toDart: toDart,
    drawOnSvg: drawOnSvg,
    toAnimateDart: toAnimateDart,
    staticSvg: staticSvg,
    className: className,
    fmt: fmt,
  };
  module.exports = api;
})();
