import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/rich_words.dart';

/// The welcome offer staff chose, on the website's deep plum card: its value, the code, Copy code and Shop now.
class OfferCard extends StatelessWidget {
  const OfferCard(this.offer, {super.key, this.compact = false});

  final Map offer;

  /// The shorter strip used at the top of the Offers page.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, code = '${offer['code']}';
    final value = offer['promotion_type'] == 'percentage'
        ? '${(num.tryParse('${offer['discount_value']}') ?? 0).toStringAsFixed(2).replaceAll(RegExp(r'\.?0+$'), '')}%' // "10.000" → 10%, as the website
        : money(offer['discount_value']);
    return Container(
      padding: EdgeInsets.all(compact ? AppSpace.xl : 26),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.xl),
        gradient: const RadialGradient(
          center: AlignmentDirectional.topEnd,
          radius: 1.4,
          colors: [Color(0xFF4A2440), Color(0xFF1A0E18), Color(0xFF0B0B0C)],
          stops: [0, .58, 1],
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 14,
        children: [
          Eyebrow(t('home.offerEyebrow'), dark: true),
          Text(
            offer['promotion_type'] == 'free_shipping'
                ? t('home.offerFreeDelivery')
                : t('home.offerBig', {'value': value}),
            style: (compact ? context.text.displaySmall : context.text.displayLarge).copyWith(
              color: c.onBand,
              height: .95,
            ),
          ),
          RichWords(
            t('home.offerText', {'code': code}),
            dark: true,
            style: context.text.bodyLarge.copyWith(color: c.bandText),
          ),
          const SizedBox(height: AppSpace.xs),
          Wrap(
            spacing: AppSpace.md,
            runSpacing: AppSpace.sm,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              FilledButton(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: code));
                  showToast(t('home.codeCopied', {'code': code}));
                },
                style: FilledButton.styleFrom(backgroundColor: c.onBand, foregroundColor: c.onCta),
                child: Text(caps(t('home.copyCode'))),
              ),
              if (!compact) LinkButton(t('home.shopNow'), dark: true, onPressed: () => AppRoutes.openShop('offers')),
            ],
          ),
        ],
      ),
    );
  }
}
