import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/edge_fade.dart';
import 'package:primzee/widgets/ink_stroke.dart';
import 'package:primzee/widgets/ink_tabs_controller.dart';

/// A row of words to choose from inside a page: the chosen one white (black by day), a stroke of ink in plum under it
/// that travels to the next. What doesn't fit scrolls sideways, the chosen one always in view.
class InkTabs extends StatelessWidget {
  /// The categories: plain words.
  const InkTabs(
    this.names, {
    super.key,
    required this.selected,
    required this.onPick,
    required this.label,
    this.inset = 0,
    this.dark = false,
  }) : serif = false,
       small = false;

  /// Under a section's title (Bestsellers): Playfair, the chosen one in italics.
  const InkTabs.title(
    this.names, {
    super.key,
    required this.selected,
    required this.onPick,
    required this.label,
    this.inset = 0,
  }) : dark = false,
       serif = true,
       small = false;

  /// Two or three small words in a toolbar (Face, Eye).
  const InkTabs.toggle(this.names, {super.key, required this.selected, required this.onPick, required this.label})
    : dark = false,
      serif = false,
      small = true,
      inset = 0;

  final List<String> names;

  /// Null, or -1 from an indexWhere: none of them is where she is.
  final int? selected;
  final ValueChanged<int> onPick;

  /// What the row chooses, for screen readers.
  final String label;

  /// For a row from edge to edge of the screen: how far from it the first word starts. The words fade out there.
  final double inset;

  /// On a dark band, by day too.
  final bool dark;
  final bool serif, small;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, arabic = WordsService.to.isArabic, rtl = Directionality.of(context) == TextDirection.rtl;
    final bold = MediaQuery.boldTextOf(context) ? const TextStyle(fontWeight: FontWeight.bold) : null;
    final style = (serif ? context.text.headlineSmall.copyWith(fontSize: 19) : context.text.labelLarge)
        .copyWith(fontSize: small ? 14 : null, color: dark ? c.bandText : (small ? c.muted : c.textSecondary))
        .merge(bold);
    final chosen = style
        .copyWith(
          color: dark ? c.onBand : c.text,
          fontStyle: serif ? context.italic : null,
          fontWeight: serif && !arabic ? FontWeight.w400 : null,
        )
        .merge(bold);
    // Every word's room is known before it's laid out, so the stroke knows where to go and nothing moves when one
    // turns to italics.
    final ruler = TextPainter(textDirection: Directionality.of(context), textScaler: MediaQuery.textScalerOf(context));
    var high = 0.0;
    double measure(String name, TextStyle style) {
      ruler
        ..text = TextSpan(text: name, style: style)
        ..layout();
      high = max(high, ruler.height);
      return ruler.width.ceilToDouble();
    }

    final own = [for (final n in names) measure(n, chosen)];
    final words = [for (final (i, n) in names.indexed) max(own[i], measure(n, style))];
    ruler.dispose();
    final wide = MediaQuery.sizeOf(context).width;
    final gap = serif ? (wide * .06).clamp(18.0, 34.0) : (small && wide < 360 ? 12.0 : 20.0);
    final before = max(0.0, inset - gap / 2);
    double start(int i) => before + gap / 2 + words.take(i).fold(0.0, (sum, w) => sum + w + gap);
    // In a toolbar as wide as the word's whole place, as the website's.
    Offset under(int i) =>
        small ? Offset(start(i) - gap / 2, words[i] + gap) : Offset(start(i) + (words[i] - own[i]) / 2, own[i]);

    final row = Row(
      children: [
        SizedBox(width: before),
        for (final (i, name) in names.indexed)
          Semantics(
            button: true,
            selected: i == selected,
            child: InkWell(
              onTap: () {
                if (i != selected) HapticFeedback.selectionClick();
                onPick(i);
              },
              borderRadius: BorderRadius.circular(8),
              child: SizedBox(
                width: words[i] + gap,
                height: max(serif ? 48 : 44, high + 12),
                child: Center(
                  child: AnimatedSwitcher(
                    duration: AppMotion.of(context, const Duration(milliseconds: 220)),
                    child: Text(
                      name,
                      key: ValueKey(i == selected),
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.visible,
                      style: i == selected ? chosen : style,
                      strutStyle: context.level(style),
                    ),
                  ),
                ),
              ),
            ),
          ),
        SizedBox(width: inset == 0 ? 0 : max(0, _fade - gap / 2)),
      ],
    );
    final at = selected == -1 ? null : selected;
    return GetBuilder<InkTabsController>(
      init: InkTabsController(),
      global: false,
      dispose: (state) => state.controller?.onDelete(),
      builder: (tabs) {
        if (at != null) tabs.show(at, start(at) + words[at] / 2, AppMotion.of(context));
        final scroll = SingleChildScrollView(
          controller: tabs.row,
          scrollDirection: Axis.horizontal,
          child: at == null
              ? row
              : TweenAnimationBuilder<Offset>(
                  tween: Tween(end: under(at)),
                  duration: AppMotion.of(context),
                  curve: AppMotion.open,
                  child: row,
                  builder: (_, where, row) => CustomPaint(
                    foregroundPainter: InkStroke(
                      at: where,
                      color: dark ? c.bandAccent : c.accent,
                      rtl: rtl,
                      height: small ? 4 : 5,
                      lift: small ? 6 : 0,
                    ),
                    child: row,
                  ),
                ),
        );
        return Semantics(
          label: label,
          container: true,
          explicitChildNodes: true,
          child: inset == 0 ? scroll : EdgeFade(start: inset, end: _fade, child: scroll),
        );
      },
    );
  }

  static const _fade = 48.0;
}
