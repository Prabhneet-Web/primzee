import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/gift_cards/controller/gift_cards_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/widgets/form_sheet.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/notice_box.dart';

/// Check a balance: the code from the gift card email, then what's left on it and until when. A job of its own, so
/// it opens over the page rather than sitting under the form as a second button beside Pay.
class GiftBalanceSheet extends StatelessWidget {
  const GiftBalanceSheet({super.key, required this.controller});

  final GiftCardsController controller;

  static void open(GiftCardsController controller) {
    controller.balance.value = '';
    openSheet(GiftBalanceSheet(controller: controller));
  }

  @override
  Widget build(BuildContext context) => Obx(
    () => FormSheet(
      title: t('gift.balanceTitle'),
      children: [
        LabeledField(
          label: t('gift.code'),
          child: TextField(
            controller: controller.code,
            textCapitalization: TextCapitalization.characters,
            autocorrect: false,
            enableSuggestions: false,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => controller.check(),
            decoration: const InputDecoration(hintText: 'PRZG-XXXX-XXXX-XXXX'),
          ),
        ),
        FilledButton(
          onPressed: controller.checking.value ? null : controller.check,
          child: Text(caps(t('gift.check'))),
        ),
        if (controller.balance.value.isNotEmpty)
          Semantics(
            liveRegion: true,
            child: NoticeBox(
              controller.balance.value,
              icon: controller.balanceFound.value ? AppIcons.wallet : AppIcons.warning,
            ),
          ),
      ],
    ),
  );
}
