import 'package:flutter/widgets.dart';

import 'package:primzee/widgets/render_photo_place.dart';

/// Lays a photo out for [PlacedPhoto] (see there): only once it's loaded is it known how high it is.
class PhotoPlace extends SingleChildRenderObjectWidget {
  const PhotoPlace({
    super.key,
    required this.at,
    required this.to,
    required this.width,
    required this.cover,
    required Widget super.child,
  });

  final Offset at, to;
  final double width;
  final bool cover;

  @override
  RenderPhotoPlace createRenderObject(BuildContext context) =>
      RenderPhotoPlace(at: at, to: to, width: width, cover: cover);

  @override
  void updateRenderObject(BuildContext context, RenderPhotoPlace renderObject) {
    if (renderObject.at == at && renderObject.to == to && renderObject.width == width && renderObject.cover == cover) {
      return;
    }
    renderObject
      ..at = at
      ..to = to
      ..width = width
      ..cover = cover
      ..markNeedsLayout();
  }
}
