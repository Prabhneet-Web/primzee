import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// A price, or the was-price struck through beside the sale price. Figures keep one width so prices never jump.
class PriceText extends StatelessWidget {
  const PriceText(this.amount, {super.key, this.was, this.style});

  final String amount;
  final String? was;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final base = (style ?? context.text.titleSmall).copyWith(fontFeatures: const [FontFeature.tabularFigures()]);
    if (was == null) return Text(money(amount), style: base);
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: money(amount),
            semanticsLabel: '${t('common.now')} ${money(amount)}',
            style: TextStyle(color: c.saleText),
          ),
          const TextSpan(text: '  '),
          TextSpan(
            text: money(was),
            semanticsLabel: '${t('common.was')} ${money(was)}',
            style: TextStyle(
              color: c.muted,
              decoration: TextDecoration.lineThrough,
              fontWeight: FontWeight.w500,
              fontSize: (base.fontSize ?? 14) * .9,
            ),
          ),
        ],
      ),
      style: base,
    );
  }
}
