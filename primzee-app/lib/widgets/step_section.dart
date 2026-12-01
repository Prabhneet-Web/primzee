import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';

/// A numbered part of a long form (checkout, gift cards), as the website draws one: the number in a small black
/// circle, the title in plain sans, its fields, and a hairline under it before the next part.
class StepSection extends StatelessWidget {
  const StepSection({super.key, required this.number, required this.title, required this.children, this.last = false});

  final int number;
  final String title;
  final List<Widget> children;

  /// The last part has no line under it.
  final bool last;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      margin: EdgeInsets.only(bottom: last ? 8 : 28),
      padding: EdgeInsets.only(bottom: last ? 0 : 28),
      decoration: BoxDecoration(
        border: last ? null : Border(bottom: BorderSide(color: c.line)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 16,
        children: [
          Row(
            spacing: 12,
            children: [
              Container(
                width: 28,
                height: 28,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: c.text, shape: BoxShape.circle),
                child: Text(
                  '$number',
                  style: context.text.labelSmall.copyWith(color: c.onCta, fontSize: 13, letterSpacing: 0),
                ),
              ),
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    title,
                    style: context.text.titleLarge.copyWith(fontSize: 17.sp, height: 1.2, letterSpacing: -.2),
                  ),
                ),
              ),
            ],
          ),
          ...children,
        ],
      ),
    );
  }
}
