import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// A price, or the was-price struck through beside the sale price. Figures keep one width so prices never jump.
class PriceText extends StatelessWidget {
  const PriceText(this.amount, {super.key, this.was, this.style, this.wasSize, this.short = false});

  final String amount;
  final String? was;
  final TextStyle? style;

  /// The was-price's own size; a little smaller than the price otherwise.
  final double? wasSize;

  /// The old price as a number alone: the new one beside it says the currency (cards).
  final bool short;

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
            text: short ? RegExp(r'\d[\d.,]*\d').stringMatch(money(was)) : money(was),
            semanticsLabel: '${t('common.was')} ${money(was)}',
            style: TextStyle(
              color: c.muted,
              decoration: TextDecoration.lineThrough,
              fontWeight: FontWeight.w500,
              fontSize: wasSize ?? (base.fontSize ?? 14) * .9,
            ),
          ),
        ],
      ),
      style: base,
    );
  }
}
