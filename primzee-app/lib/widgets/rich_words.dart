import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// Words with the shop's `<em>` and `<b>` marks, as the website shows headings like "Most-loved <em>shades</em>":
/// the emphasis is Playfair italic in plum (pale plum on a dark band; upright in Arabic, which has no italics). Staff edit the words in Admin › Site text.
class RichWords extends StatelessWidget {
  const RichWords(this.text, {super.key, this.style, this.textAlign, this.dark = false});

  final String text;
  final TextStyle? style;
  final TextAlign? textAlign;
  final bool dark;

  @override
  Widget build(BuildContext context) {
    final em = TextStyle(
      fontStyle: context.italic,
      fontWeight: FontWeight.w400,
      color: dark ? context.colors.bandAccent : context.colors.accent,
    );
    final spans = <TextSpan>[];
    var at = 0;
    for (final m in RegExp(r'<(em|b)>(.*?)</\1>').allMatches(text)) {
      if (m.start > at) spans.add(TextSpan(text: text.substring(at, m.start)));
      spans.add(
        TextSpan(
          text: m[2],
          style: m[1] == 'em' ? em : const TextStyle(fontWeight: FontWeight.w700),
        ),
      );
      at = m.end;
    }
    if (at < text.length) spans.add(TextSpan(text: text.substring(at)));
    return Text.rich(
      TextSpan(children: spans),
      style: style,
      textAlign: textAlign,
    );
  }
}

/// The words without their marks, for places that show plain text (app bars, screen readers).
String plain(String text) => text.replaceAll(RegExp(r'</?(em|b)>'), '');
