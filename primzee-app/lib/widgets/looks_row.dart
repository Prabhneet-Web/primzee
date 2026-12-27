import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/edge_fade.dart';
import 'package:primzee/widgets/ink_tabs_controller.dart';
import 'package:primzee/widgets/option_pic.dart';

/// A category's first filter row as round pictures (lens colours, frame shapes, lash styles), as the website's
/// "looks": one ring travels to the one chosen, which is always in view. From edge to edge of the screen; what doesn't
/// fit fades out. An "All" picture comes first.
class LooksRow extends StatelessWidget {
  const LooksRow(this.filter, {super.key, required this.onPick, this.selected, this.onTouch});

  final Filter filter;
  final String? selected;
  final ValueChanged<String?> onPick;

  /// A finger on a picture, before the tap: time to fetch what comes with it.
  final ValueChanged<FilterOption>? onTouch;

  static const _pic = 46.0, _gap = 12.0, _ring = 5.0, _fade = 48.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, rtl = Directionality.of(context) == TextDirection.rtl;
    final chosen = c.onBand; // on the black band, by day too
    final style = context.text.bodySmall.copyWith(
      fontWeight: FontWeight.w600,
      height: WordsService.to.isArabic ? 1.5 : 1.25,
      color: c.bandText,
    );
    final looks = [null, ...filter.options];
    final names = [for (final o in looks) o?.label ?? t('shop.all')];
    // Every picture's room is known before it's laid out, so the ring knows where to go.
    final ruler = TextPainter(textDirection: Directionality.of(context), textScaler: MediaQuery.textScalerOf(context));
    var high = 0.0;
    final wide = [
      for (final n in names)
        () {
          ruler
            ..text = TextSpan(text: n, style: style)
            ..layout();
          high = max(high, ruler.height);
          return max(_pic + 6, ruler.width.ceilToDouble());
        }(),
    ];
    ruler.dispose();
    final before = max(0.0, AppSpace.screen - _gap / 2);
    double middle(int i) => before + wide.take(i).fold(0.0, (sum, w) => sum + w + _gap) + (wide[i] + _gap) / 2;
    final at = looks.indexWhere((o) => o?.value == selected);

    final row = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(width: before),
        for (final (i, o) in looks.indexed)
          Semantics(
            button: true,
            selected: i == at,
            label: names[i],
            excludeSemantics: true,
            onTap: () => onPick(o?.value),
            child: InkWell(
              onTapDown: o == null || onTouch == null ? null : (_) => onTouch!(o),
              onTap: () {
                if (i != at) HapticFeedback.selectionClick();
                onPick(o?.value);
              },
              borderRadius: BorderRadius.circular(18),
              child: SizedBox(
                width: wide[i] + _gap,
                child: Padding(
                  padding: const EdgeInsets.only(top: 7, bottom: 6),
                  child: Column(
                    spacing: 4,
                    children: [
                      Container(
                        width: _pic,
                        height: _pic,
                        alignment: Alignment.center,
                        clipBehavior: Clip.antiAlias,
                        decoration: BoxDecoration(shape: BoxShape.circle, color: c.onBand.withValues(alpha: .1)),
                        foregroundDecoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: c.bandLine),
                        ),
                        child: o == null
                            ? Icon(AppIcons.squaresFour, size: 22, color: chosen)
                            : OptionPic(filter.code, o, size: _pic, color: chosen),
                      ),
                      Text(
                        names[i],
                        maxLines: 1,
                        softWrap: false,
                        overflow: TextOverflow.visible,
                        style: i == at ? style.copyWith(color: chosen) : style,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        const SizedBox(width: _fade - _gap),
      ],
    );

    return GetBuilder<InkTabsController>(
      init: InkTabsController(),
      global: false,
      dispose: (state) => state.controller?.onDelete(),
      builder: (looks) {
        if (at >= 0) looks.show(at, middle(at), AppMotion.of(context));
        final scroll = SingleChildScrollView(
          controller: looks.row,
          scrollDirection: Axis.horizontal,
          child: at < 0
              ? row
              : TweenAnimationBuilder<double>(
                  tween: Tween(end: middle(at)),
                  duration: AppMotion.of(context),
                  curve: AppMotion.open,
                  child: Container(
                    width: _pic + 2 * _ring,
                    height: _pic + 2 * _ring,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(width: 2, color: c.bandAccent),
                    ),
                  ),
                  builder: (_, x, ring) => Stack(
                    children: [
                      row,
                      PositionedDirectional(
                        top: 7 - _ring,
                        start: 0,
                        child: IgnorePointer(
                          child: Transform.translate(
                            offset: Offset((x - _pic / 2 - _ring) * (rtl ? -1 : 1), 0),
                            child: ring,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
        );
        return Semantics(
          label: t('shop.filterBy', {'name': filter.name}),
          container: true,
          explicitChildNodes: true,
          child: SizedBox(
            height: 7 + _pic + 4 + high.ceilToDouble() + 6,
            child: EdgeFade(start: AppSpace.sm + 1, end: _fade, child: scroll),
          ),
        );
      },
    );
  }
}
