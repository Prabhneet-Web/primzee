import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// One line of a history (wallet activity, points): what happened and when on the left, the amount on the right, quiet
/// when it went out. A hairline above every line but the first. A list of levels has no amount; the shopper's own is
/// [chosen], in plum.
class LedgerRow extends StatelessWidget {
  const LedgerRow({
    super.key,
    required this.title,
    required this.subtitle,
    this.amount = '',
    this.first = false,
    this.chosen = false,
  });

  final String title, subtitle, amount;
  final bool first, chosen;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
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
                Text(
                  title,
                  style: context.text.bodyLarge.copyWith(
                    color: chosen ? c.accent : null,
                    fontWeight: FontWeight.w600,
                    height: 1.35,
                  ),
                ),
                if (subtitle.isNotEmpty) Text(subtitle, style: context.text.bodySmall.copyWith(color: c.muted)),
              ],
            ),
          ),
          Text(
            amount,
            style: context.text.labelLarge.copyWith(
              color: amount.contains('−') ? c.muted : c.text,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}
