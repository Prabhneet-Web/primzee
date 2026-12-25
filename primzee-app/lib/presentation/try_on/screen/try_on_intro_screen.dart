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
import 'package:primzee/widgets/band_tabs.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/swatches.dart';
import 'package:primzee/widgets/logo.dart';

/// The Try on tab, the try-on's own dark stage: the chosen shade as a glowing lens (a frame or lashes: their photo),
/// everything the camera can show to pick from, a category at a time, and one clear "Open the camera" (it starts only
/// then, never on its own).
class TryOnIntroScreen extends StatelessWidget {
  const TryOnIntroScreen({super.key});

  @override
  Widget build(BuildContext context) => ObxValue((index) => _stage(context, index), 0.obs);

  Widget _stage(BuildContext context, RxInt index) {
    final c = context.colors, shop = ShopService.to;
    final any = shop.several ? 'Any' : ''; // words for everything the shop sells, as the website's
    // Lenses first, so the tab opens on a shade as the camera does (TryOnController).
    final shades = <(Product, Variant)>[
      for (final p in [...shop.lenses, ...shop.products.where((p) => !p.isLenses)])
        for (final v in p.variants)
          if (v.tryOn) (p, v),
    ];
    final has = shades.isNotEmpty;
    final at = has ? index.value.clamp(0, shades.length - 1) : 0;
    final pick = has ? shades[at] : null;
    final lens = pick?.$1.isLenses ?? true;
    final hex = pick != null && lens ? pick.$2.hex : '#6E3462', glow = hexColor(hex);
    // Only the chosen category is offered: a frame is never lost among lenses, and its photos load when asked for.
    final kinds = [
      for (final k in shop.categories)
        if (shades.any((s) => s.$1.kind == k.kind)) k,
    ];
    final group = [
      for (final (i, s) in shades.indexed)
        if (s.$1.kind == pick?.$1.kind) i,
    ];
    Product of(String code) => shades.firstWhere((s) => s.$2.code == code).$1;
    String? photo(String code) => of(code).cardPhotos(code).firstOrNull?.url;
    // A frame is known by its product's name, a lens by its shade's.
    String nameOf(String code) {
      final p = of(code), v = p.variants.firstWhere((v) => v.code == code);
      return p.variants.length > 1 ? '${p.name}, ${v.name}' : p.name;
    }

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: c.band,
        appBar: AppBar(
          backgroundColor: c.band,
          foregroundColor: c.onBand,
          shape: const Border(),
          systemOverlayStyle: SystemUiOverlayStyle.light,
          title: const Logo(onBand: true),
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
                foregroundColor: c.band,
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
                t('home.tryTitle$any'),
                dark: true,
                style: context.text.displaySmall.copyWith(color: c.onBand),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              t('home.tryText$any'),
              style: context.text.bodyLarge.copyWith(color: c.bandText, fontWeight: FontWeight.w300),
            ),
            SizedBox(height: kinds.length > 1 ? 20 : 28),
            if (kinds.length > 1) ...[
              Center(
                child: BandTabs(
                  [for (final k in kinds) k.name],
                  selected: kinds.indexWhere((k) => k.kind == pick!.$1.kind),
                  onPick: (i) => index.value = shades.indexWhere((s) => s.$1.kind == kinds[i].kind),
                  label: t('shop.categories'),
                ),
              ),
              const SizedBox(height: 8),
            ],
            // The chosen shade, glowing in its own colour; a frame or lashes: its photo, whole, on white.
            Center(
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 400),
                curve: Curves.easeOutCubic,
                width: 240,
                height: 240,
                padding: EdgeInsets.all(lens ? 28 : 12),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [glow.withValues(alpha: .45), glow.withValues(alpha: .08), Colors.transparent],
                  ),
                ),
                child: lens
                    ? LensArt(hex, label: pick == null ? null : '${pick.$1.name}, ${pick.$2.name}')
                    : ClipOval(
                        child: ColoredBox(
                          color: c.onBand,
                          child: NetImage(photo(pick!.$2.code) ?? '', fit: BoxFit.contain, label: nameOf(pick.$2.code)),
                        ),
                      ),
              ),
            ),
            if (pick != null) ...[
              const SizedBox(height: 8),
              Text(
                lens ? pick.$2.name : pick.$1.name,
                textAlign: TextAlign.center,
                style: context.text.headlineMedium.copyWith(
                  color: c.onBand,
                  fontStyle: FontStyle.italic,
                  fontWeight: FontWeight.w400,
                ),
              ),
              Text(
                caps(
                  [
                    pick.$1.brand,
                    if (lens) pick.$1.name else if (pick.$1.variants.length > 1) pick.$2.name,
                  ].join(' · '),
                ),
                textAlign: TextAlign.center,
                style: context.text.labelMedium.copyWith(color: c.bandMuted),
              ),
              const SizedBox(height: 16),
              Center(
                child: Swatches(
                  [for (final i in group) shades[i].$2],
                  selected: group.indexOf(at),
                  onSelect: (i) => index.value = group[i],
                  label: lens
                      ? t('home.pickerLabel')
                      : t('home.pickerLabelAny', {
                          'category': kinds.where((k) => k.kind == pick.$1.kind).firstOrNull?.name ?? '',
                        }),
                  large: true,
                  dark: true,
                  photo: lens ? null : photo,
                  nameOf: lens ? null : nameOf,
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
              child: LinkButton(
                t('home.tryBrowse$any'),
                dark: true,
                onPressed: () => AppRoutes.openShop('bestsellers'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
