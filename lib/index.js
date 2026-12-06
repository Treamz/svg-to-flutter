"use strict";

const { parseSvg } = require("./parser.js");
const api = require("./svg-to-flutter.js");

/**
 * Parses SVG markup and converts it in one step. Returns the model that
 * toDart, drawOnSvg, toAnimateDart and staticSvg take.
 */
function convertSvg(markup) {
  return api.convert(parseSvg(markup));
}

module.exports = Object.assign({}, api, {
  parseSvg: parseSvg,
  convertSvg: convertSvg,
});