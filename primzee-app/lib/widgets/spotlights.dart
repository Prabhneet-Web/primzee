import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/widgets/spread.dart';

/// Once Glasses or Eyelashes are on, a spread each: one of its products, large, for every frame shape or lash style.
/// None while only Lenses sell.
class Spotlights extends StatelessWidget {
  const Spotlights({super.key});

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, others = HomeController.to.others;
    // Its own Obx: the filters arrive after the page is drawn, and a category can be switched on or off meanwhile.
    return Obx(
      () => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final category in shop.categories)
            if (others[category.slug] case final filters?)
              if (filters.lead case final lead?) Spread(category, filters, lead, key: ValueKey(category.slug)),
        ],
      ),
    );
  }
}
