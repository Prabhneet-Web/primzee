import 'package:flutter/widgets.dart';

/// Two pupils that open: circles round [at] (shares of the box) growing from nothing to past every corner as [open]
/// goes from 0 to 1.
class PupilsClipper extends CustomClipper<Path> {
  const PupilsClipper(this.open, this.at);

  final double open;
  final List<Offset> at;

  @override
  Path getClip(Size size) {
    final path = Path();
    for (final p in at) {
      path.addOval(
        Rect.fromCircle(
          center: Offset(p.dx * size.width, p.dy * size.height),
          radius: open * (size.width + size.height),
        ),
      );
    }
    return path;
  }

  @override
  bool shouldReclip(PupilsClipper old) => old.open != open || old.at != at;
}
