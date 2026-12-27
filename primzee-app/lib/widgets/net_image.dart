import 'dart:math';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import 'package:primzee/services/api_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';

/// A picture from the API, kept on the phone after the first load: a quiet grey until it's here, then a short fade.
/// Nothing shows when it can't load. The live shop's pictures come from the website at the size they show (a face is
/// 185 KB as uploaded, 19 KB on a card), and as they were uploaded when the website doesn't answer.
class NetImage extends StatelessWidget {
  const NetImage(
    this.url, {
    super.key,
    this.fit = BoxFit.cover,
    this.label,
    this.alignment = Alignment.center,
    this.width,
  }) : tall = false;

  /// As wide as [width] and as high as the photo makes it, for a place that lays it out itself ([PlacedPhoto]).
  const NetImage.tall(this.url, {super.key, required double this.width, this.label})
    : fit = BoxFit.fitWidth,
      alignment = Alignment.center,
      tall = true;

  final String url;
  final BoxFit fit;

  /// Which part of the picture stays in view when it is cropped (the website's object-position).
  final Alignment alignment;

  /// What the picture shows, for screen readers; null when it only decorates.
  final String? label;

  /// How wide it shows, where that's known; otherwise it measures its place.
  final double? width;
  final bool tall;

  /// The widths the website makes (its next.config); it refuses any other.
  static const _widths = [32, 48, 64, 96, 128, 256, 384, 640, 828, 1080, 1400];
  static int widthFor(double pixels) => _widths.firstWhere((w) => w >= pixels, orElse: () => _widths.last);

  /// [url] made [width] pixels wide by the website, or null when it doesn't do that: a website on http (this Mac), or a
  /// picture that isn't the shop's own.
  static String? resized(String url, int width, {String site = ApiService.site, String api = ApiService.base}) {
    final shop = Uri.parse(site), from = Uri.tryParse(url);
    if (shop.scheme != 'https' || from == null || from.scheme != 'https') return null;
    final own =
        from.host == 'cdn.${shop.host.replaceFirst('www.', '')}' ||
        (from.host == Uri.parse(api).host && from.path.startsWith('/media/'));
    return own ? '$site/_next/image?url=${Uri.encodeComponent(url)}&w=$width&q=65' : null;
  }

  /// The picture [width] wide on the screen, as [build] asks for it.
  static ImageProvider sized(BuildContext context, String url, double width) {
    final own = ApiService.reachable(url), w = widthFor(width * MediaQuery.devicePixelRatioOf(context));
    final small = resized(own, w);
    return ResizeImage(CachedNetworkImageProvider(small ?? own, headers: small == null ? null : _webp), width: w);
  }

  /// Fetches a picture that shows next, [width] wide on the screen, so it's there at once. False: it didn't come.
  static Future<bool> ahead(BuildContext context, String url, double width) async {
    Future<bool> come(ImageProvider picture) async {
      var came = true;
      await precacheImage(picture, context, onError: (_, _) => came = false);
      return came;
    }

    if (await come(sized(context, url, width))) return true;
    // As [build]: the picture as it was uploaded, when the website doesn't answer.
    if (!context.mounted) return false;
    final own = ApiService.reachable(url), w = widthFor(width * MediaQuery.devicePixelRatioOf(context));
    return resized(own, w) != null && await come(ResizeImage(CachedNetworkImageProvider(own), width: w));
  }

  static const _webp = {'Accept': 'image/webp'};

  @override
  Widget build(BuildContext context) {
    if (url.isEmpty) return const SizedBox.shrink();
    final own = ApiService.reachable(url), fade = AppMotion.of(context, const Duration(milliseconds: 200));
    Widget load(String from, int cache, {Widget otherwise = const SizedBox.shrink()}) => CachedNetworkImage(
      imageUrl: from,
      httpHeaders: from == own ? null : _webp,
      fit: fit,
      alignment: alignment,
      memCacheWidth: cache,
      width: tall ? width : double.infinity,
      height: tall ? null : double.infinity,
      fadeInDuration: fade,
      fadeOutDuration: fade,
      // A product shown whole has a ground of its own.
      placeholder: fit == BoxFit.cover ? (_, _) => ColoredBox(color: context.colors.surface) : null,
      errorWidget: (_, _, _) => otherwise,
    );
    Widget at(double shown) {
      final w = widthFor(shown * MediaQuery.devicePixelRatioOf(context)), small = resized(own, w);
      return small == null ? load(own, w) : load(small, w, otherwise: load(own, w));
    }

    return Semantics(
      image: label != null,
      label: label,
      excludeSemantics: true,
      child: width != null
          ? at(width!)
          // Cropped, a photo is as wide as its place or, upright, about as wide as the place is high.
          : LayoutBuilder(builder: (_, box) => at(max(_known(box.maxWidth), _known(box.maxHeight)))),
    );
  }

  static double _known(double side) => side.isFinite ? side : 0;
}
