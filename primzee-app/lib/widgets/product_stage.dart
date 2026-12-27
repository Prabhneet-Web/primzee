import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/stage_line.dart';

/// The pictures of a product page, edge to edge from the very top and swiped, with their place on a thin line below.
/// Nothing is written over them but [over] (a pill, a chip).
class ProductStage extends StatelessWidget {
  const ProductStage({
    super.key,
    required this.pages,
    required this.views,
    required this.at,
    required this.onPage,
    required this.label,
    required this.tone,
    this.ground,
    this.shaded = false,
    this.held = false,
    this.over,
  });

  final PageController pages;
  final List<Widget> views;
  final int at;
  final ValueChanged<int> onPage;

  /// "Photo 1 of 3", for screen readers.
  final String label;
  final Color tone;
  final Decoration? ground;

  /// A soft shade at the top keeps the phone's clock readable over somebody's photo.
  final bool shaded;

  /// A finger does something else on it: no swiping.
  final bool held;
  final Widget? over;

  /// The photo, her name, the price and the shades fit on one screen.
  static double heightOf(Size screen) => min(screen.width, screen.height * .48);

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      SizedBox(
        height: heightOf(MediaQuery.sizeOf(context)),
        child: Stack(
          fit: StackFit.expand,
          children: [
            DecoratedBox(decoration: ground ?? BoxDecoration(color: context.colors.surface)),
            Semantics(
              label: label,
              child: PageView(
                controller: pages,
                physics: held ? const NeverScrollableScrollPhysics() : null,
                allowImplicitScrolling: true, // the next picture is there before the finger pulls it in
                onPageChanged: onPage,
                children: views,
              ),
            ),
            IgnorePointer(
              child: AnimatedOpacity(
                opacity: shaded ? 1 : 0,
                duration: const Duration(milliseconds: 200),
                child: const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.center,
                      colors: [Color(0x47000000), Colors.transparent],
                    ),
                  ),
                ),
              ),
            ),
            ?over,
          ],
        ),
      ),
      if (views.length > 1)
        Padding(
          padding: const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.md, AppSpace.screen, 0),
          child: StageLine(count: views.length, at: at, tone: tone),
        ),
    ],
  );
}
