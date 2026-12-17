import 'dart:ui';

/// An SVG path's `d` as a Flutter path: M L H V Q C S A Z, absolute and relative, the commands the website's line
/// drawings use (components/shapes.tsx), so the app draws them from the same strings.
Path svgPath(String d) {
  final tokens = RegExp(r'[MmLlHhVvQqCcSsAaZz]|-?(?:\d+\.?\d*|\.\d+)').allMatches(d).map((m) => m[0]!).toList();
  final path = Path();
  var at = 0, command = 'M';
  var x = 0.0, y = 0.0, startX = 0.0, startY = 0.0, lastX = 0.0, lastY = 0.0; // lastX/Y: the previous C's 2nd control
  double n() => double.parse(tokens[at++]);
  while (at < tokens.length) {
    if (RegExp('[A-Za-z]').hasMatch(tokens[at])) command = tokens[at++];
    final rel = command == command.toLowerCase();
    final ox = rel ? x : 0.0, oy = rel ? y : 0.0;
    switch (command.toUpperCase()) {
      case 'M':
        x = ox + n();
        y = oy + n();
        path.moveTo(x, y);
        (startX, startY) = (x, y);
        command = rel ? 'l' : 'L'; // more pairs after a move are lines
      case 'L':
        x = ox + n();
        y = oy + n();
        path.lineTo(x, y);
      case 'H':
        x = ox + n();
        path.lineTo(x, y);
      case 'V':
        y = oy + n();
        path.lineTo(x, y);
      case 'Q':
        final cx = ox + n(), cy = oy + n();
        x = ox + n();
        y = oy + n();
        path.quadraticBezierTo(cx, cy, x, y);
      case 'C' || 'S':
        final smooth = command.toUpperCase() == 'S';
        final c1x = smooth ? 2 * x - lastX : ox + n(), c1y = smooth ? 2 * y - lastY : oy + n();
        lastX = ox + n();
        lastY = oy + n();
        x = ox + n();
        y = oy + n();
        path.cubicTo(c1x, c1y, lastX, lastY, x, y);
        continue; // keeps lastX/Y for a following S
      case 'A':
        final rx = n(), ry = n(), rotation = n(), large = n() == 1, sweep = n() == 1;
        x = ox + n();
        y = oy + n();
        path.arcToPoint(
          Offset(x, y),
          radius: Radius.elliptical(rx, ry),
          rotation: rotation,
          largeArc: large,
          clockwise: sweep,
        );
      case 'Z':
        path.close();
        (x, y) = (startX, startY);
    }
    (lastX, lastY) = (x, y); // a S after anything but a curve mirrors nothing
  }
  return path;
}
