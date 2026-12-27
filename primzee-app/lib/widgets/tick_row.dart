import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// A tick box with its words beside it, the box in line with the page's edge and the words' first line (the website's
/// .check). The whole row can be tapped.
class TickRow extends StatelessWidget {
  const TickRow({super.key, required this.value, required this.onChanged, required this.children});

  final bool value;

  /// Null: it can't be ticked now.
  final ValueChanged<bool>? onChanged;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: InkWell(
      onTap: onChanged == null ? null : () => onChanged!(!value),
      borderRadius: BorderRadius.circular(AppRadius.field),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 10,
          children: [
            ExcludeFocus(
              child: Checkbox(
                value: value,
                onChanged: onChanged == null ? null : (on) => onChanged!(on ?? false),
                activeColor: context.colors.text,
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                visualDensity: const VisualDensity(horizontal: -4, vertical: -4), // 24 square; the row is the target
              ),
            ),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 4, children: children),
            ),
          ],
        ),
      ),
    ),
  );
}
