import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

/// The website's announcement strip on Home: the words of the "Announcement strip" banners staff place in Admin ›
/// Banners (one or two), on a thin plum band.
class AnnouncementStrip extends StatelessWidget {
  const AnnouncementStrip(this.lines, {super.key});

  final List<String> lines;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      child: Container(
        width: double.infinity,
        color: c.plum,
        padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen, vertical: 10),
        child: Text(
          lines.join('  ·  '),
          textAlign: TextAlign.center,
          style: context.text.labelMedium.copyWith(color: c.onBand),
        ),
      ),
    );
  }
}
