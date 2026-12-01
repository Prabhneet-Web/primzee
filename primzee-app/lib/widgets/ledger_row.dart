import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// One line of a history (wallet activity, points): what happened and when on the left, the amount on the right,
/// in green when it came in. A hairline above every line but the first.
class LedgerRow extends StatelessWidget {
  const LedgerRow({super.key, required this.title, required this.subtitle, required this.amount, this.first = false});

  final String title, subtitle, amount;
  final bool first;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, inward = amount.startsWith('+');
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12),
      decoration: BoxDecoration(
        border: first ? null : Border(top: BorderSide(color: c.line)),
      ),
      child: Row(
        spacing: 12,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 2,
              children: [
                Text(title, style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, height: 1.35)),
                Text(subtitle, style: context.text.bodySmall.copyWith(color: c.muted)),
              ],
            ),
          ),
          Text(
            amount,
            style: context.text.titleSmall.copyWith(
              color: inward ? c.success : c.text,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}
