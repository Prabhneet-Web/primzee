import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/rich_words.dart';

/// The welcome offer staff chose, as one quiet line in the Offers page's band: its value, the code, Copy.
class ShopOffer extends StatelessWidget {
  const ShopOffer(this.offer, {super.key});

  final Map offer;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, code = '${offer['code']}';
    return Padding(
      padding: const EdgeInsetsDirectional.only(start: AppSpace.screen, end: AppSpace.sm),
      child: Row(
        children: [
          Expanded(
            child: RichWords(
              '<b>${offerWords(offer)}</b> ${t('home.offerText', {'code': code})}',
              dark: true,
              style: context.text.bodyMedium.copyWith(color: c.onBand, height: 1.4),
            ),
          ),
          TextButton(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: code));
              showToast(t('home.codeCopied', {'code': code}));
            },
            style: TextButton.styleFrom(
              foregroundColor: c.onBand,
              textStyle: context.text.labelMedium.copyWith(
                decoration: TextDecoration.underline,
                decorationColor: c.bandMuted,
              ),
            ),
            child: Text(t('home.copyCode')),
          ),
        ],
      ),
    );
  }
}
