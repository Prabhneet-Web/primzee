import 'dart:math';

import 'package:flutter/rendering.dart';

/// The placing itself: the photo at the wanted width, larger if one of the box's edges would show past it, then moved
/// so that its point lies on the box's.
class RenderPhotoPlace extends RenderShiftedBox {
  RenderPhotoPlace({required this.at, required this.to, required this.width, required this.cover}) : super(null);

  Offset at, to;
  double width;
  bool cover;

  /// How large the photo must be, in boxes, to reach both edges on either side of its point.
  static double _reach(double at, double to) => max(to / at, (1 - to) / (1 - at)) * 1.005; // a hair over: no seam

  @override
  void performLayout() {
    size = constraints.biggest;
    final photo = child!;
    var wide = size.width * (cover ? max(width, _reach(at.dx, to.dx)) : width);
    photo.layout(BoxConstraints.tightFor(width: wide), parentUsesSize: true);
    final short = size.height * _reach(at.dy, to.dy) / photo.size.height; // infinite until it's loaded
    if (cover && short.isFinite && short > 1) {
      wide *= short;
      photo.layout(BoxConstraints.tightFor(width: wide), parentUsesSize: true);
    }
    (photo.parentData! as BoxParentData).offset = Offset(
      to.dx * size.width - at.dx * wide,
      to.dy * size.height - at.dy * photo.size.height,
    );
  }
}
