import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// What can be done with a saved item, under a hairline: quiet words, the one that removes it apart at the end.
class CardActions extends StatelessWidget {
  const CardActions(this.actions, {super.key, required this.last});

  final List<(String, VoidCallback)> actions;
  final (String, VoidCallback) last;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final style = TextButton.styleFrom(
      foregroundColor: c.textSecondary,
      padding: EdgeInsets.zero,
      minimumSize: const Size(48, 40),
      textStyle: context.text.labelMedium,
    );
    // A short word ("Stop") stands at its own edge of the 48 it can be tapped in, in line with the card's text.
    Widget word((String, VoidCallback) action, [AlignmentGeometry at = AlignmentDirectional.centerStart]) => TextButton(
      onPressed: action.$2,
      style: style.copyWith(alignment: at),
      child: Text(action.$1),
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border(top: BorderSide(color: c.line)),
      ),
      child: Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 16,
          children: [
            Expanded(child: Wrap(spacing: 20, children: [for (final a in actions) word(a)])),
            word(last, AlignmentDirectional.centerEnd),
          ],
        ),
      ),
    );
  }
}
