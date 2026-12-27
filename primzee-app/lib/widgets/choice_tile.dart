import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// A choice as the website's delivery and payment rows: white with a thin outline, a round mark, the words and
/// something on the end (a price). The chosen one turns white: its outline, its mark and a faint light wash, as the website's black on white.
class ChoiceTile extends StatelessWidget {
  const ChoiceTile({
    super.key,
    required this.selected,
    required this.title,
    this.subtitle,
    this.trailing,
    this.onTap,
    this.quiet = false,
    this.tag,
  });

  final bool selected;
  final String title;
  final String? subtitle, trailing;
  final VoidCallback? onTap;

  /// In a long list on a page: no box, a hairline under it.
  final bool quiet;

  /// A word on a small pill under the title ("Suggested for you").
  final String? tag;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, enabled = onTap != null;
    final ShapeBorder shape = quiet
        ? Border(bottom: BorderSide(color: c.line))
        : RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: selected ? c.text : c.line2, width: selected ? 2 : 1),
          );
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      button: true,
      enabled: enabled,
      child: Opacity(
        opacity: enabled ? 1 : .5,
        child: Material(
          color: quiet ? Colors.transparent : (selected ? c.hover : c.field),
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: quiet
                  ? const EdgeInsets.symmetric(vertical: 16)
                  : EdgeInsets.symmetric(horizontal: selected ? 17 : 18, vertical: selected ? 15 : 16),
              child: Row(
                crossAxisAlignment: quiet ? CrossAxisAlignment.start : CrossAxisAlignment.center,
                spacing: 14,
                children: [
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    width: 20,
                    height: 20,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(color: selected ? c.text : c.line2, width: 1.5),
                    ),
                    child: selected
                        ? Container(
                            width: 10,
                            height: 10,
                            decoration: BoxDecoration(color: c.text, shape: BoxShape.circle),
                          )
                        : null,
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: 2,
                      children: [
                        Text(title, style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, height: 1.35)),
                        if (tag case final tag?)
                          Container(
                            margin: const EdgeInsets.symmetric(vertical: 4),
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            decoration: ShapeDecoration(
                              shape: const StadiumBorder(),
                              color: c.accent.withValues(alpha: .1),
                            ),
                            child: Text(
                              tag,
                              style: context.text.labelSmall.copyWith(fontWeight: FontWeight.w600, color: c.accent),
                            ),
                          ),
                        if (subtitle != null && subtitle!.isNotEmpty)
                          Text(subtitle!, style: context.text.bodySmall.copyWith(color: c.muted)),
                      ],
                    ),
                  ),
                  // Capped, not a share of the row, so it sits at the edge and the title keeps the rest.
                  if (trailing != null)
                    ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .35),
                      child: Text(trailing!, textAlign: TextAlign.end, style: context.text.titleSmall),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
