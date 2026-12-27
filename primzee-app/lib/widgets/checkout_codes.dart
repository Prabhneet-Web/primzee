import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/fold.dart';
import 'package:primzee/widgets/labeled_field.dart';

/// "Have a promo or gift card code?", folded away as on the website: a promotion code for the bag, and a gift
/// card (a guest's pays this order; a signed-in shopper's goes into the wallet). Each shows its own problem; one that is
/// used shows in its field's place, with Remove.
class CheckoutCodes extends StatelessWidget {
  const CheckoutCodes({super.key, required this.controller});

  final CheckoutController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final q = controller.quote.value!, c = context.colors, gift = controller.giftCode.value;
    // Named by its hint, as the website: with an answer in it, the button beside it still says what it is for.
    Widget row(TextEditingController input, String name, VoidCallback apply, String error, {String? help}) =>
        LabeledField(
          label: '',
          help: help,
          error: error,
          child: Row(
            spacing: 8,
            children: [
              Expanded(
                child: Semantics(
                  label: name,
                  child: TextField(
                    controller: input,
                    textCapitalization: TextCapitalization.characters,
                    autocorrect: false,
                    onSubmitted: (_) => apply(),
                    decoration: InputDecoration(hintText: name, enabledBorder: problemBorder(context, error)),
                  ),
                ),
              ),
              OutlinedButton(
                onPressed: apply,
                style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 18)),
                child: Text(t('checkout.apply')),
              ),
            ],
          ),
        );
    Widget used(String words, VoidCallback remove) => Container(
      padding: const EdgeInsetsDirectional.fromSTEB(14, 2, 6, 2),
      decoration: BoxDecoration(
        border: Border.all(color: c.accent),
        borderRadius: BorderRadius.circular(AppRadius.field),
      ),
      child: Row(
        spacing: 8,
        children: [
          Icon(AppIcons.check, size: 16, color: c.accent),
          Expanded(child: Text(words, style: context.text.titleSmall)),
          TextButton(
            onPressed: remove,
            child: Text(t('checkout.removeCoupon'), semanticsLabel: '${t('checkout.removeCoupon')}, $words'),
          ),
        ],
      ),
    );
    final coupon = q.coupon ?? '';
    return Fold(
      t('checkout.haveCode'),
      small: true,
      open: coupon.isNotEmpty || gift.isNotEmpty,
      below: true,
      children: [
        if (coupon.isNotEmpty)
          used(coupon, controller.removeCoupon)
        else
          row(controller.couponInput, t('checkout.coupon'), controller.applyCoupon, controller.couponError.value),
        const SizedBox(height: 10),
        if (gift.isNotEmpty)
          used(
            t('checkout.giftCardEnding', {'last': gift.substring(gift.length.clamp(4, 99) - 4)}),
            controller.removeGift,
          )
        else
          row(
            controller.giftInput,
            t('checkout.giftCard'),
            controller.applyGift,
            controller.giftError.value,
            help: AuthService.to.signedIn ? t('checkout.giftCardToWallet') : null,
          ),
      ],
    );
  });
}
