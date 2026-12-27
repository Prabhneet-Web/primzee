import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/orders_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/order_card.dart';

/// Every order, newest first, each on its card (OrderCard).
class OrdersScreen extends GetView<OrdersController> {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context) => AccountPage(
    title: t('account.orders'),
    list: controller,
    thumb: true,
    emptyIcon: AppIcons.box,
    emptyTitle: t('order.none'),
    emptyText: t('order.noneText'),
    emptyAction: FilledButton(
      onPressed: () => MainNavigationController.to.open(MainNavigationController.shop),
      child: Text(t('bag.explore')),
    ),
    row: (o) => Padding(padding: const EdgeInsets.only(bottom: 14), child: OrderCard(o)),
  );
}
