import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';

/// Something folded away under its name, with a plus that turns into a cross: a row of the product page, or [small] in
/// the checkout, for what most shoppers don't need (the website's .more), with its hairline above.
class Fold extends StatelessWidget {
  const Fold(
    this.title, {
    super.key,
    required this.children,
    this.open = false,
    this.small = false,
    bool? below,
    this.onOpen,
  }) : below = below ?? !small;

  final String title;
  final List<Widget> children;

  /// Open from the start; and a hairline [below] it.
  final bool open, small, below;
  final VoidCallback? onOpen;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, line = BorderSide(color: c.line), none = const BorderSide(color: Colors.transparent);
    final edge = Border(top: small ? line : BorderSide.none, bottom: below ? line : none);
    return ExpansionTile(
      title: Text(
        title,
        style: small
            ? context.text.labelMedium
            : context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, height: 1.4),
      ),
      initiallyExpanded: open,
      onExpansionChanged: (on) => on ? onOpen?.call() : null,
      minTileHeight: small ? 48 : 60,
      shape: edge,
      collapsedShape: edge,
      tilePadding: EdgeInsets.zero,
      childrenPadding: EdgeInsets.only(bottom: small ? 14 : 24),
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      trailing: Builder(
        builder: (context) {
          final tile = ExpansibleController.of(context);
          return ListenableBuilder(
            listenable: tile,
            builder: (context, icon) => AnimatedRotation(
              turns: tile.isExpanded ? .125 : 0,
              duration: AppMotion.of(context, const Duration(milliseconds: 300)),
              curve: AppMotion.open,
              child: icon,
            ),
            child: Icon(AppIcons.plus, size: 18, color: small ? c.muted : c.accent),
          );
        },
      ),
      children: small
          ? children
          : [Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: children)],
    );
  }
}
