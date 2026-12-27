import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/orders_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/order_pic.dart';
import 'package:primzee/widgets/state_line.dart';

/// An order in a list, as the website's: what was in it, where it is now, when it comes and what it cost; the whole
/// card opens it. One on its way has a plum edge.
class OrderCard extends StatelessWidget {
  const OrderCard(this.order, {super.key});

  final Map order;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, status = '${order['order_status']}', onTheWay = OrdersController.coming(order);
    final items = [for (final i in order['items'] as List? ?? const []) i as Map];
    final number = '${order['order_number']}';
    final tone = switch (status) {
      'delivered' => c.success,
      'cancelled' || 'returned' || 'partially_returned' => c.muted,
      'payment_failed' || 'pending_payment' => c.error,
      _ => c.accent,
    };
    return Semantics(
      button: true,
      child: Material(
        color: onTheWay ? c.accent.withValues(alpha: .05) : c.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.panel),
          side: BorderSide(color: onTheWay ? c.accent.withValues(alpha: .45) : c.line),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => Get.toNamed(AppRoutes.order, arguments: (number: number, fresh: false, unpaid: false)),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 16,
              children: [
                if (items.isNotEmpty)
                  OrderPic(items.first, size: 72, round: true, badge: items.length > 1 ? '+${items.length - 1}' : ''),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 3,
                    children: [
                      StateLine(t('order.status.$status'), color: tone),
                      Text(
                        [
                          for (final i in items)
                            '${i['product_name']}'
                                '${(i['quantity'] as num? ?? 1) > 1 ? '\u00a0×\u00a0${i['quantity']}' : ''}',
                        ].join(WordsService.to.isArabic ? '، ' : ', '),
                        style: context.text.titleLarge.copyWith(height: 1.3),
                      ),
                      Text(
                        '${day('${order['placed_at']}', long: true)} · \u2066$number\u2069',
                        style: context.text.bodyMedium.copyWith(color: c.muted),
                      ),
                      if (order['promised_by'] case final String by when onTheWay)
                        Text(t('order.arrivesBy', {'date': dayAs(by, 'EEE d MMM')}), style: context.text.labelMedium),
                      Padding(
                        padding: const EdgeInsets.only(top: 9),
                        child: SizedBox(
                          width: double.infinity,
                          child: Wrap(
                            alignment: WrapAlignment.spaceBetween,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 8,
                            runSpacing: 4,
                            children: [
                              Text(
                                money(order['total']),
                                style: context.text.bodyLarge.copyWith(
                                  fontWeight: FontWeight.w600,
                                  fontFeatures: const [FontFeature.tabularFigures()],
                                ),
                              ),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                spacing: 6,
                                children: [
                                  Text(
                                    t('account.viewOrder'),
                                    style: context.text.labelMedium.copyWith(color: c.accent),
                                  ),
                                  Icon(AppIcons.arrowForward, size: 16, color: c.accent),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
