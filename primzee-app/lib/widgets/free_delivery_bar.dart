import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// How far the bag is from free delivery (the amount staff set in Admin), or that it has it.
class FreeDeliveryBar extends StatelessWidget {
  const FreeDeliveryBar({super.key, required this.subtotal, required this.freeFrom});

  final String subtotal, freeFrom;

  @override
  Widget build(BuildContext context) {
    final have = num.tryParse(subtotal) ?? 0, need = num.tryParse(freeFrom) ?? 0, c = context.colors;
    if (need <= 0) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          liveRegion: true,
          child: Text(
            have >= need ? t('bag.freeNow') : t('bag.freeFrom', {'amount': money(need - have)}),
            style: context.text.bodyMedium.copyWith(color: c.muted),
          ),
        ),
        const SizedBox(height: 8),
        LinearProgressIndicator(
          value: (have / need).clamp(0, 1).toDouble(),
          minHeight: 3,
          backgroundColor: c.line2,
          color: c.accent,
        ),
        const SizedBox(height: 14),
      ],
    );
  }
}
