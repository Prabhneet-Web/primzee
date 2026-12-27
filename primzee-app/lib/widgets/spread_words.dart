import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';

/// The frame shapes or lash styles as a few lines of words, a thin line growing under the chosen one.
class SpreadWords extends StatelessWidget {
  const SpreadWords(
    this.names, {
    super.key,
    required this.selected,
    required this.onPick,
    required this.label,
    this.large = true,
  });

  final List<String> names;
  final int selected;
  final ValueChanged<int> onPick;

  /// What the words choose, for screen readers.
  final String label;
  final bool large;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final style = context.text.headlineMedium.copyWith(fontSize: large ? 22 : 19, fontWeight: FontWeight.w400);
    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: label,
      child: Wrap(
        alignment: WrapAlignment.center,
        children: [
          for (final (i, name) in names.indexed)
            Semantics(
              button: true,
              selected: i == selected,
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () {
                  HapticFeedback.selectionClick();
                  onPick(i);
                },
                child: Container(
                  constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
                  padding: EdgeInsets.symmetric(horizontal: large ? 10 : 9),
                  child: Center(
                    widthFactor: 1,
                    heightFactor: 1,
                    child: Stack(
                      children: [
                        Text(
                          name,
                          style: style.copyWith(color: i == selected ? c.text : c.textSecondary),
                          strutStyle: context.level(style),
                        ),
                        Positioned(
                          left: 0,
                          right: 0,
                          bottom: 0,
                          child: TweenAnimationBuilder<double>(
                            tween: Tween(end: i == selected ? 1 : 0),
                            duration: AppMotion.of(context, const Duration(milliseconds: 300)),
                            curve: AppMotion.open,
                            builder: (_, grown, line) => Transform.scale(scaleX: grown, child: line),
                            child: ColoredBox(color: c.accent, child: const SizedBox(height: 1)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
