import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';

/// What the shop sells, one cell each: how many and from what price. The first tap shows it in the opening, the next one
/// goes there. The line over the one on show is the clock.
class HeroShelf extends StatelessWidget {
  const HeroShelf(this.hero, {super.key});

  final OpeningController hero;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, small = MediaQuery.sizeOf(context).width <= 360;
    final edge = BorderSide(color: c.line);
    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: t('home.catEyebrow'),
      child: DecoratedBox(
        decoration: BoxDecoration(border: Border(top: edge)),
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final (k, act) in hero.acts.indexed)
                Expanded(
                  child: Semantics(
                    button: true,
                    selected: k == hero.act,
                    label: '${act.name}, ${act.count}, ${act.from}',
                    excludeSemantics: true,
                    onTap: () => _open(k),
                    child: DecoratedBox(
                      decoration: BoxDecoration(border: BorderDirectional(start: k == 0 ? BorderSide.none : edge)),
                      child: Stack(
                        alignment: Alignment.center,
                        clipBehavior: Clip.none,
                        children: [
                          Positioned.fill(child: InkWell(onTap: () => _open(k))),
                          IgnorePointer(
                            child: Container(
                              constraints: const BoxConstraints(minHeight: 64),
                              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(
                                    act.count,
                                    textAlign: TextAlign.center,
                                    style: context.text.labelLarge.copyWith(fontSize: small ? 13 : 15, height: 1.35),
                                  ),
                                  Text(
                                    act.from,
                                    textAlign: TextAlign.center,
                                    style: context.text.bodySmall.copyWith(color: c.textSecondary, height: 1.35),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          if (k == hero.act)
                            Positioned(
                              top: -1,
                              left: 0,
                              right: 0,
                              child: Obx(() {
                                final at = hero.clock.value; // read first: GetX refuses an Obx that reads nothing
                                return Transform.scale(
                                  scaleX: hero.playing ? at : 1,
                                  alignment: AlignmentDirectional.centerStart,
                                  child: ColoredBox(color: c.bandAccent, child: const SizedBox(height: 3)),
                                );
                              }),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _open(int k) async {
    HapticFeedback.selectionClick();
    if (await hero.goTo(k)) hero.openShop(k);
  }
}
