import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/utils/sheet.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/whatsapp.dart';
import 'package:primzee/widgets/choice_tile.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/qty_stepper.dart';

/// "Return unopened boxes": how many of each, the reason (the website's fixed list), more words if they like, that
/// the boxes are sealed, and (signed in) where the refund goes. An order with glasses or lashes speaks of items and
/// shows each category's own return condition instead (OrderView.tsx).
class ReturnSheet extends StatelessWidget {
  const ReturnSheet({super.key, required this.controller});

  final OrderController controller;

  /// A fresh form each time (after one return, the last one's boxes and reason would still be filled in).
  static void open(OrderController controller) {
    controller.returning.clear();
    controller.reason.value = null;
    controller.details.clear();
    controller.unopened.value = false;
    controller.refundTo.value = 'original';
    controller.walletNote.value = '';
    if (AuthService.to.signedIn) controller.walletMinNote().then((note) => controller.walletNote.value = note);
    openSheet(ReturnSheet(controller: controller));
  }

  @override
  Widget build(BuildContext context) {
    final items = controller.order.value?['items'] as List? ?? const [];
    final lenses = items.where((i) => '${i['product_kind'] ?? 'lenses'}' == 'lenses').length;
    final onlyLenses = lenses == items.length;
    final reasons = [
      for (final r in const ['colour', 'comfort', 'wrong_power', 'damaged', 'wrong_item', 'changed_mind', 'other'])
        if (lenses > 0 || r != 'wrong_power') r,
    ];
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .85),
        child: Obx(
          () => ListView(
            shrinkWrap: true,
            padding: EdgeInsets.fromLTRB(
              AppSpace.screen,
              0,
              AppSpace.screen,
              MediaQuery.viewInsetsOf(context).bottom + 24,
            ),
            children: [
              Text(t(onlyLenses ? 'order.returnTitle' : 'order.returnTitleAny'), style: context.text.headlineMedium),
              const SizedBox(height: 12),
              if (items.any((i) => i['lenses'] != null))
                Padding(padding: const EdgeInsets.only(bottom: 12), child: NoticeBox(t('order.returnMadeForYou'))),
              for (final i in items)
                if ((i['quantity'] as num).toInt() - controller.onReturn('${i['line_key']}') > 0)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${i['product_name']} · ${i['variant_name']} · ${itemLabel(i)}',
                            style: context.text.bodyMedium,
                          ),
                        ),
                        QtyStepper(
                          value: controller.returning['${i['line_key']}'] ?? 0,
                          max: (i['quantity'] as num).toInt() - controller.onReturn('${i['line_key']}'),
                          onChanged: (n) => controller.returning['${i['line_key']}'] = n,
                        ),
                      ],
                    ),
                  ),
              const SizedBox(height: 12),
              Text(caps(t('order.returnReason')), style: context.text.labelMedium),
              const SizedBox(height: 8),
              for (final r in reasons)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: ChoiceTile(
                    selected: controller.reason.value == r,
                    title: t('order.returnReasons.$r'),
                    onTap: () => controller.reason.value = r,
                  ),
                ),
              // Opened lenses can't come back (hygiene); anything else says each category's own condition (Admin ›
              // Categories). A damaged or wrong box is sorted by photo, not sent back.
              if (onlyLenses && const ['colour', 'comfort'].contains(controller.reason.value))
                Padding(padding: const EdgeInsets.only(bottom: 12), child: NoticeBox(t('order.returnOpened'))),
              if (!onlyLenses)
                for (final condition in {for (final i in items) '${i['return_condition'] ?? ''}'}..remove(''))
                  Padding(padding: const EdgeInsets.only(bottom: 12), child: NoticeBox(condition)),
              if (const ['damaged', 'wrong_item'].contains(controller.reason.value)) ...[
                NoticeBox(t('order.returnPhoto')),
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed: () {
                    final number = '${controller.order.value?['order_number'] ?? ''}';
                    final chat = whatsappChat(number);
                    if (chat == null) {
                      Get.back();
                      Get.toNamed(AppRoutes.contact);
                    } else {
                      launchUrl(chat, mode: LaunchMode.externalApplication);
                    }
                  },
                  child: Text(
                    whatsappChat('') == null ? t('order.returnPhotoContact') : t('order.returnPhotoWhatsapp'),
                  ),
                ),
              ] else ...[
                LabeledField(
                  label: t('order.returnDetails'),
                  child: TextField(controller: controller.details, maxLines: 3, decoration: InputDecoration()),
                ),
                CheckboxListTile(
                  value: controller.unopened.value,
                  onChanged: (on) => controller.unopened.value = on ?? false,
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  activeColor: context.colors.text,
                  title: Text(t(onlyLenses ? 'order.returnUnopened' : 'order.returnReady')),
                ),
                if (AuthService.to.signedIn) ...[
                  Text(caps(t('order.refundTo')), style: context.text.labelMedium),
                  const SizedBox(height: 8),
                  for (final (value, label) in [
                    // Paid in cash: "how I paid" means nothing, so it reads as a bank transfer (as the website).
                    (
                      'original',
                      controller.order.value?['payment_method'] == 'cash_on_delivery'
                          ? t('order.refundBank')
                          : t('order.refundOriginal'),
                    ),
                    ('wallet', t('order.refundWallet')),
                  ])
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: ChoiceTile(
                        selected: controller.refundTo.value == value,
                        title: label,
                        subtitle: value == 'wallet' && controller.walletNote.value.isNotEmpty
                            ? controller.walletNote.value
                            : null,
                        onTap: () => controller.refundTo.value = value,
                      ),
                    ),
                ],
                if (controller.paidCash && controller.refundTo.value == 'original') ...[
                  const SizedBox(height: 8),
                  Text(t('order.bankNote'), style: context.text.bodySmall.copyWith(color: context.colors.muted)),
                  const SizedBox(height: 8),
                  LabeledField(
                    label: t('order.bankName'),
                    required: true,
                    child: TextField(
                      controller: controller.bankName,
                      textCapitalization: TextCapitalization.words,
                      autofillHints: const [AutofillHints.name],
                      decoration: const InputDecoration(),
                    ),
                  ),
                  LabeledField(
                    label: t('order.iban'),
                    required: true,
                    child: TextField(
                      controller: controller.iban,
                      textCapitalization: TextCapitalization.characters,
                      autocorrect: false,
                      textDirection: TextDirection.ltr,
                      decoration: const InputDecoration(hintText: 'QA58 DOHB 0000 1234 5678 90AB CDEF G'),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: controller.busy.value || !controller.unopened.value ? null : controller.sendReturn,
                  child: Text(caps(t('order.returnSend'))),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
