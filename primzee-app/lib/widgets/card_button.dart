import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// A small round button on a card's photo: 32 to look at, 44 to touch.
class CardButton extends StatelessWidget {
  const CardButton({super.key, required this.icon, required this.tooltip, required this.onPressed, this.on = false});

  final Widget icon;
  final String tooltip;
  final VoidCallback onPressed;

  /// Chosen: filled.
  final bool on;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return IconButton(
      onPressed: onPressed,
      tooltip: tooltip,
      isSelected: on,
      padding: EdgeInsets.zero,
      style: IconButton.styleFrom(
        fixedSize: const Size.square(44),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        foregroundColor: on ? c.onCta : c.text,
      ),
      icon: Container(
        width: 32,
        height: 32,
        alignment: Alignment.center,
        decoration: BoxDecoration(shape: BoxShape.circle, color: on ? c.cta : c.background.withValues(alpha: .9)),
        child: icon,
      ),
    );
  }
}
