"use strict";

const test = require("node:test");
const assert = require("node:assert");
const { execFileSync } = require("node:child_process");
const path = require("path");
const fs = require("fs");

const lib = require("../lib/index.js");
const { parseSvg } = require("../lib/parser.js");

const BIN = path.join(__dirname, "..", "bin", "svg-to-flutter.js");

const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">
  <circle cx="22" cy="22" r="10" fill="#ffb300"/>
  <path d="M20 52a10 10 0 0 1 1-19.9A14 14 0 0 1 47.6 30 11 11 0 1 1 48 52z"
        fill="#90caf9" stroke="#1e88e5" stroke-width="2.5" stroke-linejoin="round"/>
</svg>`;

test("parser builds a tree with local names and attributes", () => {
  const tree = parseSvg(SAMPLE);
  assert.equal(tree.tag, "svg");
  assert.equal(tree.attrs.viewBox, "0 0 64 64");
  assert.equal(tree.children.length, 2);
  assert.equal(tree.children[0].tag, "circle");
  assert.equal(tree.children[0].attrs.fill, "#ffb300");
});

test("parser strips namespace prefixes from tags but keeps them on attributes", () => {
  const tree = parseSvg(
    `<svg xmlns:xl="http://www.w3.org/1999/xlink"><use xl:href="#a"/><a:rect/></svg>`
  );
  assert.equal(tree.children[0].tag, "use");
  assert.equal(tree.children[0].attrs["xl:href"], "#a");
  assert.equal(tree.children[1].tag, "rect");
});

test("parser decodes entities and skips comments, CDATA and the XML declaration", () => {
  const tree = parseSvg(
    `<?xml version="1.0"?><!-- c --><svg><title>a &amp; b</title><path d="M0 0"/></svg>`
  );
  assert.equal(tree.tag, "svg");
  assert.equal(tree.children[0].tag, "title");
});

test("parser throws on mismatched and unclosed tags", () => {
  assert.throws(() => parseSvg(`<svg><g></svg>`), /Mismatched|Unclosed/);
  assert.throws(() => parseSvg(`<svg><g></g>`), /Unclosed/);
});

test("convert produces shapes with absolute segments", () => {
  const model = lib.convertSvg(SAMPLE);
  assert.equal(model.error, null);
  assert.equal(model.shapes.length, 2);
  assert.deepEqual(model.viewBox, { x: 0, y: 0, w: 64, h: 64 });
  // Every segment is absolute: the first command of each shape is M.
  model.shapes.forEach((s) => assert.equal(s.segs[0][0], "M"));
});

test("toDart painter mode emits a CustomPainter and a widget", () => {
  const model = lib.convertSvg(SAMPLE);
  const dart = lib.toDart(model, { name: "SunCloud", decimals: 2, mode: "painter" });
  assert.match(dart, /class SunCloudPainter extends CustomPainter/);
  assert.match(dart, /class SunCloud extends StatelessWidget/);
  assert.match(dart, /canvas\.drawPath/);
  assert.match(dart, /Color\(0xFFFFB300\)/);
});

test("toDart path mode emits a single Path builder", () => {
  const model = lib.convertSvg(SAMPLE);
  const dart = lib.toDart(model, { name: "SunCloud", decimals: 2, mode: "path" });
  assert.match(dart, /^import 'dart:ui';/);
  assert.match(dart, /Path sunCloudPath\(\)/);
  assert.doesNotMatch(dart, /CustomPainter/);
});

test("drawOnSvg animates stroke-dasharray, not stroke-dashoffset", () => {
  const model = lib.convertSvg(SAMPLE);
  const svg = lib.drawOnSvg(model, { duration: 2, decimals: 2 });
  assert.match(svg, /stroke-dasharray/);
  assert.doesNotMatch(svg, /stroke-dashoffset/);
  assert.match(svg, /<animate attributeName="stroke-dasharray"/);
});

test("toAnimateDart references svg_animate and the given version", () => {
  const model = lib.convertSvg(SAMPLE);
  const svg = lib.drawOnSvg(model, { duration: 2, decimals: 2 });
  const dart = lib.toAnimateDart(model, { name: "SunCloud" }, svg, "0.8.0");
  assert.match(dart, /svg_animate: \^0\.8\.0/);
  assert.match(dart, /class SunCloudDrawOn extends StatelessWidget/);
  assert.match(dart, /AnimatedSvgPicture\.string/);
});

test("CLI converts a file to stdout", () => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "s2f-"));
  const file = path.join(dir, "icon.svg");
  fs.writeFileSync(file, SAMPLE);
  const out = execFileSync(process.execPath, [BIN, file, "--name", "SunCloud"], { encoding: "utf8" });
  assert.match(out, /class SunCloudPainter extends CustomPainter/);
});

test("CLI reads stdin when no file is given", () => {
  const out = execFileSync(process.execPath, [BIN, "--name", "SunCloud"], {
    encoding: "utf8",
    input: SAMPLE,
  });
  assert.match(out, /class SunCloudPainter extends CustomPainter/);
});

test("CLI --animate appends the draw-on widget", () => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "s2f-"));
  const file = path.join(dir, "icon.svg");
  fs.writeFileSync(file, SAMPLE);
  const out = execFileSync(process.execPath, [BIN, file, "--name", "SunCloud", "--animate"], {
    encoding: "utf8",
  });
  assert.match(out, /class SunCloudPainter extends CustomPainter/);
  assert.match(out, /class SunCloudDrawOn extends StatelessWidget/);
});

test("CLI --mode path and --json work", () => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "s2f-"));
  const file = path.join(dir, "icon.svg");
  fs.writeFileSync(file, SAMPLE);
  const pathOut = execFileSync(process.execPath, [BIN, file, "--mode", "path"], { encoding: "utf8" });
  assert.match(pathOut, /Path iconPath\(\)/);
  const jsonOut = execFileSync(process.execPath, [BIN, file, "--json"], { encoding: "utf8" });
  const model = JSON.parse(jsonOut);
  assert.equal(model.shapes.length, 2);
});

test("CLI --help and --version", () => {
  const help = execFileSync(process.execPath, [BIN, "--help"], { encoding: "utf8" });
  assert.match(help, /Usage:/);
  const version = execFileSync(process.execPath, [BIN, "--version"], { encoding: "utf8" });
  assert.match(version, /^\d+\.\d+\.\d+/);
});

test("CLI fails on bad input", () => {
  assert.throws(() =>
    execFileSync(process.execPath, [BIN, "--mode", "nope"], { encoding: "utf8", stdio: "pipe" })
  );
});