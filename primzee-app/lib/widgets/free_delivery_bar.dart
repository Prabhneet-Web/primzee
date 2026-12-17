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
    final have = num.tryParse(subtotal) ?? 0, need = num.tryParse(freeFrom) ?? 0;
    if (need <= 0) return const SizedBox.shrink();
    final done = have >= need;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 8,
      children: [
        Semantics(
          liveRegion: true,
          child: Text(
            done ? t('bag.freeNow') : t('bag.freeFrom', {'amount': money(need - have)}),
            style: context.text.bodyMedium.copyWith(color: done ? context.colors.success : context.colors.text),
          ),
        ),
        ClipRRect(
          borderRadius: BorderRadius.circular(2),
          child: LinearProgressIndicator(
            value: (have / need).clamp(0, 1).toDouble(),
            minHeight: 3,
            backgroundColor: context.colors.line,
            color: done ? context.colors.success : context.colors.accent,
          ),
        ),
      ],
    );
  }
}
