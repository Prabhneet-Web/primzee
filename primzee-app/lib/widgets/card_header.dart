import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// The top of a saved-item panel (an address, a prescription, a reminder): its icon in plum on a white circle, the
/// name, a line under it, and a small tag on the end ("Default", "Paused").
class CardHeader extends StatelessWidget {
  const CardHeader({super.key, required this.icon, required this.title, this.subtitle, this.tag, this.quiet = false});

  final IconData icon;
  final String title;
  final String? subtitle, tag;

  /// The tag in grey (paused) rather than plum.
  final bool quiet;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, tone = quiet ? c.muted : c.accent;
    return Row(
      spacing: 12,
      children: [
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: c.hover, shape: BoxShape.circle),
          child: Icon(icon, size: 20, color: c.accent),
        ),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 1,
            children: [
              Text(title, style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, height: 1.35)),
              if (subtitle != null) Text(subtitle!, style: context.text.bodySmall.copyWith(color: c.muted)),
            ],
          ),
        ),
        if (tag != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: tone.withValues(alpha: .1),
              borderRadius: BorderRadius.circular(AppRadius.pill),
            ),
            child: Text(caps(tag!), style: context.text.labelSmall.copyWith(color: tone, fontSize: 11)),
          ),
      ],
    );
  }
}
