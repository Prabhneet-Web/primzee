import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/aura.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/power_change_sheet.dart';
import 'package:primzee/widgets/price_text.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/qty_stepper.dart';

/// A line in the bag, on its own frosted glass card: the photo on the shade's aura; the brand, the name in Playfair
/// and a Remove mark in its corner; a lens's shade and power as a chip that opens Change power (glasses and lashes:
/// their colour and item in words, another is picked on their page); glasses' prescription lenses; then how many and
/// the line's price (and each one's, when there are several). As the website's LineItem (commerce.tsx).
class CartLineTile extends StatelessWidget {
  const CartLineTile(this.line, {super.key});

  final CartLine line;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, cart = CartService.to;
    final powerText = line.power == '0' ? t('bag.noPower') : power(line.power);
    final lenses = line.lenses, isLens = line.kind == 'lenses';
    return Material(
      color: c.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.panel),
        side: BorderSide(color: c.line),
      ),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(12, 12, 4, 12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 14,
          children: [
            InkWell(
              onTap: () => AppRoutes.openProduct(line.slug, shade: line.variantCode),
              borderRadius: BorderRadius.circular(AppRadius.md),
              child: Container(
                width: 84,
                height: 100,
                clipBehavior: Clip.antiAlias,
                decoration: aura(line.hex, radius: BorderRadius.circular(AppRadius.md), day: context.colors.isDay),
                child: line.image.isNotEmpty
                    ? NetImage(line.image, label: '${line.name}, ${line.shade}')
                    : isLens
                    ? Padding(padding: const EdgeInsets.all(16), child: LensArt(line.hex))
                    : null,
              ),
            ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            spacing: 3,
                            children: [
                              Text(
                                caps(line.brand),
                                style: context.text.labelSmall.copyWith(color: c.accent, fontSize: 10.5),
                              ),
                              Text(line.name, style: context.text.headlineSmall),
                            ],
                          ),
                        ),
                      ),
                      IconButton(
                        // Removed at once, with Undo on the toast (the same items back, glasses with their lenses),
                        // as on the website.
                        onPressed: () async {
                          if (!await cart.remove(line)) return;
                          showToast(
                            t('bag.removed', {'name': line.name}),
                            actionLabel: t('bag.undo'),
                            onAction: () => cart.add([
                              {
                                'sku_code': line.sku,
                                'quantity': line.quantity,
                                if (lenses?['prescription_id'] != null)
                                  'lenses': {
                                    'use': lenses!['use'],
                                    'package_id': lenses['package_id'],
                                    'extra_ids': lenses['extra_ids'] ?? const [],
                                    'prescription_id': lenses['prescription_id'],
                                  },
                              },
                            ], reorderDays: line.reorderDays),
                          );
                        },
                        tooltip: t('bag.remove'),
                        icon: Icon(AppIcons.x, size: 18, color: c.muted),
                      ),
                    ],
                  ),
                  // Glasses, lashes: the colour and the item; another is picked on their page (the photo goes there).
                  if (!isLens)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Text(
                        '${line.shade} · ${itemText(line.label, line.power)}',
                        style: context.text.bodySmall.copyWith(color: c.textSecondary),
                      ),
                    )
                  else
                    // The shade and power, tappable: another power of the same shade.
                    Semantics(
                      button: true,
                      label: '${t('bag.changePower')}: ${line.shade}, $powerText',
                      excludeSemantics: true,
                      child: InkWell(
                        onTap: () => PowerChangeSheet.open(line),
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              color: c.hover,
                              borderRadius: BorderRadius.circular(AppRadius.pill),
                            ),
                            child: Padding(
                              padding: const EdgeInsetsDirectional.fromSTEB(8, 7, 12, 7),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                spacing: 7,
                                children: [
                                  IrisDot(line.hex, size: 14),
                                  Flexible(
                                    // Wraps, never cut: the power is what the shopper checks here.
                                    child: Text(
                                      '${line.shade} · $powerText',
                                      style: context.text.bodySmall.copyWith(color: c.textSecondary),
                                    ),
                                  ),
                                  Icon(AppIcons.pencil, size: 13, color: c.accent),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  if (lenses != null)
                    Text(
                      t('bag.withLenses', {
                            'lenses': [
                              lenses['package_name'],
                              lenses['lens_index'],
                              ...lenses['extras'] as List? ?? const [],
                            ].where((s) => '${s ?? ''}'.isNotEmpty).join(' · '),
                          }) +
                          ('${lenses['prescription_name'] ?? ''}'.isEmpty
                              ? ''
                              : ' · ${t('bag.lensesFor', {'name': '\u2068${lenses['prescription_name']}\u2069'})}'),
                      style: context.text.bodySmall.copyWith(color: c.textSecondary),
                    ),
                  // The lenses can't be made as chosen any more (the prescription expired…): the API says why.
                  if ('${lenses?['problem'] ?? ''}' case final problem when problem.isNotEmpty)
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        problem,
                        style: context.text.bodySmall.copyWith(color: c.error, fontWeight: FontWeight.w600),
                      ),
                    ),
                  // Sold out or taken off sale since it went in the bag: said on the line, as the website.
                  if (line.available == 0)
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        t('bag.unavailable'),
                        style: context.text.bodySmall.copyWith(color: c.error, fontWeight: FontWeight.w600),
                      ),
                    ),
                  if (line.reorderDays != null)
                    Text(
                      t('bag.reorderEvery', {'n': line.reorderDays!}),
                      style: context.text.bodySmall.copyWith(color: c.accent),
                    ),
                  const SizedBox(height: 8),
                  // The stepper, and the price always at the card's edge; a very big price with large text shrinks.
                  Padding(
                    padding: const EdgeInsetsDirectional.only(end: 8),
                    child: Row(
                      spacing: 12,
                      children: [
                        Obx(
                          () => QtyStepper(
                            value: cart.quantityOf(line),
                            max: line.available.clamp(1, 10),
                            onChanged: (n) => cart.setQuantity(line, n),
                          ),
                        ),
                        Expanded(
                          child: Align(
                            alignment: AlignmentDirectional.centerEnd,
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: AlignmentDirectional.centerEnd,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  PriceText(line.total, style: context.text.titleMedium),
                                  if (line.quantity > 1)
                                    Text(
                                      t('bag.each', {'price': money(line.unitPrice)}),
                                      style: context.text.bodySmall.copyWith(color: c.muted),
                                    ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
