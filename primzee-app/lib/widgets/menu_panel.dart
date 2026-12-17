import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';

/// A group of link rows, as the website's "Quick answers": a plain heading, then each [MenuRow] as its own soft
/// grey card with a little air between them.
class MenuPanel extends StatelessWidget {
  const MenuPanel({super.key, required this.children, this.title});

  final List<Widget> children;
  final String? title;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      if (title != null)
        Padding(
          padding: const EdgeInsets.only(top: 6, bottom: 2),
          child: Semantics(
            header: true,
            child: Text(
              title!,
              style: context.text.titleLarge.copyWith(fontSize: 17.sp, height: 1.3, letterSpacing: -.2),
            ),
          ),
        ),
      ...children,
    ],
  );
}
