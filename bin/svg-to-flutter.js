#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { parseSvg } = require("../lib/parser.js");
const api = require("../lib/svg-to-flutter.js");

const VERSION = require("../package.json").version;
const SVG_ANIMATE_VERSION = "0.8.0";

const HELP = `svg-to-flutter ${VERSION} — SVG to Flutter CustomPainter, Path and draw-on animation

Usage:
  svg-to-flutter [options] [file.svg]
  cat icon.svg | svg-to-flutter [options]

Reads an SVG file (or stdin when no file is given) and writes Flutter code.

Options:
  -n, --name <name>        Class name (default: from the file name, or "MyIcon")
  -d, --decimals <n>       Decimal places in the output, 0–6 (default: 2)
  -m, --mode <mode>        "painter" (CustomPainter + widget) or "path" (Path builder only)
                           (default: painter)
  -a, --animate            Also emit the draw-on animation: the animated SVG and the
                           svg_animate widget that plays it
      --duration <s>       Draw-on duration in seconds (default: 2)
      --loop               Loop the animation
      --fill-after         Fade fills in after the lines are drawn
      --svg-animate <v>    svg_animate version written in the pubspec comment
                           (default: ${SVG_ANIMATE_VERSION})
  -o, --out <file>         Write the output to a file instead of stdout
      --json               Print the converted model as JSON instead of Dart
  -h, --help               Show this help
  -v, --version            Show the version

Examples:
  svg-to-flutter icon.svg
  svg-to-flutter icon.svg --name MyIcon --mode path
  svg-to-flutter icon.svg --animate --fill-after -o icon_flutter.dart
  cat icon.svg | svg-to-flutter --name MyIcon
`;

function fail(msg) {
  process.stderr.write("svg-to-flutter: " + msg + "\n");
  process.exit(1);
}

function parseArgs(argv) {
  const opts = {
    name: null,
    decimals: 2,
    mode: "painter",
    animate: false,
    duration: 2,
    loop: false,
    fillAfter: false,
    svgAnimate: SVG_ANIMATE_VERSION,
    out: null,
    json: false,
    help: false,
    version: false,
    file: null,
  };
  const needsValue = {
    name: 1, decimals: 1, mode: 1, duration: 1, svgAnimate: 1, out: 1,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    let key = null, inline = null;
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) { key = a.slice(2, eq); inline = a.slice(eq + 1); }
      else key = a.slice(2);
    } else if (a.startsWith("-") && a.length > 1) {
      const short = { n: "name", d: "decimals", m: "mode", a: "animate", o: "out", h: "help", v: "version" };
      key = short[a.slice(1)];
      if (!key) fail("unknown option " + a);
      if (needsValue[key] && a.length > 2) inline = a.slice(2);
    } else {
      if (opts.file != null) fail("more than one input file: " + opts.file + " and " + a);
      opts.file = a;
      continue;
    }
    switch (key) {
      case "name": opts.name = inline != null ? inline : argv[++i]; break;
      case "decimals": opts.decimals = Number(inline != null ? inline : argv[++i]); break;
      case "mode": opts.mode = inline != null ? inline : argv[++i]; break;
      case "animate": opts.animate = true; break;
      case "duration": opts.duration = Number(inline != null ? inline : argv[++i]); break;
      case "loop": opts.loop = true; break;
      case "fill-after": opts.fillAfter = true; break;
      case "svg-animate": opts.svgAnimate = inline != null ? inline : argv[++i]; break;
      case "out": opts.out = inline != null ? inline : argv[++i]; break;
      case "json": opts.json = true; break;
      case "help": opts.help = true; break;
      case "version": opts.version = true; break;
      default: fail("unknown option --" + key);
    }
    if (needsValue[key] && inline == null && i >= argv.length) fail("option --" + key + " needs a value");
  }
  if (opts.mode !== "painter" && opts.mode !== "path") fail("mode must be \"painter\" or \"path\", got \"" + opts.mode + "\"");
  if (!isFinite(opts.decimals)) fail("decimals must be a number");
  opts.decimals = Math.max(0, Math.min(6, Math.round(opts.decimals)));
  if (!isFinite(opts.duration) || opts.duration <= 0) fail("duration must be a positive number");
  return opts;
}

function readInput(file) {
  if (file) return fs.readFileSync(file, "utf8");
  // stdin: read everything synchronously when it is a pipe or a file.
  if (process.stdin.isTTY) return null;
  try {
    return fs.readFileSync(0, "utf8");
  } catch (e) {
    return null;
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(HELP); return; }
  if (opts.version) { process.stdout.write(VERSION + "\n"); return; }

  const markup = readInput(opts.file);
  if (markup == null || !markup.trim()) {
    fail("no SVG input: give a file or pipe one on stdin (see --help)");
  }

  let tree;
  try {
    tree = parseSvg(markup);
  } catch (e) {
    fail("could not parse the SVG: " + e.message);
  }

  const model = api.convert(tree);
  if (model.error) fail(model.error);

  let name = opts.name;
  if (!name) {
    if (opts.file) name = path.basename(opts.file, path.extname(opts.file));
    else name = "MyIcon";
  }

  let output;
  if (opts.json) {
    output = JSON.stringify(model, null, 2) + "\n";
  } else {
    const dartOpts = { name: name, decimals: opts.decimals, mode: opts.mode };
    output = api.toDart(model, dartOpts);
    if (opts.animate) {
      const animSvg = api.drawOnSvg(model, {
        duration: opts.duration,
        loop: opts.loop,
        fillAfter: opts.fillAfter,
        decimals: opts.decimals,
      });
      output +=
        "\n// ─────────────────────────────────────────────────────────────\n" +
        "// Draw-on animation (svg_animate)\n" +
        "// ─────────────────────────────────────────────────────────────\n\n" +
        api.toAnimateDart(model, { name: name, loop: opts.loop }, animSvg, opts.svgAnimate);
    }
  }

  if (opts.out) {
    fs.writeFileSync(opts.out, output);
    process.stderr.write("wrote " + opts.out + "\n");
  } else {
    process.stdout.write(output);
  }

  // Report what was skipped or approximated, so the user knows.
  const notes = [];
  Object.keys(model.skipped).forEach((k) => notes.push(k + " ×" + model.skipped[k]));
  model.notes.forEach((t) => notes.push(t));
  if (notes.length && !opts.json) {
    process.stderr.write("\nnotes:\n");
    notes.forEach((t) => process.stderr.write("  - " + t + "\n"));
  }
}

main();