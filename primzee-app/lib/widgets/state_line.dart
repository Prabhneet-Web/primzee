import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// Where something stands, in a word with its dot: "● On its way".
class StateLine extends StatelessWidget {
  const StateLine(this.words, {super.key, required this.color});

  final String words;
  final Color color;

  @override
  Widget build(BuildContext context) => Row(
    spacing: 8,
    children: [
      Container(
        width: 8,
        height: 8,
        decoration: BoxDecoration(color: color, shape: BoxShape.circle),
      ),
      Flexible(
        child: Text(
          words,
          style: context.text.bodySmall.copyWith(color: color, fontWeight: FontWeight.w600),
        ),
      ),
    ],
  );
}
