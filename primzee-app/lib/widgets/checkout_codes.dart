import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// "Have a promo or gift card code?", folded away as on the website: a promotion code for the bag, and a gift
/// card (a guest's pays this order; a signed-in shopper's goes into the wallet). Each shows its own problem.
class CheckoutCodes extends StatelessWidget {
  const CheckoutCodes({super.key, required this.controller});

  final CheckoutController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final q = controller.quote.value!, c = context.colors;
    Widget row(TextEditingController input, String label, VoidCallback apply, String error) => Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 10,
      children: [
        Expanded(
          child: LabeledField(
            label: label,
            error: error.isEmpty ? null : error,
            child: TextField(
              controller: input,
              textCapitalization: TextCapitalization.characters,
              onSubmitted: (_) => apply(),
              decoration: InputDecoration(enabledBorder: problemBorder(context, error.isEmpty ? null : error)),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: OutlinedButton(onPressed: apply, child: Text(caps(t('checkout.apply')))),
        ),
      ],
    );
    final hasCode = q.coupon != null && q.coupon!.isNotEmpty;
    return ExpansionTile(
      title: Text(caps(t('checkout.haveCode')), style: context.text.labelMedium),
      tilePadding: EdgeInsets.zero,
      shape: const Border(),
      collapsedShape: const Border(),
      initiallyExpanded: hasCode || controller.giftCode.value.isNotEmpty,
      childrenPadding: const EdgeInsets.only(bottom: 8),
      children: [
        if (hasCode)
          Row(
            children: [
              Expanded(child: Text('${t('checkout.coupon')}: ${q.coupon}', style: context.text.titleSmall)),
              TextButton(onPressed: controller.removeCoupon, child: Text(caps(t('checkout.removeCoupon')))),
            ],
          )
        else
          row(controller.couponInput, t('checkout.coupon'), controller.applyCoupon, controller.couponError.value),
        const SizedBox(height: 12),
        row(
          controller.giftInput,
          AuthService.to.signedIn ? t('checkout.giftCardToWallet') : t('checkout.giftCard'),
          controller.applyGift,
          controller.giftError.value.isNotEmpty ? controller.giftError.value : q.giftCardError,
        ),
        if (controller.giftCode.value.isNotEmpty && q.giftCardError.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              t('checkout.giftCardEnding', {
                'last': controller.giftCode.value.substring(controller.giftCode.value.length.clamp(4, 99) - 4),
              }),
              style: context.text.bodySmall.copyWith(color: c.success),
            ),
          ),
      ],
    );
  });
}
