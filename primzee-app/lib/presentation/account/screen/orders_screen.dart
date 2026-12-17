import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/orders_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/eyebrow.dart';

/// Every order, newest first, as the website lists them: the number in small plum capitals, the date in Playfair,
/// how many boxes and where it stands, the total; hairlines between. Each opens its page.
class OrdersScreen extends GetView<OrdersController> {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return AccountPage(
      title: t('account.orders'),
      eyebrow: t('account.eyebrow'),
      list: controller,
      emptyTitle: t('order.none'),
      emptyText: t('order.noneText'),
      rows: (rows) => Column(children: rows),
      row: (o) {
        final boxes = [for (final i in o['items'] as List? ?? const []) (i['quantity'] as num?) ?? 0]
            .fold<num>(0, (a, b) => a + b);
        return InkWell(
          onTap: () =>
              Get.toNamed(AppRoutes.order, arguments: (number: '${o['order_number']}', fresh: false, unpaid: false)),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 22),
            decoration: BoxDecoration(
              border: Border(bottom: BorderSide(color: c.line)),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 12,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 6,
                    children: [
                      Eyebrow('${o['order_number']}'),
                      Text(day('${o['placed_at']}'), style: context.text.headlineMedium),
                      Text(
                        '$boxes · ${t('order.status.${o['order_status']}')}',
                        style: context.text.bodyMedium.copyWith(color: c.textSecondary),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  spacing: 18,
                  children: [
                    Text(
                      money(o['total']),
                      style: context.text.titleSmall.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
                    ),
                    Icon(AppIcons.arrowForward, size: 18, color: c.muted),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
