import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/wishlist/screen/wishlist_screen.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';

/// The heart in the app bar, with how many styles are saved (as many as the wishlist shows).
class WishlistButton extends StatelessWidget {
  const WishlistButton({super.key});

  @override
  Widget build(BuildContext context) => Obx(() {
    final n = WishlistScreen.saved().length;
    return IconButton(
      onPressed: () => Get.toNamed(AppRoutes.wishlist),
      icon: Badge(isLabelVisible: n > 0, label: Text('$n'), child: const Icon(AppIcons.heart, size: 24)),
      tooltip: t('nav.wishlistCount', {'n': n}),
    );
  });
}
