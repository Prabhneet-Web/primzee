import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';

/// "Subtotal …… QAR 258": one line of a bag or order summary; the total line is larger.
class SummaryRow extends StatelessWidget {
  const SummaryRow(this.label, this.value, {super.key, this.total = false, this.accent = false, this.quiet = false});

  final String label, value;

  /// [quiet]: words in place of an amount ("At checkout").
  final bool total, accent, quiet;

  @override
  Widget build(BuildContext context) {
    final c = context.colors,
        style = total ? context.text.titleLarge : context.text.bodyMedium.copyWith(fontSize: 15.sp);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      // A very large amount with large text shrinks to fit rather than running off the panel.
      child: LayoutBuilder(
        builder: (context, box) => Row(
          children: [
            Expanded(
              child: Text(label, style: style.copyWith(color: total ? null : c.textSecondary)),
            ),
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: box.maxWidth * .62),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerEnd,
                child: Text(
                  value,
                  style: style.copyWith(
                    color: accent
                        ? c.accent
                        : quiet
                        ? c.muted
                        : total
                        ? null
                        : c.textSecondary,
                    fontWeight: total
                        ? FontWeight.w700
                        : quiet
                        ? null
                        : FontWeight.w600,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
