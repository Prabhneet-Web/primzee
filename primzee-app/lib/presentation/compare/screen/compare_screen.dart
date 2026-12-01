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
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/rich_words.dart';

/// Two styles side by side: family, shades, wear, effect, power range and character, with a way to each.
class CompareScreen extends GetView<CompareController> {
  const CompareScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return PageScaffold(
      eyebrow: t('compare.eyebrow'),
      title: t('compare.title'),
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
        final products = controller.products;
        if (products.length < 2) {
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

        final rows = <(String, String Function(Product))>[
          (t('compare.family'), (p) => p.variants.firstOrNull?.attr('color_family')?.label ?? ''),
          (t('compare.shades'), (p) => p.variants.map((v) => v.name).join(', ')),
          (t('compare.wear'), (p) => p.attr('replacement_schedule')?.label ?? ''),
          (t('compare.effect'), (p) => p.attr('effect_intensity')?.label ?? ''),
          (t('compare.powers'), range),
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
                FilledButton(onPressed: () => AppRoutes.openProduct(p.slug), child: Text(caps(t('compare.choose')))),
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
