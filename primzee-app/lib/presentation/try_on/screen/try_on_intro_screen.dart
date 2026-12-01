import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/swatches.dart';
import 'package:primzee/widgets/wordmark.dart';

/// The Try on tab, the try-on's own dark stage: the chosen shade as a glowing lens, every shade the camera can show
/// to pick from, and one clear "Open the camera" (it starts only then, never on its own).
class TryOnIntroScreen extends StatelessWidget {
  const TryOnIntroScreen({super.key});

  @override
  Widget build(BuildContext context) => ObxValue((index) => _stage(context, index), 0.obs);

  Widget _stage(BuildContext context, RxInt index) {
    final c = context.colors;
    final shades = <(Product, Variant)>[
      for (final p in ShopService.to.products)
        for (final v in p.variants)
          if (v.tryOn) (p, v),
    ];
    final has = shades.isNotEmpty;
    final at = has ? index.value.clamp(0, shades.length - 1) : 0;
    final pick = has ? shades[at] : null;
    final glow = hexColor(pick?.$2.hex ?? '#6E3462');
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: c.band,
        appBar: AppBar(
          backgroundColor: c.band,
          foregroundColor: c.onBand,
          shape: const Border(),
          systemOverlayStyle: SystemUiOverlayStyle.light,
          title: Wordmark(color: c.onBand),
        ),
        // Clear of the tab bar, which the pages run under (SafeArea reads its height).
        bottomNavigationBar: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(AppSpace.screen, 8, AppSpace.screen, 12),
            child: FilledButton(
              onPressed: () => Get.toNamed(AppRoutes.tryOn, arguments: pick?.$2.code),
              style: FilledButton.styleFrom(
                backgroundColor: c.onBand,
                foregroundColor: c.onCta,
                minimumSize: const Size.fromHeight(56),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                spacing: 10,
                children: [const Icon(AppIcons.camera, size: 20), Text(caps(t('home.tryOpen')))],
              ),
            ),
          ),
        ),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.screen, 12, AppSpace.screen, 32),
          children: [
            Eyebrow(t('home.tryEyebrow'), dark: true),
            const SizedBox(height: 12),
            Semantics(
              header: true,
              child: RichWords(
                t('home.tryTitle'),
                dark: true,
                style: context.text.displaySmall.copyWith(color: c.onBand),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              t('home.tryText'),
              style: context.text.bodyLarge.copyWith(color: c.bandText, fontWeight: FontWeight.w300),
            ),
            const SizedBox(height: 28),
            // The chosen shade, glowing in its own colour.
            Center(
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 400),
                curve: Curves.easeOutCubic,
                width: 240,
                height: 240,
                padding: const EdgeInsets.all(28),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [glow.withValues(alpha: .45), glow.withValues(alpha: .08), Colors.transparent],
                  ),
                ),
                child: LensArt(
                  pick?.$2.hex ?? '#6E3462',
                  label: pick == null ? null : '${pick.$1.name}, ${pick.$2.name}',
                ),
              ),
            ),
            if (pick != null) ...[
              const SizedBox(height: 8),
              Text(
                pick.$2.name,
                textAlign: TextAlign.center,
                style: context.text.headlineMedium.copyWith(
                  color: c.onBand,
                  fontStyle: FontStyle.italic,
                  fontWeight: FontWeight.w400,
                ),
              ),
              Text(
                caps('${pick.$1.brand} · ${pick.$1.name}'),
                textAlign: TextAlign.center,
                style: context.text.labelMedium.copyWith(color: c.bandMuted),
              ),
              const SizedBox(height: 16),
              Center(
                child: Swatches(
                  [for (final s in shades) s.$2],
                  selected: at,
                  onSelect: (i) => index.value = i,
                  label: t('home.pickerLabel'),
                  large: true,
                  dark: true,
                ),
              ),
            ],
            const SizedBox(height: 12),
            Text(
              t('app.tryOnPrivate'),
              textAlign: TextAlign.center,
              style: context.text.bodySmall.copyWith(color: c.bandMuted),
            ),
            const SizedBox(height: 8),
            Center(
              child: LinkButton(t('home.tryBrowse'), dark: true, onPressed: () => AppRoutes.openShop('bestsellers')),
            ),
          ],
        ),
      ),
    );
  }
}
