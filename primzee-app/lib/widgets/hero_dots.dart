import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/hero_dot.dart';

/// The small round pictures of the category on show: its shades' irises, or the eyes wearing its frames.
class HeroDots extends StatelessWidget {
  const HeroDots(this.hero, {super.key});

  final OpeningController hero;

  @override
  Widget build(BuildContext context) {
    final act = hero.acts[hero.act];
    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: act.lens ? t('home.pickerLabel') : t('home.pickerLabelAny', {'category': act.name}),
      child: Row(
        spacing: act.lens ? 8 : 0, // the pills bring their own room
        children: [
          for (final (i, look) in hero.looks.indexed)
            if (act.looks.contains(look))
              Flexible(
                child: HeroDot(
                  look,
                  key: ValueKey(look.code),
                  chosen: i == hero.picked,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    hero.pick(i);
                  },
                ),
              ),
        ],
      ),
    );
  }
}
