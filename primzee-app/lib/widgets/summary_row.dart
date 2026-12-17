import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// "Subtotal …… QAR 258": one line of a bag or order summary; the total line is larger.
class SummaryRow extends StatelessWidget {
  const SummaryRow(this.label, this.value, {super.key, this.total = false, this.accent = false});

  final String label, value;
  final bool total, accent;

  @override
  Widget build(BuildContext context) {
    final style = total ? context.text.titleLarge : context.text.bodyMedium;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      // A very large amount with large text shrinks to fit rather than running off the panel.
      child: LayoutBuilder(
        builder: (context, box) => Row(
          children: [
            Expanded(
              child: Text(label, style: style.copyWith(color: total ? null : context.colors.textSecondary)),
            ),
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: box.maxWidth * .62),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerEnd,
                child: Text(
                  value,
                  style: style.copyWith(
                    color: accent ? context.colors.accent : null,
                    fontWeight: total ? FontWeight.w700 : FontWeight.w600,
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
