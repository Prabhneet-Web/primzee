import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/widgets/counted_icon.dart';

/// The bag with its pieces, on the pages over the tabs: the way back to it, and what just landed in it.
class BagButton extends StatelessWidget {
  const BagButton({super.key, this.size = 24});

  final double size;

  @override
  Widget build(BuildContext context) => Obx(() {
    final cart = CartService.to;
    return IconButton(
      onPressed: () => MainNavigationController.to.open(MainNavigationController.bag),
      icon: CountedIcon(
        icon: Icon(AppIcons.handbag, size: size),
        count: cart.count,
        added: cart.added.value,
      ),
      tooltip: t('nav.bag', {'n': cart.count}),
    );
  });
}
