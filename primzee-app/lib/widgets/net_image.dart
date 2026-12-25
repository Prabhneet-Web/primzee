import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import 'package:primzee/services/api_service.dart';

/// A picture from the API, kept on the phone after the first load. Nothing shows when it can't load.
class NetImage extends StatelessWidget {
  const NetImage(
    this.url, {
    super.key,
    this.fit = BoxFit.cover,
    this.label,
    this.alignment = Alignment.center,
    this.width,
  });

  final String url;
  final BoxFit fit;

  /// Which part of the picture stays in view when it is cropped (the website's object-position).
  final Alignment alignment;

  /// What the picture shows, for screen readers; null when it only decorates.
  final String? label;

  /// How wide it shows, for small pictures in a long list: kept in memory at that size, not the photo's own.
  final double? width;

  @override
  Widget build(BuildContext context) {
    if (url.isEmpty) return const SizedBox.shrink();
    return Semantics(
      image: label != null,
      label: label,
      excludeSemantics: true,
      child: CachedNetworkImage(
        imageUrl: ApiService.reachable(url),
        fit: fit,
        alignment: alignment,
        memCacheWidth: width == null ? null : (width! * MediaQuery.devicePixelRatioOf(context)).ceil(),
        width: double.infinity,
        height: double.infinity,
        fadeInDuration: const Duration(milliseconds: 150),
        errorWidget: (_, _, _) => const SizedBox.shrink(),
      ),
    );
  }
}
