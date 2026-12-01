import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';

/// The heart in the app bar, with how many shades are saved.
class WishlistButton extends StatelessWidget {
  const WishlistButton({super.key});

  @override
  Widget build(BuildContext context) => Obx(() {
    final n = ShopService.to.wish.length;
    return IconButton(
      onPressed: () => Get.toNamed(AppRoutes.wishlist),
      icon: Badge(isLabelVisible: n > 0, label: Text('$n'), child: const Icon(AppIcons.heart, size: 24)),
      tooltip: t('nav.wishlistCount', {'n': n}),
    );
  });
}
