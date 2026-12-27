import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/rich_words.dart';

/// The welcome offer staff chose, on the website's plum card: its value, the code, Copy code and Shop now.
class OfferCard extends StatelessWidget {
  const OfferCard(this.offer, {super.key});

  final Map offer;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, code = '${offer['code']}';
    return Container(
      padding: const EdgeInsets.all(26),
      decoration: BoxDecoration(borderRadius: AppRadius.leaf, color: c.plum),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 14,
        children: [
          Eyebrow(t('home.offerEyebrow'), dark: true),
          Text(offerWords(offer), style: context.text.displayLarge.copyWith(color: c.onBand, height: .95)),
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
              // The button itself says it's copied, for a moment.
              ObxValue(
                (copied) => FilledButton.icon(
                  onPressed: () async {
                    try {
                      await Clipboard.setData(ClipboardData(text: code));
                    } catch (_) {
                      return showToast(t('home.codeUse', {'code': code}));
                    }
                    copied.value = true;
                    await Future<void>.delayed(const Duration(seconds: 2));
                    copied.value = false;
                  },
                  style: FilledButton.styleFrom(backgroundColor: c.onBand, foregroundColor: c.band),
                  icon: copied.value ? const Icon(AppIcons.check, size: 18) : null,
                  label: Semantics(
                    liveRegion: true,
                    child: Text(t(copied.value ? 'home.codeCopied' : 'home.copyCode')),
                  ),
                ),
                false.obs,
              ),
              LinkButton(t('home.shopNow'), dark: true, onPressed: () => AppRoutes.openShop('offers')),
            ],
          ),
        ],
      ),
    );
  }
}
