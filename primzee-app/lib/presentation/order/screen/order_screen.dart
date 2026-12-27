import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/order_item.dart';
import 'package:primzee/widgets/order_steps.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/return_sheet.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/skeleton_rows.dart';
import 'package:primzee/widgets/success_mark.dart';
import 'package:primzee/widgets/summary_row.dart';

/// An order, as the website's page: thanks (just placed) or its state, number and date; what must be paid; its pieces
/// with what happens next; then the summary, refunds and where it goes, with Buy again, Return and Cancel.
class OrderScreen extends GetView<OrderController> {
  const OrderScreen({super.key, required this._tag});

  final String _tag;

  @override
  String get tag => _tag;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, first = '${AuthService.to.me.value?['first_name'] ?? ''}';
    // Just placed: the mark and the line follow the payment, as the website's confirmation does (a card still
    // confirming, or one that didn't go through, never reads "We've received your order" under a tick).
    return Obx(() {
      final status = '${controller.order.value?['order_status'] ?? ''}', fresh = controller.fresh;
      final failed = status == 'payment_failed', cancelled = status == 'cancelled';
      return PageScaffold(
        centred: fresh,
        // Just placed: the success mark once the order is really in (cash on delivery, or the card confirmed); a quiet
        // clock while a card is still confirming; a cross if it was refused.
        badge: !fresh || cancelled
            ? null
            : Center(
                child: !failed && status != 'pending_payment' && status.isNotEmpty
                    ? const SuccessMark(size: 88)
                    : Container(
                        width: 72,
                        height: 72,
                        decoration: BoxDecoration(color: failed ? c.error : c.surface, shape: BoxShape.circle),
                        child: Icon(failed ? AppIcons.x : AppIcons.clock, color: failed ? c.onCta : c.accent, size: 32),
                      ),
              ),
        // Only a paid or cash order is "confirmed" (R4-A-09), as the website.
        eyebrow: status.isEmpty || fresh && (failed || cancelled)
            ? null
            : !fresh
            ? t('order.status.$status')
            : t(status == 'pending_payment' ? 'order.waitingPayment' : 'order.confirmed'),
        title: !fresh
            ? '${t('order.reference')}\n<em>$number</em>'
            : failed
            ? t('order.notPaid')
            : cancelled
            ? t('order.status.cancelled')
            : t('order.thanks', {'name': first.isEmpty ? '' : '${WordsService.to.isArabic ? '،' : ','} $first'}),
        intro: !fresh
            ? null
            : switch (status) {
                'pending_payment' => controller.unpaid.value ? t('order.unpaid') : t('order.awaiting'),
                'payment_failed' => t('order.failed'),
                'cancelled' => t('order.cancelled'),
                _ => t('order.lede'),
              },
        note: () {
          final o = controller.order.value;
          return fresh || o == null ? '' : '${t('order.placed')} ${when('${o['placed_at']}')}';
        },
        onRefresh: controller.load,
        body: () {
          final o = controller.order.value;
          if (o == null) {
            return [controller.failed.value ? LoadFailed(onRetry: controller.load) : const SkeletonRows()];
          }
          final status = '${o['order_status']}';
          final address = o['shipping_address'] as Map?, pickup = o['pickup_point'] as Map?;
          final points = o['points_on_the_way'] as Map?;
          final items = o['items'] as List? ?? const [], shipments = o['shipments'] as List? ?? const [];
          final returns = o['returns'] as List? ?? const [];
          final over = const ['cancelled', 'payment_failed'].contains(status); // nothing more will happen to it
          // Not paid yet: no day is promised, and buying it again isn't what comes next.
          final settled =
              !const ['unpaid', 'authorized'].contains(o['payment_status']) ||
              o['payment_method'] == 'cash_on_delivery';
          String amount(String key) => money(o[key]);
          num less(String key, String minus) => (num.tryParse('${o[key]}') ?? 0) - (num.tryParse('${o[minus]}') ?? 0);
          bool some(String key) => (num.tryParse('${o[key]}') ?? 0) > 0;
          Widget quiet(String words) => Text(words, style: context.text.bodySmall.copyWith(color: c.textSecondary));
          final where = pickup != null
              ? [pickup['point_name'], pickup['address_text'], pickup['opening_hours']]
              : [address?['recipient_name'], plateText(address), address?['address_line'], address?['city']];
          return [
            // Just placed: the number to keep, as the website's box.
            if (fresh)
              Container(
                margin: const EdgeInsets.only(bottom: 16),
                padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 20),
                decoration: BoxDecoration(
                  color: c.surface,
                  border: Border.all(color: c.line),
                  borderRadius: BorderRadius.circular(AppRadius.panel),
                ),
                child: Column(
                  spacing: 4,
                  children: [
                    Text(t('order.reference'), style: context.text.bodyMedium.copyWith(color: c.muted)),
                    SelectableText(
                      number,
                      textDirection: TextDirection.ltr,
                      style: context.text.titleMedium.copyWith(letterSpacing: 2.4),
                    ),
                    Text(day('${o['placed_at']}'), style: context.text.bodyMedium.copyWith(color: c.muted)),
                  ],
                ),
              ),
            if (status == 'pending_payment' && controller.unpaid.value) ...[
              if (!fresh) ...[
                NoticeBox(t('order.unpaid'), icon: AppIcons.warning), // fresh: in its intro, said once
                const SizedBox(height: 12),
              ],
              FilledButton.icon(
                onPressed: controller.busy.value ? null : controller.payNow,
                icon: const Icon(AppIcons.lock, size: 18),
                label: Text(t('order.payNow')),
              ),
              const SizedBox(height: 16),
            ] else if (status == 'pending_payment' && !fresh) // a just-placed order says so in its intro
              Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: Row(
                  spacing: 12,
                  children: [
                    const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 1.5)),
                    Expanded(child: Semantics(liveRegion: true, child: Text(t('order.awaiting')))),
                  ],
                ),
              ),
            if (status == 'payment_failed') ...[
              if (!fresh) ...[
                NoticeBox(t('order.failed'), icon: AppIcons.warning), // fresh: in its intro, said once
                const SizedBox(height: 12),
              ],
              FilledButton(
                onPressed: controller.busy.value || CartService.to.busy.value ? null : controller.payAgain,
                child: Text(t('order.retry')),
              ),
              if (controller.canPayCash) ...[
                const SizedBox(height: 10),
                OutlinedButton(
                  onPressed: controller.busy.value || CartService.to.busy.value
                      ? null
                      : () => controller.payAgain('cash_on_delivery'),
                  child: Text(t('order.payOnDelivery')),
                ),
              ],
              const SizedBox(height: 16),
            ],
            SectionCard(
              title: t('order.items'),
              spacing: 0,
              // The day it should arrive, promised at checkout: so the shopper can tell whether it's late.
              lead: switch (o['promised_by']) {
                final String by when settled && const ['processing', 'packed', 'shipped'].contains(status) => Padding(
                  padding: const EdgeInsets.only(bottom: 20),
                  child: NoticeBox(t('order.arrivesBy', {'date': dayAs(by, 'EEE d MMM')}), icon: AppIcons.truck),
                ),
                _ => null,
              },
              children: [
                for (final (n, i) in items.indexed) ...[
                  if (n > 0) Divider(height: 1, color: c.line),
                  OrderItem(i as Map, controller: controller),
                ],
                if (!over) ...[
                  Divider(height: 1, color: c.line),
                  Padding(
                    padding: const EdgeInsets.only(top: 22, bottom: 14),
                    child: Semantics(header: true, child: Text(t('order.next'), style: context.text.titleLarge)),
                  ),
                  OrderSteps.of(o),
                ],
                for (final s in shipments)
                  if (s['tracking_number'] != null) ...[
                    Padding(
                      padding: const EdgeInsets.only(top: 18, bottom: 12),
                      child: Text(
                        t('order.trackWith', {
                          'carrier': t('order.carriers.${s['carrier_code']}'),
                          'number': '\u2066${s['tracking_number']}\u2069',
                        }),
                        style: context.text.bodySmall.copyWith(color: c.muted),
                      ),
                    ),
                    OrderSteps([
                      for (final e in s['events'] as List? ?? const [])
                        (
                          // The courier's words, or ours for its step when it sent none.
                          title: '${e['description'] ?? ''}'.isNotEmpty
                              ? '${e['description']}'
                              : t('app.tracking.${e['status']}'),
                          date: [
                            when('${e['at']}'),
                            if ('${e['location'] ?? ''}'.isNotEmpty) '${e['location']}',
                          ].join(' · '),
                          done: true,
                        ),
                    ]),
                  ],
              ],
            ),
            SectionCard(
              title: t('order.summary'),
              endsInLink: true,
              lead: returns.isEmpty && o['collect_on'] == null
                  ? null
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: 8,
                      children: [
                        for (final r in returns)
                          NoticeBox(
                            t('order.returnLine', {
                              'n': '${r['return_number']}',
                              'status': t('order.returnStatuses.${r['return_status']}'),
                            }),
                          ),
                        // An approved return: the day staff collect the boxes, once they set it.
                        if (o['collect_on'] case final String on)
                          NoticeBox(t('order.collectOn', {'date': dayAs(on, 'EEE d MMM')}), icon: AppIcons.calendar),
                      ],
                    ),
              children: [
                Column(
                  children: [
                    SummaryRow(t('bag.subtotal'), amount('subtotal')),
                    // The API's discount includes the points; the points have their own row.
                    if (less('discount', 'points_discount') > 0)
                      SummaryRow(
                        t('checkout.discount'),
                        signed('−', money(less('discount', 'points_discount'))),
                        accent: true,
                      ),
                    if (some('points_discount'))
                      SummaryRow(
                        t('checkout.pointsRow', {'n': count(o['points_redeemed'])}),
                        signed('−', amount('points_discount')),
                        accent: true,
                      ),
                    SummaryRow(
                      '${t('checkout.shipping')} · ${o['shipping_method_name'] ?? ''}'.replaceAll(RegExp(r' · $'), ''),
                      less('shipping', 'cod_fee') > 0 ? money(less('shipping', 'cod_fee')) : t('checkout.free'),
                    ),
                    if (some('cod_fee')) SummaryRow(t('checkout.codFee'), amount('cod_fee')),
                    Divider(height: 24, color: c.line2),
                    SummaryRow(t('checkout.total'), amount('total'), total: true),
                    if (some('gift_card_amount')) SummaryRow(t('order.paidByGiftCard'), amount('gift_card_amount')),
                    if (some('wallet_amount')) SummaryRow(t('order.paidByWallet'), amount('wallet_amount')),
                    SummaryRow(t('order.paymentMethod'), _method('${o['payment_method']}')),
                  ],
                ),
                if (o['payment_method'] == 'cash_on_delivery' && o['payment_status'] != 'paid' && !over)
                  // What the courier collects: the total less what a gift card and the wallet already paid.
                  NoticeBox(
                    t(pickup != null ? 'order.collectPay' : 'order.codPay', {
                      'total': money(less('total', 'gift_card_amount') - (num.tryParse('${o['wallet_amount']}') ?? 0)),
                    }),
                    icon: AppIcons.wallet,
                  ),
                for (final r in o['refunds'] as List? ?? const [])
                  quiet(
                    t(r['refund_status'] == 'succeeded' ? 'order.refundDone' : 'order.refundPending', {
                      'amount': money(r['refund_amount']),
                      'to': t(
                        r['refund_to'] == 'wallet' || r['payment_method'] == 'wallet'
                            ? 'order.toWallet'
                            : r['payment_method'] == 'gift_card'
                            ? 'order.toGiftCard'
                            : 'order.toOriginal',
                      ),
                    }),
                  ),
                // Wallet and gift card money comes straight back on a cancel: no refund to wait for (R4-A-20).
                if (over && some('wallet_amount')) quiet(t('order.walletBack', {'amount': amount('wallet_amount')})),
                if (over && some('gift_card_amount'))
                  quiet(t('order.giftCardBack', {'amount': amount('gift_card_amount')})),
                if (points != null && (points['points'] as num? ?? 0) > 0)
                  quiet(
                    points['on'] == null
                        ? t('order.pointsComingReturn', {'points': count(points['points'])})
                        : t('order.pointsComing', {
                            'points': count(points['points']),
                            'date': dayAs('${points['on']}', 'd MMM'),
                          }),
                  ),
                if ('${o['delivery_window'] ?? ''}'.isNotEmpty || o['delivery_date'] != null)
                  quiet(
                    '${t('order.deliveryWindow')}: ${[dayAs(o['delivery_date'] as String?, 'EEEE d MMMM'), '${o['delivery_window'] ?? ''}'].where((x) => x.isNotEmpty).join(' · ')}',
                  ),
                quiet(
                  '${pickup != null ? t('order.collectFrom') : t('order.deliveryTo')}: '
                  '${where.where((x) => '${x ?? ''}'.isNotEmpty).join(comma)}',
                ),
                if ('${pickup?['map_url'] ?? ''}' case final map when map.isNotEmpty)
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: TextButton.icon(
                      onPressed: () => launchUrl(Uri.parse(map), mode: LaunchMode.externalApplication),
                      icon: const Icon(AppIcons.mapPin, size: 16),
                      label: Text(t('checkout.openMap')),
                    ),
                  ),
                // Buying it again: not beside a refused card (that's "Try paying again"), quiet until it's paid for.
                if (status != 'payment_failed')
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Obx(() {
                      final onPressed = controller.busy.value || CartService.to.busy.value ? null : controller.buyAgain;
                      const icon = Icon(AppIcons.handbag, size: 18);
                      final label = Text(t('order.buyAgain'));
                      return settled
                          ? FilledButton.icon(onPressed: onPressed, icon: icon, label: label)
                          : OutlinedButton.icon(onPressed: onPressed, icon: icon, label: label);
                    }),
                  ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (o['can_return'] == true)
                      TextButton(
                        onPressed: () => ReturnSheet.open(controller),
                        style: TextButton.styleFrom(padding: EdgeInsets.zero),
                        child: Text(t('order.return')),
                      ),
                    if (o['can_cancel'] == true)
                      TextButton(
                        onPressed: controller.busy.value ? null : () => _cancel(o),
                        style: TextButton.styleFrom(foregroundColor: c.error, padding: EdgeInsets.zero),
                        child: Text(t('order.cancel')),
                      ),
                    _help(),
                  ],
                ),
              ],
            ),
          ];
        },
      );
    });
  }

  String get number => controller.number;

  /// Help with this order: WhatsApp when staff set a number (Settings), with the order number typed in; otherwise
  /// the Contact page, as the website.
  Widget _help() {
    final whatsapp = '${ConfigService.to.config['support_whatsapp'] ?? ''}'.replaceAll(RegExp(r'\D'), '');
    return TextButton(
      style: TextButton.styleFrom(padding: EdgeInsets.zero),
      onPressed: whatsapp.isEmpty
          ? () => Get.toNamed(AppRoutes.contact)
          : () => launchUrl(
              Uri.parse('https://wa.me/$whatsapp?text=${Uri.encodeComponent(number)}'),
              mode: LaunchMode.externalApplication,
            ),
      child: Text(whatsapp.isEmpty ? t('order.helpContact') : t('order.help')),
    );
  }

  static String _method(String m) {
    const keys = {
      'card': 'checkout.card',
      'apple_pay': 'checkout.applePay',
      'google_pay': 'checkout.googlePay',
      'cash_on_delivery': 'checkout.cod',
      'gift_card': 'order.paidByGiftCard',
      'wallet': 'order.paidByWallet',
    };
    return keys[m] == null ? m : t(keys[m]!);
  }

  /// Cancelling asks first; a paid order also asks where the money goes back (the card, or the wallet at once).
  Future<void> _cancel(Map o) async {
    final paid = o['payment_status'] == 'paid' && AuthService.to.signedIn;
    // Under the wallet's minimum it can't pay yet: said before she picks it, as the website.
    final walletNote = paid ? await controller.walletMinNote() : '';
    final to = await ask(
      t('order.cancelConfirm'),
      keep: t('order.cancelKeep'),
      note: paid ? [t('order.refundTo'), if (walletNote.isNotEmpty) walletNote].join('\n') : '',
      choices: [
        (t(paid ? 'order.refundOriginal' : 'order.cancelYes'), 'original'),
        if (paid) (t('order.refundWallet'), 'wallet'),
      ],
    );
    if (to != null) await controller.cancel(to);
  }
}
