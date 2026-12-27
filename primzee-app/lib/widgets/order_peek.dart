import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/bag/model/cart.dart';
import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/item_photo.dart';
import 'package:primzee/widgets/order_totals.dart';

/// "Your order … QAR 79" at the top of checkout, folded: what is in it and the totals open under it (the website's .peek).
class OrderPeek extends StatelessWidget {
  const OrderPeek(this.q, {super.key});

  final Cart q;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, head = context.text.labelLarge;
    return Material(
      color: c.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: BorderSide(color: c.line2),
      ),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        minTileHeight: 56,
        tilePadding: const EdgeInsets.symmetric(horizontal: 16),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
        shape: const Border(),
        collapsedShape: const Border(),
        showTrailingIcon: false,
        title: Row(
          spacing: 12,
          children: [
            Expanded(
              child: Row(
                spacing: 8,
                children: [
                  Flexible(child: Text(t('checkout.summary'), style: head)),
                  Builder(
                    builder: (context) {
                      final tile = ExpansibleController.of(context);
                      return ListenableBuilder(
                        listenable: tile,
                        builder: (_, _) => AnimatedRotation(
                          turns: tile.isExpanded ? .5 : 0,
                          duration: AppMotion.of(context, const Duration(milliseconds: 200)),
                          child: Icon(AppIcons.caretDown, size: 14, color: c.muted),
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
            Text(money(q.amountDue), style: head),
          ],
        ),
        children: [for (final line in q.lines) _line(context, line), const SizedBox(height: 10), OrderTotals(q)],
      ),
    );
  }

  Widget _line(BuildContext context, CartLine line) {
    final c = context.colors, small = context.text.bodySmall.copyWith(color: c.muted), lenses = line.lenses;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: c.line)),
      ),
      child: Row(
        spacing: 14,
        children: [
          Badge(
            largeSize: 22,
            padding: const EdgeInsets.symmetric(horizontal: 7),
            offset: const Offset(9, -9),
            label: Text('${line.quantity}', semanticsLabel: '× ${line.quantity}'),
            child: ItemPhoto(
              kind: line.kind,
              hex: line.hex,
              image: line.image,
              label: '${line.name}, ${line.shade}',
              size: 56,
            ),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 2,
              children: [
                if (line.brand.isNotEmpty) Eyebrow(line.brand),
                Text(line.name, style: context.text.labelLarge.copyWith(height: 1.3)),
                Text(
                  '${line.shade} · ${line.kind == 'lenses' ? (line.power == '0' ? t('bag.noPower') : power(line.power)) : itemText(line.label, line.power)}',
                  style: small,
                ),
                if (lenses != null)
                  Text(
                    t('bag.withLenses', {
                      'lenses': [
                        lenses['package_name'],
                        lenses['lens_index'],
                      ].where((s) => '${s ?? ''}'.isNotEmpty).join(' · '),
                    }),
                    style: small,
                  ),
                // Sold out since: the order would be refused, so back to the bag to take it out.
                if (line.available == 0)
                  InkWell(
                    onTap: () {
                      Get.until((route) => route.isFirst);
                      MainNavigationController.to.tab.value = MainNavigationController.bag;
                    },
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Text(
                        t('bag.unavailable'),
                        style: small.copyWith(
                          color: c.error,
                          fontWeight: FontWeight.w600,
                          decoration: TextDecoration.underline,
                          decorationColor: c.error,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          ConstrainedBox(
            constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .26),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(money(line.price), style: context.text.labelLarge),
            ),
          ),
        ],
      ),
    );
  }
}
