import 'dart:convert';
import 'dart:math' show max;

import 'package:flutter/services.dart';

/// Where the eyes, the frame or the lens is in each catalogue photo, as shares of its width and height: the website's
/// own lists (`make words` copies its lib/eyes.json and pdp/measured.json), read once at the start, so a crop knows its
/// place at once. A photo is found by its folder and file name.
/// ponytail: the lists ship inside the build; a photo changed after it gets the usual place until the next build.
abstract final class PhotoPoints {
  static Map<String, dynamic> _at = const {};

  static Future<void> load() async => _at = {
    for (final file in const ['eyes', 'measured'])
      ...jsonDecode(await rootBundle.loadString('assets/words/$file.json')) as Map<String, dynamic>,
  };

  static List<double> _of(String group, String url) {
    final path = url.split(RegExp('[?#]')).first.split('/');
    final key = path.sublist(max(0, path.length - 2)).join('/').replaceFirst(RegExp(r'\.\w+$'), '');
    return [...?(_at[group] as Map?)?[key] as List?].map((n) => (n as num).toDouble()).toList();
  }

  /// An eye close-up: the iris's centre and radius (a share of the width); the usual place for a photo not in the list.
  /// `flip`: it's the other eye.
  static ({Offset at, double r, bool flip}) irisOf(String url) => switch (_of('eyes', url)) {
    [final x, final y, final r, ...final rest] => (at: Offset(x, y), r: r, flip: rest.isNotEmpty),
    _ => (at: const Offset(.5, .555), r: .195, flip: false),
  };

  /// A face: both pupils, the left one in the picture first. `most`: how wide it can go, as a share of its place, before
  /// the arm of the frame she wears is cut by the edge. Null: nobody measured it.
  static ({Offset left, Offset right, double most})? pupilsOf(String url) => switch (_of('faces', url)) {
    [final x, final y, final x2, final y2, ...final arm] => (
      left: Offset(x, y),
      right: Offset(x2, y2),
      most: arm.isEmpty ? double.infinity : .49 / ((x + x2) / 2 - arm.first),
    ),
    _ => null,
  };

  /// A packshot of a frame or a lash: its centre and its width. Null: nobody measured it.
  static ({Offset at, double w})? itemOf(String url) => switch (_of('items', url)) {
    [final x, final y, final w, ...] => (at: Offset(x, y), w: w),
    _ => null,
  };

  /// The product's own edges, for its drawings. 'fronts': the left lens's two edges and the start of the right one;
  /// 'sides': the hinge and the tip; 'lenses': a contact lens's two ends (x, y, x, y) and its rim's rise.
  /// Empty: nobody measured it.
  static List<double> edgesOf(String group, String url) => _of(group, url);
}
