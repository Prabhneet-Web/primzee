import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

/// Every filter that's on, under the toolbar: one tap takes it off.
class ShopChips extends StatelessWidget {
  const ShopChips(this.applied, {super.key});

  final List<({String label, VoidCallback remove})> applied;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.md, AppSpace.screen, AppSpace.xs),
      child: Row(
        spacing: AppSpace.sm,
        children: [
          for (final (:label, :remove) in applied)
            Tooltip(
              message: t('shop.remove', {'name': label}),
              excludeFromSemantics: true,
              child: Semantics(
                button: true,
                label: t('shop.remove', {'name': label}),
                excludeSemantics: true,
                onTap: remove,
                child: Material(
                  color: c.surface,
                  shape: const StadiumBorder(),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: remove,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 44),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        child: Row(
                          spacing: AppSpace.sm,
                          children: [
                            Text(label, style: context.text.labelMedium),
                            const Icon(AppIcons.x, size: 14),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
