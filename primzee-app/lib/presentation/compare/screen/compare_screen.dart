import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/compare/controller/compare_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/rich_words.dart';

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
          return [
            const Padding(
              padding: EdgeInsets.all(40),
              child: Center(child: CircularProgressIndicator(strokeWidth: 1.5)),
            ),
          ];
        }
        if (controller.failed.value) return [LoadFailed(onRetry: controller.load)];
        final products = controller.products, kind = products.firstOrNull?.kind;
        if (products.length < 2 || products[1].kind != kind) {
          return [
            EmptyState(
              title: plain(t('compare.emptyTitle')),
              text: t('compare.emptyText'),
              action: OutlinedButton(onPressed: Get.back, child: Text(caps(t('compare.browse')))),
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
            (t('compare.shades'), (p) => p.variants.map((v) => v.name).join(', ')),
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
          spacing: AppSpace.lg,
          children: [for (final p in products) Expanded(child: cell(p))],
        );
        return [
          pair(
            (p) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: AppSpace.xs,
              children: [
                if (kind != 'lenses' && p.variants.isNotEmpty && p.photos(p.variants.first.code).isNotEmpty)
                  AspectRatio(
                    aspectRatio: 1,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: NetImage(p.photos(p.variants.first.code).first.url, label: p.name),
                    ),
                  )
                else
                  LensArt(p.variants.firstOrNull?.hex ?? '', label: p.name),
                Text(caps(p.brand), style: context.text.labelSmall.copyWith(color: c.accent)),
                Text(p.name, style: context.text.headlineSmall),
                Text(money(p.priceFrom), style: context.text.titleSmall),
              ],
            ),
          ),
          for (final (label, value) in rows) ...[
            Divider(height: AppSpace.xxl, color: c.line),
            Text(caps(label), style: context.text.labelMedium.copyWith(color: c.muted)),
            const SizedBox(height: AppSpace.sm),
            pair((p) => Text(value(p), style: context.text.bodyMedium)),
          ],
          Divider(height: AppSpace.xxl, color: c.line),
          pair(
            (p) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: AppSpace.sm,
              children: [
                FilledButton(
                  onPressed: () => AppRoutes.openProduct(p.slug),
                  child: Text(caps(t(kind == 'lenses' ? 'compare.choose' : 'compare.chooseAny'))),
                ),
                TextButton(
                  onPressed: () => ShopService.to.toggleCompare(p.slug),
                  child: Text(caps(t('compare.remove'))),
                ),
              ],
            ),
          ),
        ];
      },
    );
  }
}
