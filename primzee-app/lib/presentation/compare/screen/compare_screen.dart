import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/compare/controller/compare_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/card_photo.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/grid_skeleton.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/page_scaffold.dart';

/// Two styles side by side, with a way to each: for lenses their family, shades, wear, effect, power range and
/// character; for frames and lashes every detail either has, then what each comes in (the website's compare page).
class CompareScreen extends GetView<CompareController> {
  const CompareScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return PageScaffold(
      eyebrow: t('compare.eyebrow'),
      title: t(ShopService.to.several ? 'compare.titleAny' : 'compare.title'),
      intro: t('compare.lede'),
      body: () {
        if (controller.loading.value) {
          return const [GridSkeleton(count: 2)];
        }
        if (controller.failed.value) return [LoadFailed(onRetry: controller.load)];
        final products = controller.products, kind = products.firstOrNull?.kind;
        if (products.length < 2 || products[1].kind != kind) {
          return [
            EmptyState(
              eyebrow: t('compare.emptyEyebrow'),
              title: t('compare.emptyTitle'),
              text: t('compare.emptyText'),
              action: OutlinedButton(onPressed: Get.back, child: Text(t('compare.browse'))),
            ),
          ];
        }
        String range(Product p) {
          final ps = [for (final s in p.variants.firstOrNull?.skus ?? const []) ?num.tryParse(s.power)];
          if (ps.isEmpty) return '';
          return '${power('${ps.reduce((a, b) => a > b ? a : b)}')} … ${power('${ps.reduce((a, b) => a < b ? a : b)}')}';
        }

        String joined(Iterable<String> values) => values.isEmpty ? '–' : listOf(values);
        final rows = <(String, String Function(Product))>[
          if (kind == 'lenses') ...[
            (t('compare.family'), (p) => p.variants.firstOrNull?.attr('color_family')?.label ?? ''),
            (t('compare.shades'), (p) => p.variants.map((v) => v.name).join(comma)),
            (t('compare.wear'), (p) => p.attr('replacement_schedule')?.label ?? ''),
            (t('compare.effect'), (p) => p.attr('effect_intensity')?.label ?? ''),
            (t('compare.powers'), range),
          ] else ...[
            // Every detail either one has, then the sizes (or curls and lengths) each comes in.
            for (final MapEntry(key: code, value: name) in {
              for (final p in products)
                for (final a in p.attributes)
                  if (a.code != 'merch_badge') a.code: a.name,
            }.entries)
              (
                name,
                (p) => joined([
                  for (final a in p.attributes)
                    if (a.code == code) a.label,
                ]),
              ),
            for (final detail in products.first.itemDetails.where((d) => d.isChoice))
              (
                detail.name,
                (p) => joined([
                  for (final v in p.itemDetails.where((d) => d.code == detail.code).firstOrNull?.values ?? const [])
                    // A lash pack says its pairs, as the website's detailLabel (the product page has the same).
                    detail.code != 'lash_pack'
                        ? v.label
                        : v.value == '1'
                        ? t('pdp.pair')
                        : t('pdp.pairs', {'n': v.value}),
                ]),
              ),
          ],
          (t('compare.character'), (p) => p.shortDescription),
        ];
        Widget pair(Widget Function(Product) cell) => Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: AppSpace.md,
          children: [for (final p in products) Expanded(child: cell(p))],
        );
        return [
          pair(
            (p) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: AppSpace.xs,
              children: [
                // The thing itself; a lens on a face.
                Semantics(
                  image: true,
                  label: p.name,
                  child: ClipRRect(
                    borderRadius: AppRadius.leaf,
                    child: AspectRatio(
                      aspectRatio: 1.25,
                      child: switch (p.cardPhotos(p.variants.first.code).firstOrNull) {
                        final photo? => CardPhoto(photo, kind: p.kind, line: .4, ratio: 1.25),
                        null => LensArt(p.variants.first.hex, label: p.name),
                      },
                    ),
                  ),
                ),
                const SizedBox(height: AppSpace.xs),
                if (products.first.brand != products.last.brand)
                  Text(p.brand, style: context.text.bodySmall.copyWith(fontWeight: FontWeight.w600)),
                Text(p.name, style: context.text.headlineSmall),
                Text(money(p.priceFrom), style: context.text.titleSmall),
              ],
            ),
          ),
          for (final (label, value) in rows) ...[
            Divider(height: AppSpace.xxl, color: c.line),
            Text(
              label,
              style: context.text.bodyMedium.copyWith(color: c.muted, fontWeight: FontWeight.w500),
            ),
            const SizedBox(height: 2), // a value belongs to the label over it
            pair((p) => Text(value(p), style: context.text.bodyLarge.copyWith(height: 1.4))),
          ],
          Divider(height: AppSpace.xxl, color: c.line),
          pair(
            (p) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: AppSpace.sm,
              children: [
                FilledButton(
                  onPressed: () => AppRoutes.openProduct(p.slug),
                  style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: AppSpace.md)),
                  child: Text(t(kind == 'lenses' ? 'compare.choose' : 'compare.chooseAny')),
                ),
                TextButton(onPressed: () => ShopService.to.toggleCompare(p.slug), child: Text(t('compare.remove'))),
              ],
            ),
          ),
        ];
      },
    );
  }
}
