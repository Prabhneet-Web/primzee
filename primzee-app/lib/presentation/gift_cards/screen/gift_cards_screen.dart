import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/gift_cards/controller/gift_cards_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/delivery.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/choice_tile.dart';
import 'package:primzee/widgets/gift_balance_sheet.dart';
import 'package:primzee/widgets/gift_card_preview.dart';
import 'package:primzee/widgets/gift_code_box.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/step_section.dart';
import 'package:primzee/widgets/success_mark.dart';

/// Gift cards as on the website: signed in only (the code then stays in the account), the card as it will arrive
/// (value, name, message and day update as they're chosen), the value, who it's for, from you, pay; then the
/// thank-you with the card and its code to pass on. Check a balance opens on its own, signed in or not.
class GiftCardsScreen extends GetView<GiftCardsController> {
  const GiftCardsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    Widget field(
      TextEditingController input,
      String name,
      String label, {
      String? help,
      bool email = false,
      bool required = false,
      int lines = 1,
      int? max,
      Iterable<String>? autofill,
    }) => KeyedSubtree(
      key: controller.keys[name],
      child: LabeledField(
        label: label,
        help: help,
        required: required,
        error: controller.errors[name],
        child: TextField(
          controller: input,
          keyboardType: email ? TextInputType.emailAddress : (lines > 1 ? TextInputType.multiline : null),
          textCapitalization: email
              ? TextCapitalization.none
              : (lines > 1 ? TextCapitalization.sentences : TextCapitalization.words),
          autocorrect: !email,
          textInputAction: lines > 1 ? TextInputAction.newline : TextInputAction.next,
          autofillHints: autofill,
          minLines: lines,
          maxLines: lines,
          maxLength: max,
          onChanged: (_) {
            if (controller.errors.containsKey(name)) controller.errors.remove(name); // gone as it's put right
          },
          decoration: InputDecoration(enabledBorder: problemBorder(context, controller.errors[name])),
        ),
      ),
    );

    // The values staff offer, as even tiles three to a row: the chosen one white, as the website's chosen chip.
    Widget values(int? chosen) => LayoutBuilder(
      builder: (context, box) {
        const gap = 10.0;
        final width = (box.maxWidth - gap * 2) / 3;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final a in controller.amounts)
              Semantics(
                button: true,
                selected: chosen == a,
                inMutuallyExclusiveGroup: true,
                child: SizedBox(
                  width: width,
                  height: 56,
                  child: Material(
                    color: chosen == a ? c.cta : c.surface,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(AppRadius.md),
                      side: BorderSide(color: chosen == a ? c.cta : c.line2),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () => controller.amount.value = a,
                      child: Center(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 8),
                            child: Text(
                              money(a),
                              style: context.text.titleMedium.copyWith(
                                color: chosen == a ? c.onCta : c.text,
                                fontFeatures: const [FontFeature.tabularFigures()],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );

    return Obx(() {
      final status = controller.status.value;
      if (status != null) return _thanks(context, status);
      if (!AuthService.to.signedIn) return _signIn(context);
      final methods = [
        for (final m in ConfigService.to.config['payment_methods'] as List? ?? const ['card'])
          if (m != 'cash_on_delivery' && onThisDevice('$m')) '$m', // paid now, in a way this phone can
      ];
      return PageScaffold(
        eyebrow: t('gift.metaTitle'),
        title: t('gift.title'),
        intro: t('gift.lede'),
        bottom: BottomBar(
          child: Obx(
            () => FilledButton.icon(
              onPressed: controller.busy.value || controller.amount.value == null ? null : controller.buy,
              icon: const Icon(AppIcons.lock, size: 18),
              label: Text(caps(t('gift.pay', {'amount': money(controller.amount.value)}))),
            ),
          ),
        ),
        body: () {
          // Read here, inside the page's Obx, so a new value or day redraws the tiles and the card (a read inside
          // their own builders below would not be followed).
          final chosen = controller.amount.value, sendOn = controller.sendOn.value.toIso8601String();
          return [
            // Follows the typing: the name and message appear on the card as they're written.
            ListenableBuilder(
              listenable: Listenable.merge([controller.recipientName, controller.message]),
              builder: (context, _) => GiftCardPreview(
                amount: chosen,
                name: controller.recipientName.text,
                message: controller.message.text,
                sendOn: sendOn,
              ),
            ),
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: LinkButton(t('gift.balanceTitle'), onPressed: () => GiftBalanceSheet.open(controller)),
            ),
            StepSection(number: 1, title: t('gift.stepAmount'), children: [values(chosen)]),
            StepSection(
              number: 2,
              title: t('gift.stepFor'),
              children: [
                field(controller.recipientName, 'recipient_name', t('gift.recipientName'), required: true),
                // The code is emailed to them on a day only when email is connected.
                if (ConfigService.to.channels.contains('email'))
                  field(
                    controller.recipientEmail,
                    'recipient_email',
                    t('gift.recipientEmail'),
                    help: t('gift.recipientEmailHelp'),
                    email: true,
                  ),
                field(
                  controller.message,
                  'gift_message',
                  t('gift.message'),
                  help: t('gift.messageHelp'),
                  lines: 3,
                  max: 300,
                ),
                if (ConfigService.to.channels.contains('email'))
                  LabeledField(
                    key: controller.keys['send_on'],
                    label: t('gift.sendOn'),
                    help: t('gift.sendOnHelp'),
                    error: controller.errors['send_on'],
                    child: InkWell(
                      borderRadius: BorderRadius.circular(AppRadius.field),
                      onTap: () async {
                        final picked = await showDatePicker(
                          context: context,
                          firstDate: DateTime.now(),
                          lastDate: DateTime.now().add(const Duration(days: 365)),
                          initialDate: controller.sendOn.value,
                        );
                        if (picked != null) controller.sendOn.value = picked;
                      },
                      child: InputDecorator(
                        decoration: const InputDecoration(suffixIcon: Icon(AppIcons.calendar, size: 20)),
                        child: Text(day(controller.sendOn.value.toIso8601String()), style: context.text.bodyLarge),
                      ),
                    ),
                  ),
              ],
            ),
            StepSection(
              number: 3,
              last: true,
              title: t('gift.stepFrom'),
              children: [
                field(
                  controller.fromName,
                  'purchaser_name',
                  t('gift.yourName'),
                  required: true,
                  autofill: const [AutofillHints.name],
                ),
                field(
                  controller.fromEmail,
                  'purchaser_email',
                  t('gift.yourEmail'),
                  email: true,
                  autofill: const [AutofillHints.email],
                ),
                // How to pay: the methods switched on in Admin, less cash, as the website.
                if (methods.length > 1) ...[
                  Text(caps(t('checkout.payment')), style: context.text.labelMedium),
                  for (final m in methods)
                    ChoiceTile(
                      selected: controller.method.value == m,
                      title: paymentName(m),
                      onTap: () => controller.method.value = m,
                    ),
                ],
                Text(
                  t('gift.terms', {'months': '${ConfigService.to.config['gift_card_expiry_months'] ?? 12}'}),
                  style: context.text.bodySmall.copyWith(color: c.muted),
                ),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(
                    onPressed: () => Get.toNamed(AppRoutes.page, arguments: 'terms'),
                    child: Text(t('account.walletTerms')),
                  ),
                ),
                if (controller.errors['form'] case final e?)
                  Semantics(
                    liveRegion: true,
                    child: Text(e, style: context.text.bodyMedium.copyWith(color: c.error)),
                  ),
              ],
            ),
          ];
        },
      );
    });
  }

  /// Signed out: the card, why to sign in, and the way to; checking a balance stays open to all.
  Widget _signIn(BuildContext context) => PageScaffold(
    eyebrow: t('gift.metaTitle'),
    title: t('gift.title'),
    intro: t('gift.lede'),
    body: () => [
      GiftCardPreview(amount: controller.amount.value),
      Align(
        alignment: AlignmentDirectional.centerEnd,
        child: LinkButton(t('gift.balanceTitle'), onPressed: () => GiftBalanceSheet.open(controller)),
      ),
      SectionCard(
        title: t('gift.signInTitle'),
        children: [
          Text(t('gift.signInText'), style: context.text.bodyMedium.copyWith(color: context.colors.textSecondary)),
          FilledButton(onPressed: () => Get.toNamed(AppRoutes.signIn), child: Text(caps(t('account.signInTitle')))),
        ],
      ),
    ],
  );

  /// After paying: the card, what happens next in words, its code to pass on, and one way on. Paid reads as ready
  /// (and emailed, or the day it is, when their email was given); still confirming while we look; anything else
  /// (void, or unpaid after a minute) didn't go through; never heard back points to the account, as the website.
  Widget _thanks(BuildContext context, Map<String, dynamic> status) {
    final c = context.colors, amount = money(status['amount']);
    final state = switch ('${status['card_status']}') {
      'active' => 'active',
      'unknown' => 'unknown',
      'pending_payment' when controller.watching.value => 'pending',
      _ => 'failed',
    };
    final failed = state == 'failed';
    return PageScaffold(
      // Paid: the success mark. Still confirming, or never heard back: a quiet clock, never a tick before it's true.
      badge: Align(
        alignment: AlignmentDirectional.centerStart,
        child: state == 'active'
            ? const SuccessMark(size: 64)
            : Container(
                width: 60,
                height: 60,
                decoration: BoxDecoration(color: failed ? c.error : c.surface, shape: BoxShape.circle),
                child: Icon(failed ? AppIcons.x : AppIcons.clock, color: failed ? c.onCta : c.accent, size: 28),
              ),
      ),
      eyebrow: t('gift.metaTitle'),
      title: failed ? t('gift.thanksFailedTitle') : t('gift.thanksTitle'),
      body: () => [
        if (!failed) ...[
          GiftCardPreview(
            amount: status['amount'],
            name: '${status['recipient_name'] ?? ''}',
            sendOn: status['send_on'] as String?,
          ),
          const SizedBox(height: 16),
        ],
        SectionCard(
          children: [
            Row(
              spacing: 12,
              children: [
                if (state == 'pending')
                  const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 1.5)),
                Expanded(
                  child: Semantics(
                    liveRegion: true,
                    child: Text(switch (state) {
                      'pending' => t('gift.thanksWaiting'),
                      'failed' => t('gift.thanksFailed'),
                      'unknown' => t('gift.thanksUnknown'),
                      _ => [
                        t('gift.thanksReady', {'amount': amount, 'name': '${status['recipient_name']}'}),
                        if ('${status['recipient_email'] ?? ''}' case final email when email.isNotEmpty)
                          status['sent'] == true
                              ? t('gift.thanksEmailed', {'email': email})
                              : t('gift.thanksScheduled', {'email': email, 'date': day('${status['send_on']}')}),
                        t('gift.thanksKept'),
                      ].join(' '),
                    }, style: context.text.bodyLarge),
                  ),
                ),
              ],
            ),
            if (state == 'active' && status['code'] != null)
              GiftCodeBox(
                code: '${status['code']}',
                amount: status['amount'],
                expiresOn: status['expires_on'] as String?,
              ),
          ],
        ),
        const SizedBox(height: 20),
        if (failed)
          FilledButton(onPressed: () => controller.status.value = null, child: Text(caps(t('gift.tryAgain'))))
        else if (state != 'pending')
          OutlinedButton(
            onPressed: () => Get.offNamed(AppRoutes.boughtGiftCards),
            child: Text(caps(t('app.giftCardsBought'))),
          ),
      ],
    );
  }
}
