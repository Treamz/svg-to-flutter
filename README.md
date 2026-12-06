# svg-to-flutter

Convert an SVG into Flutter code from the terminal or from JavaScript:

- a **CustomPainter** that draws every shape as a `Path` with the SVG's own
  fills and strokes, plus a widget that wraps it in `CustomPaint`;
- a **raw Path builder** — every shape as one `Path` in viewBox units, no paint;
- a **draw-on animation** — the same artwork as an animated SVG that plays in
  [svg_animate](https://pub.dev/packages/svg_animate), animating
  `stroke-dasharray` (the form that survives its renderer) instead of
  `stroke-dashoffset`.

Arcs become cubic Béziers, `transform` attributes (including nested groups) are
baked into the coordinates, and styles are resolved the way SVG inherits them.
The same engine powers the [web converter on treamz.me](https://treamz.me/tools/svg-to-flutter).

## Install

```sh
npm install --global svg-to-flutter
```

or run it without installing:

```sh
npx svg-to-flutter icon.svg
```

## Usage

```sh
svg-to-flutter icon.svg                      # CustomPainter + widget, to stdout
svg-to-flutter icon.svg --name MyIcon        # set the class name
svg-to-flutter icon.svg --mode path          # a Path builder function only
svg-to-flutter icon.svg --animate            # also emit the draw-on animation
svg-to-flutter icon.svg --animate --fill-after --loop -o icon_flutter.dart
cat icon.svg | svg-to-flutter --name MyIcon  # read from stdin
svg-to-flutter icon.svg --json               # the converted model, for tooling
```

Options:

| Option | Meaning |
|---|---|
| `-n, --name <name>` | Class name (default: from the file name, or `MyIcon`) |
| `-d, --decimals <n>` | Decimal places in the output, 0–6 (default: 2) |
| `-m, --mode <mode>` | `painter` (default) or `path` |
| `-a, --animate` | Also emit the draw-on animation (SVG + svg_animate widget) |
| `--duration <s>` | Draw-on duration in seconds (default: 2) |
| `--loop` | Loop the animation |
| `--fill-after` | Fade fills in after the lines are drawn |
| `--svg-animate <v>` | svg_animate version in the pubspec comment (default: 0.8.0) |
| `-o, --out <file>` | Write to a file instead of stdout |
| `--json` | Print the converted model as JSON |

What it does **not** convert: gradients (drawn with their first stop color),
text, masks, filters, `clipPath`, CSS in a `<style>` element, and dashed
strokes (they come out solid, since Flutter's `Paint` has no dash pattern).
The CLI lists everything it skipped or approximated on stderr.

## Library

```js
const { convertSvg, toDart, drawOnSvg, toAnimateDart } = require("svg-to-flutter");

const model = convertSvg(fs.readFileSync("icon.svg", "utf8"));
const dart = toDart(model, { name: "MyIcon", decimals: 2, mode: "painter" });

const animSvg = drawOnSvg(model, { duration: 2, fillAfter: true });
const animDart = toAnimateDart(model, { name: "MyIcon" }, animSvg, "0.8.0");
```

`convertSvg` returns a model with `viewBox`, `width`, `height`, `shapes`
(each with absolute `segs`, `fill`, `stroke`, `strokeWidth`, `evenOdd`,
`cap`, `join`, `miter`), `skipped`, `notes` and `error`. The lower-level
`parseSvg`, `convert`, `toPathData`, `staticSvg` and the geometry helpers
(`parsePath`, `arcToCubics`, `parseTransform`, `parseColor`, …) are exported
too.

## Example

Given a sun-and-cloud icon:

```sh
svg-to-flutter sun-cloud.svg --name SunCloud
```

```dart
import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Draws the SVG (viewBox 0 0 64 64) scaled to fit the canvas.
class SunCloudPainter extends CustomPainter {
  const SunCloudPainter();

  @override
  void paint(Canvas canvas, Size size) {
    // Fit the viewBox into the canvas, centered, keeping its aspect ratio.
    final scale = math.min(size.width / 64, size.height / 64);
    canvas.save();
    canvas.translate((size.width - 64 * scale) / 2, (size.height - 64 * scale) / 2);
    canvas.scale(scale);

    // <circle>
    final path0 = Path()
      ..moveTo(32, 22)
      ..cubicTo(32, 27.52, 27.52, 32, 22, 32)
      // …
      ..close();
    canvas.drawPath(path0, Paint()..color = const Color(0xFFFFB300));
    // …
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
```

## Links

- Web converter: https://treamz.me/tools/svg-to-flutter
- svg_animate (the draw-on player): https://pub.dev/packages/svg_animate
- Author: https://treamz.me

## License

BSD 3-Clause. See [LICENSE](LICENSE).