import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/feedback.dart';

/// A bought gift card's code, for its buyer to pass on: share it (WhatsApp and the rest) with a line about the card,
/// or copy it. The website does the same with Send on WhatsApp.
class GiftCodeBox extends StatelessWidget {
  const GiftCodeBox({super.key, required this.code, required this.amount, this.expiresOn});

  final String code;
  final Object? amount;
  final String? expiresOn;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Text(caps(t('gift.code')), style: context.text.labelMedium.copyWith(color: c.muted)),
        // Latin letters and digits: left to right in Arabic too.
        Directionality(
          textDirection: TextDirection.ltr,
          child: SelectableText(
            code,
            style: context.text.titleLarge.copyWith(
              letterSpacing: 2,
              color: c.accent,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: FilledButton.icon(
                onPressed: () => SharePlus.instance.share(
                  ShareParams(
                    text: t('gift.shareText', {
                      'amount': money(amount),
                      'code': code,
                      'url': '${PaymentScreen.site}/${WordsService.to.locale.value.languageCode}',
                      'date': day(expiresOn),
                    }),
                  ),
                ),
                icon: const Icon(AppIcons.share, size: 18),
                label: Text(caps(t('app.shareCode'))),
              ),
            ),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: code));
                  showToast(t('gift.codeCopied'));
                },
                icon: const Icon(AppIcons.copy, size: 18),
                label: Text(caps(t('gift.copyCode'))),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
