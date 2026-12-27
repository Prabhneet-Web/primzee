import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/model/hero_move.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/hero_word_painter.dart';

/// "Your eyes, in any shade.": one line over the opening's eye and one under it, the last word cut out of the iris on
/// show. It is a picture as much as words, so it keeps its size when the phone's text is larger; [read] is what a screen
/// reader says.
class HeroTitle extends StatelessWidget {
  const HeroTitle(this.size, {super.key, required this.read});

  final HeroSize size;
  final String read;

  @override
  Widget build(BuildContext context) {
    final hero = OpeningController.to, c = context.colors, arabic = WordsService.to.isArabic;
    final [line, ...rest] = t('home.heroTitleAny').split(RegExp('</?em>'));
    final [before, ...after] = rest.join().split('{word}');
    final style = context.text.displayLarge.copyWith(
      fontSize: size.type,
      height: arabic ? null : 1,
      letterSpacing: arabic ? 0 : size.type * -.03,
      color: c.onBand,
    );
    final word = hero.acts.isEmpty ? '' : '${hero.acts[hero.act].word}${after.join()}';
    final it = hero.looks.isEmpty ? null : hero.look, from = hero.was;
    WordInk? ink(int i) {
      final look = hero.looks[i];
      return look.eye.isEmpty ? null : (eye: look.eye, hex: look.hex, picture: hero.inks[look.eye]);
    }

    return Semantics(
      header: true,
      label: read,
      excludeSemantics: true,
      child: Padding(
        padding: EdgeInsets.fromLTRB(HeroSize.inset, arabic ? 0 : 8, HeroSize.inset, 0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(line.trim(), style: style, textScaler: TextScaler.noScaling),
            ),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: HeroWordPainter.line(
                before: before,
                word: word,
                style: style.copyWith(
                  fontStyle: context.italic,
                  fontWeight: FontWeight.w400,
                  letterSpacing: arabic ? 0 : size.type * -.02,
                  color: c.bandAccent,
                ),
                direction: Directionality.of(context),
                ink: it == null ? null : ink(hero.now.i),
                // The shade before stays in the word while the new one runs over it.
                under: from == null || hero.kind != HeroMove.bloom ? null : ink(from.i),
                move: hero.move,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
