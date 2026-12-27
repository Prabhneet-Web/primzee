import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/about/controller/about_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/rolling_number.dart';

/// The shop in numbers, two to a row, as the website's About: how many of each category, and where prices start.
class AboutNumbers extends StatelessWidget {
  const AboutNumbers(this.controller, {super.key});

  final AboutController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final c = context.colors, arabic = WordsService.to.isArabic, stats = AboutController.stats(ShopService.to);
    final figure = context.text.headlineMedium.copyWith(
      height: arabic ? 1.45 : 1.3,
      fontFeatures: const [FontFeature.liningFigures(), FontFeature.tabularFigures()],
    );
    return Column(
      children: [
        for (var row = 0; row < stats.length; row += 2)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 16,
            children: [
              for (final at in [row, row + 1])
                Expanded(
                  child: at >= stats.length
                      ? const SizedBox.shrink()
                      : MergeSemantics(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              spacing: 2,
                              children: [
                                FittedBox(
                                  fit: BoxFit.scaleDown,
                                  child: RollingNumber(stats[at].$2, on: controller.rolled.value, style: figure),
                                ),
                                Text(
                                  arabic ? stats[at].$1 : stats[at].$1.toUpperCase(),
                                  style: context.text.labelSmall.copyWith(
                                    fontWeight: FontWeight.w600,
                                    letterSpacing: arabic ? 0 : 1.68,
                                    color: c.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                ),
            ],
          ),
      ],
    );
  });
}
