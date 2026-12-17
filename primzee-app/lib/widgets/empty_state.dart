import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/aura.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/lens_art.dart';

/// Nothing here yet (an empty bag, no orders): a plum lens on its soft glow, the message in Playfair, a line under
/// it and the way on, so an empty page still looks like PRIMZEE.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.title, this.text, this.action, this.hex = '#6E3462'});

  final String title;
  final String? text;
  final Widget? action;

  /// The lens's shade.
  final String hex;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: scale.getPadding(horizontal: AppSpace.screen, vertical: AppSpace.xxl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ExcludeSemantics(
            child: Container(
              width: 120,
              height: 120,
              padding: const EdgeInsets.all(22),
              decoration: aura(hex, radius: BorderRadius.circular(60), day: context.colors.isDay),
              child: LensArt(hex),
            ),
          ),
          const SizedBox(height: 24),
          Text(title, style: context.text.headlineLarge, textAlign: TextAlign.center),
          if (text != null) ...[
            const SizedBox(height: 10),
            Text(
              text!,
              style: context.text.bodyLarge.copyWith(color: context.colors.textSecondary, fontWeight: FontWeight.w300),
              textAlign: TextAlign.center,
            ),
          ],
          if (action != null) ...[const SizedBox(height: 24), action!],
        ],
      ),
    ),
  );
}
