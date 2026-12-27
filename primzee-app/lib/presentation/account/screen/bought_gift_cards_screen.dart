import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/bought_gift_cards_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/gift_code_box.dart';
import 'package:primzee/widgets/section_card.dart';

/// Gift cards the shopper bought, as the website's Account › Gift cards: the value and who it's for, what's left and
/// until when, whether it was emailed, and the code to share or copy while it can still be spent.
class BoughtGiftCardsScreen extends GetView<BoughtGiftCardsController> {
  const BoughtGiftCardsScreen({super.key});

  @override
  Widget build(BuildContext context) => AccountPage(
    title: t('app.giftCardsBought'),
    list: controller,
    emptyIcon: AppIcons.gift,
    emptyTitle: t('account.giftCardsEmpty'),
    emptyText: t('account.giftCardsEmptyText'),
    action: FilledButton(onPressed: () => Get.toNamed(AppRoutes.giftCards), child: Text(t('account.giftCardsBuy'))),
    row: (card) {
      final active = card['state'] == 'active', email = '${card['recipient_email'] ?? ''}';
      final notes = [
        if (active) ...[
          t('account.giftCardLeft', {'amount': money(card['balance_amount']), 'total': money(card['initial_amount'])}),
          if (card['expires_on'] != null) t('account.giftCardValid', {'date': day('${card['expires_on']}')}),
        ],
        if (email.isNotEmpty)
          card['sent'] == true
              ? t('account.giftCardEmailed', {'email': email})
              : t('account.giftCardEmailOn', {'email': email, 'date': day('${card['send_on']}')}),
      ];
      return SectionCard(
        children: [
          CardHeader(
            // The name on its own: a Latin one would pull the date's day to its side in Arabic.
            '${t('account.giftCardFor', {'name': '\u2068${card['recipient_name']}\u2069'})} · ${day('${card['created_at']}')}',
            tag: switch (card['state']) {
              'used_up' => t('account.giftCardUsedUp'),
              'expired' => t('account.giftCardExpired'),
              'void' => t('account.giftCardVoid'),
              _ => null,
            },
          ),
          Text(money(card['initial_amount']), style: context.text.displayMedium),
          if (notes.isNotEmpty)
            Text(notes.join(' · '), style: context.text.bodySmall.copyWith(color: context.colors.muted)),
          if (active)
            GiftCodeBox(
              code: '${card['code']}',
              amount: card['balance_amount'],
              expiresOn: card['expires_on'] as String?,
            ),
        ],
      );
    },
  );
}
