import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/sheet.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// "Review {name}": one to five stars, an optional title and words. Staff approve reviews before they show.
class ReviewSheet extends StatelessWidget {
  const ReviewSheet({super.key, required this.controller, required this.sku, required this.name});

  final OrderController controller;
  final String sku, name;

  static void open(OrderController controller, String sku, String name) {
    controller.rating.value = 0;
    controller.reviewTitle.clear();
    controller.reviewBody.clear();
    openSheet(ReviewSheet(controller: controller, sku: sku, name: name));
  }

  @override
  Widget build(BuildContext context) => SafeArea(
    child: Obx(
      () => ListView(
        shrinkWrap: true,
        padding: EdgeInsets.fromLTRB(AppSpace.screen, 0, AppSpace.screen, MediaQuery.viewInsetsOf(context).bottom + 24),
        children: [
          Text(t('order.reviewOf', {'name': name}), style: context.text.headlineMedium),
          const SizedBox(height: 12),
          Text(caps(t('order.reviewRating')), style: context.text.labelMedium),
          Row(
            children: [
              for (var n = 1; n <= 5; n++)
                IconButton(
                  onPressed: () => controller.rating.value = n,
                  tooltip: t('order.reviewStars', {'n': n}),
                  icon: Icon(
                    n <= controller.rating.value ? AppIcons.starFill : AppIcons.star,
                    color: context.colors.accent,
                    size: 32,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          LabeledField(
            label: t('order.reviewTitle'),
            child: TextField(controller: controller.reviewTitle, decoration: InputDecoration()),
          ),
          const SizedBox(height: 12),
          LabeledField(
            label: t('order.reviewBody'),
            child: TextField(controller: controller.reviewBody, maxLines: 4, decoration: InputDecoration()),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: controller.busy.value ? null : () => controller.sendReview(sku),
            child: Text(caps(t('order.reviewSend'))),
          ),
        ],
      ),
    ),
  );
}
