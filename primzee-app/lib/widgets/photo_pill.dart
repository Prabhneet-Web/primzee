import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/glass.dart';

/// A button on a photo: frosted, or filled while what it does is on ([selected]).
class PhotoPill extends StatelessWidget {
  const PhotoPill(this.label, {super.key, required this.onTap, this.icon, this.selected, this.color, this.says});

  final String label;
  final VoidCallback onTap;
  final IconData? icon;

  /// Null: it isn't a switch.
  final bool? selected;
  final Color? color;

  /// Its name for screen readers, where the word alone says too little.
  final String? says;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, on = selected ?? false, ink = on ? c.onCta : color ?? c.text;
    return ObxValue<RxBool>(
      (down) => AnimatedScale(
        scale: down.value ? .96 : 1,
        duration: const Duration(milliseconds: 120),
        child: Semantics(
          button: true,
          selected: selected,
          label: says ?? label,
          excludeSemantics: true,
          onTap: onTap,
          child: Glass(
            shape: const StadiumBorder(),
            tint: on ? c.cta : null,
            child: InkWell(
              customBorder: const StadiumBorder(),
              onTap: onTap,
              onHighlightChanged: down.call,
              child: Container(
                constraints: const BoxConstraints(minHeight: 44),
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  spacing: 8,
                  children: [
                    if (icon != null) Icon(icon, size: 20, color: ink),
                    Flexible(
                      child: Text(label, style: context.text.labelMedium.copyWith(color: ink)),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
      false.obs,
    );
  }
}
