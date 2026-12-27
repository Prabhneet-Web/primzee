import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// One look in the opening's row, small: the iris in a circle, or her eyes in a pill, whole frame and all. A white ring
/// stands round the chosen one.
class HeroDot extends StatelessWidget {
  const HeroDot(this.look, {super.key, required this.chosen, required this.onTap});

  final HeroLook look;
  final bool chosen;
  final VoidCallback onTap;

  static double _wide(HeroLook look) => look.eye.isEmpty ? 52 : 34;

  static PlacedPhoto _photo(HeroLook look) => look.eye.isEmpty
      ? PlacedPhoto.face(look.face, span: 2 * 9.8 / 52, to: const Offset(.5, .5))
      : PlacedPhoto.iris(look.eye, radius: 11 / 34);

  /// Fetches its picture before its row shows.
  static Future<bool> ahead(BuildContext context, HeroLook look) => _photo(look).ahead(context, _wide(look));

  @override
  Widget build(BuildContext context) {
    final lens = look.eye.isNotEmpty, wide = _wide(look), time = AppMotion.of(context, AppMotion.closeTime * 2);
    return Semantics(
      button: true,
      selected: chosen,
      label: t('home.pickerDot', {'name': look.product, 'shade': look.shade}),
      child: InkResponse(
        onTap: onTap,
        radius: 24,
        child: SizedBox(
          width: wide + (lens ? 10 : 8),
          height: 44,
          child: Stack(
            alignment: Alignment.center,
            children: [
              SizedBox(
                width: wide,
                height: 34,
                child: ClipRRect(borderRadius: BorderRadius.circular(17), child: _photo(look)),
              ),
              Positioned.fill(
                child: AnimatedOpacity(
                  opacity: chosen ? 1 : 0,
                  duration: time,
                  child: AnimatedScale(
                    scale: chosen ? 1 : .9,
                    duration: time,
                    curve: AppMotion.open,
                    child: Container(
                      margin: const EdgeInsets.symmetric(vertical: 1, horizontal: 1),
                      decoration: BoxDecoration(
                        border: Border.all(color: context.colors.onBand, width: 2),
                        borderRadius: BorderRadius.circular(22),
                      ),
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
}
