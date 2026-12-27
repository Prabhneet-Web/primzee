import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// A few words on a photo: a shade's name, or that the lens is worn on dark brown eyes.
class PhotoChip extends StatelessWidget {
  const PhotoChip(this.words, {super.key});

  final String words;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
    decoration: ShapeDecoration(shape: const StadiumBorder(), color: const Color(0xB80E0E0F)),
    child: Text(words, style: context.text.labelMedium.copyWith(color: context.colors.onBand)),
  );
}
