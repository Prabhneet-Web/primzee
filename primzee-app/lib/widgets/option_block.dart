import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// One choice on the product page, as the website's ".opt": its label, the chosen [value] beside it, the controls
/// below. Space keeps the choices apart, not lines.
class OptionBlock extends StatelessWidget {
  const OptionBlock({super.key, required this.label, this.value, required this.child, this.top = 24});

  final String label;
  final Widget? value;
  final Widget child;

  /// The space above it: 24, 16 between a frame's or a lash's choices.
  final double top;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(top: top),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Row(
            spacing: 16,
            children: [
              Expanded(child: Text(label, style: context.text.labelMedium)),
              // Wraps beside the label rather than running off the side with the biggest text.
              if (value case final value?)
                Flexible(
                  child: Align(alignment: AlignmentDirectional.centerEnd, heightFactor: 1, child: value),
                ),
            ],
          ),
        ),
        child,
      ],
    ),
  );
}
