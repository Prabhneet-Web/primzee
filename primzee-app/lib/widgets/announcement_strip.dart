import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

/// The website's announcement strip, at the top of Home: the first "Announcement strip" line staff wrote in Admin ›
/// Banners, on a thin plum band.
class AnnouncementStrip extends StatelessWidget {
  const AnnouncementStrip(this.line, {super.key});

  final String line;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      child: Container(
        constraints: const BoxConstraints(minHeight: 28),
        color: c.plum,
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen, vertical: 4),
        child: Text(
          line,
          textAlign: TextAlign.center,
          style: context.text.bodySmall.copyWith(color: c.onBand, fontWeight: FontWeight.w500, height: 1.4),
        ),
      ),
    );
  }
}
