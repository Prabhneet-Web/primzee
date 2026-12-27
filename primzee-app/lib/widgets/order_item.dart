import 'package:flutter/material.dart';

import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/order_lenses.dart';
import 'package:primzee/widgets/order_pic.dart';
import 'package:primzee/widgets/review_sheet.dart';

/// One piece on an order's page, as the website's: its picture (how many, when more than one), its name and shade,
/// what it cost; the lenses in it, and its review once it has arrived.
class OrderItem extends StatelessWidget {
  const OrderItem(this.item, {super.key, required this.controller});

  final Map item;
  final OrderController controller;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, many = item['quantity'] as num? ?? 1, status = controller.order.value?['order_status'];
    // Before the code and points, as the website: those are the summary's own lines.
    final price = Text(
      money((num.tryParse('${item['unit_price']}') ?? 0) * many),
      style: context.text.bodyLarge.copyWith(
        fontSize: context.text.labelLarge.fontSize,
        fontWeight: FontWeight.w600,
        fontFeatures: const [FontFeature.tabularFigures()],
      ),
    );
    // On a small phone, or with large text, the price goes under the name, which keeps its room.
    final under = MediaQuery.sizeOf(context).width < 350 || MediaQuery.textScalerOf(context).scale(10) > 12;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Row(
        spacing: 16,
        children: [
          OrderPic(item, size: 64, badge: many > 1 ? '$many' : ''),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 3,
              children: [
                Text('${item['product_name']}', style: context.text.headlineSmall),
                Text(
                  '${item['variant_name']} · ${itemLabel(item)}',
                  style: context.text.bodySmall.copyWith(color: c.muted),
                ),
                if (under) price,
                if (item['lenses'] case final Map lenses) OrderLenses(lenses, controller: controller),
                if (const ['delivered', 'partially_returned'].contains(status) && AuthService.to.me.value != null)
                  item['reviewed'] == true
                      ? Text(t('order.reviewDone'), style: context.text.bodySmall.copyWith(color: c.success))
                      : TextButton(
                          onPressed: () =>
                              ReviewSheet.open(controller, '${item['sku_code']}', '${item['product_name']}'),
                          style: TextButton.styleFrom(padding: EdgeInsets.zero),
                          child: Text(t('order.review')),
                        ),
              ],
            ),
          ),
          if (!under) price,
        ],
      ),
    );
  }
}
