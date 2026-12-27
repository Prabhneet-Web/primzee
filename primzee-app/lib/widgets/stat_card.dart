import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';

/// A figure at a glance, as the website's account strip: its icon and name, the figure in Playfair and a small line
/// under it (and a warning in plum). Opens its page.
class StatCard extends StatelessWidget {
  const StatCard({
    super.key,
    required this.icon,
    required this.label,
    required this.value,
    this.note,
    this.warning,
    this.onTap,
  });

  final IconData icon;
  final String label, value;
  final String? note;

  /// Under the note in plum: something about to expire.
  final String? warning;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Material(
      color: c.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: BorderSide(color: c.line),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 2,
            children: [
              Row(
                spacing: 8,
                children: [
                  Icon(icon, size: 18, color: c.accent),
                  Expanded(
                    child: Text(
                      label,
                      style: context.text.bodyMedium.copyWith(color: c.textSecondary, fontWeight: FontWeight.w600),
                    ),
                  ),
                ],
              ),
              // Shrunk to fit, never split: at the largest text "QAR 80" read as "QAR 8" over "0".
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Text(value, style: context.text.headlineMedium.copyWith(fontSize: 24.sp, height: 1.3)),
              ),
              if (note != null) Text(note!, style: context.text.bodySmall.copyWith(color: c.muted, height: 1.4)),
              if (warning != null)
                Text(
                  warning!,
                  style: context.text.bodySmall.copyWith(color: c.accent, fontWeight: FontWeight.w600, height: 1.4),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
