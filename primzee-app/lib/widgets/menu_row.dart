import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// A link row as the website's: a soft grey card, its icon in plum on a white circle, the words (and a line under
/// them), something on the end (a value) and an arrow when it opens a page.
class MenuRow extends StatelessWidget {
  const MenuRow({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.trailing,
    this.onTap,
    this.danger = false,
    this.grouped = false,
    this.opens = true,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool danger;

  /// In a [MenuGroup]: the group is the box, the icon has no circle and the row is a little lower.
  final bool grouped;

  /// A tap opens a page; false: it does something (Sign out), without the arrow.
  final bool opens;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, tone = danger ? c.error : c.accent;
    final mark = Icon(icon, size: 20, color: tone);
    final row = InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: grouped ? 56 : 64),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            spacing: 14,
            children: [
              grouped
                  ? mark
                  : Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(color: c.hover, shape: BoxShape.circle),
                      child: mark,
                    ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 2,
                  children: [
                    Text(
                      title,
                      style: context.text.bodyLarge.copyWith(
                        color: danger ? c.error : c.text,
                        fontWeight: FontWeight.w600,
                        height: 1.35,
                      ),
                    ),
                    if (subtitle != null && subtitle!.isNotEmpty)
                      Text(subtitle!, style: context.text.bodySmall.copyWith(color: c.muted, height: 1.5)),
                  ],
                ),
              ),
              ?trailing,
              if (onTap != null && opens && !danger)
                grouped
                    ? Icon(AppIcons.chevron, size: 16, color: c.muted)
                    : Icon(AppIcons.arrowForward, size: 18, color: c.muted),
            ],
          ),
        ),
      ),
    );
    return grouped
        ? row
        : Material(
            color: c.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppRadius.md),
              side: BorderSide(color: c.line),
            ),
            clipBehavior: Clip.antiAlias,
            child: row,
          );
  }
}
