import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// The top of a saved item's card (an address, a prescription, a reminder): its name, and a small tag at the end
/// ("Default", "Paused").
class CardHeader extends StatelessWidget {
  const CardHeader(this.title, {super.key, this.tag});

  final String title;
  final String? tag;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // The tag goes under a long name, or at large text.
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 12,
      runSpacing: 6,
      children: [
        Semantics(header: true, child: Text(title, style: context.text.titleLarge.copyWith(height: 1.3))),
        if (tag != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(color: c.hover, borderRadius: BorderRadius.circular(AppRadius.pill)),
            child: Text(
              tag!,
              style: context.text.labelSmall.copyWith(color: c.textSecondary, fontWeight: FontWeight.w600),
            ),
          ),
      ],
    );
  }
}
