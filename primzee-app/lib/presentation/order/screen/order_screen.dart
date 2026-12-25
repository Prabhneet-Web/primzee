import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/order_lenses.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/return_sheet.dart';
import 'package:primzee/widgets/review_sheet.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/success_mark.dart';
import 'package:primzee/widgets/summary_row.dart';

/// An order: thanks (just placed) or its state, the number and date, points on the way, the boxes, where it goes
/// and its tracking, the summary and refunds, then Buy again, Cancel and Return.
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
      final status = '${controller.order.value?['order_status'] ?? ''}';
      final failed = status == 'payment_failed';
      return PageScaffold(
        // Just placed: the success mark once the order is really in (cash on delivery, or the card confirmed); a quiet
        // clock while a card is still confirming; a cross if it was refused.
        badge: controller.fresh
            ? Align(
                alignment: AlignmentDirectional.centerStart,
                child: status == 'cancelled'
                    ? const SizedBox.shrink()
                    : !failed && status != 'pending_payment' && status.isNotEmpty
                    ? const SuccessMark(size: 64)
                    : Container(
                        width: 56,
                        height: 56,
                        decoration: BoxDecoration(color: failed ? c.error : c.surface, shape: BoxShape.circle),
                        child: Icon(failed ? AppIcons.x : AppIcons.clock, color: failed ? c.onCta : c.accent, size: 28),
                      ),
              )
            : null,
        // Only a paid or cash order is "confirmed" (R4-A-09), as the website.
        eyebrow: !controller.fresh || failed
            ? null
            : switch (status) {
                'pending_payment' => t('order.waitingPayment'),
                'cancelled' => t('order.status.cancelled'),
                _ => t('order.confirmed'),
              },
        title: !controller.fresh
            ? '${t('order.reference')}\n<em>$number</em>'
            : failed
            ? t('order.notPaid')
            : t('order.thanks', {'name': first.isEmpty ? '' : ', $first'}),
        intro: !controller.fresh
            ? null
            : switch (status) {
                'pending_payment' => controller.unpaid.value ? t('order.unpaid') : t('order.awaiting'),
                'payment_failed' => t('order.failed'),
                'cancelled' => t('order.cancelled'),
                _ => t('order.lede'),
              },
        note: () {
          final o = controller.order.value;
          return o == null
              ? ''
              : '${t('order.status.${o['order_status']}')} · ${t('order.placed')} ${day('${o['placed_at']}')}';
        },
        onRefresh: controller.load,
        body: () {
          final o = controller.order.value;
          if (o == null) {
            return [
              controller.failed.value
                  ? LoadFailed(onRetry: controller.load)
                  : const Padding(
                      padding: EdgeInsets.all(40),
                      child: Center(child: CircularProgressIndicator(strokeWidth: 1.5)),
                    ),
            ];
          }
          final status = '${o['order_status']}';
          final me = AuthService.to.me.value;
          final address = o['shipping_address'] as Map?, pickup = o['pickup_point'] as Map?;
          final points = o['points_on_the_way'] as Map?;
          final items = o['items'] as List? ?? const [], shipments = o['shipments'] as List? ?? const [];
          final history = o['history'] as List? ?? const [];
          String amount(String key) => money(o[key]);
          num less(String key, String minus) => (num.tryParse('${o[key]}') ?? 0) - (num.tryParse('${o[minus]}') ?? 0);
          bool some(String key) => (num.tryParse('${o[key]}') ?? 0) > 0;
          final where = pickup != null
              ? [pickup['point_name'], pickup['address_text'], pickup['opening_hours']]
              : [address?['recipient_name'], plateText(address), address?['address_line'], address?['city']];
          return [
            // The day it should arrive, promised at checkout: so the shopper can tell whether it's late. Not paid yet:
            // no day is promised.
            if (o['promised_by'] case final String by
                when const ['processing', 'packed', 'shipped'].contains(status) &&
                    (!const ['unpaid', 'authorized'].contains(o['payment_status']) ||
                        o['payment_method'] == 'cash_on_delivery')) ...[
              NoticeBox(t('order.arrivesBy', {'date': day(by)}), icon: AppIcons.truck),
              const SizedBox(height: 12),
            ],
            // An approved return: the day staff collect the boxes, once they set it.
            if (o['collect_on'] case final String on) ...[
              NoticeBox(t('order.collectOn', {'date': day(on)}), icon: AppIcons.calendar),
              const SizedBox(height: 12),
            ],
            if (status == 'pending_payment' && controller.unpaid.value) ...[
              if (!controller.fresh) NoticeBox(t('order.unpaid'), icon: AppIcons.warning), // fresh: in its intro
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: controller.busy.value ? null : controller.payNow,
                icon: const Icon(AppIcons.lock, size: 18),
                label: Text(caps(t('order.payNow'))),
              ),
              const SizedBox(height: 16),
            ] else if (status == 'pending_payment' && !controller.fresh) // a just-placed order says so in its intro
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
              if (!controller.fresh) ...[
                NoticeBox(t('order.failed'), icon: AppIcons.warning), // fresh: in its intro, said once
                const SizedBox(height: 12),
              ],
              FilledButton(
                onPressed: controller.busy.value || CartService.to.busy.value ? null : controller.payAgain,
                child: Text(caps(t('order.retry'))),
              ),
              if (controller.canPayCash) ...[
                const SizedBox(height: 10),
                OutlinedButton(
                  onPressed: controller.busy.value || CartService.to.busy.value
                      ? null
                      : () => controller.payAgain('cash_on_delivery'),
                  child: Text(caps(t('order.payOnDelivery'))),
                ),
              ],
              const SizedBox(height: 16),
            ],
            if (points != null && (points['points'] as num? ?? 0) > 0) ...[
              NoticeBox(
                points['on'] == null
                    ? t('order.pointsComingReturn', {'points': count(points['points'])})
                    : t('order.pointsComing', {'points': count(points['points']), 'date': day('${points['on']}')}),
                icon: AppIcons.sparkle,
              ),
              const SizedBox(height: 16),
            ],
            SectionCard(
              title: t('order.items'),
              children: [
                for (final i in items)
                  Row(
                    spacing: 12,
                    children: [
                      Container(
                        width: 56,
                        height: 56,
                        alignment: Alignment.center,
                        clipBehavior: Clip.antiAlias,
                        decoration: BoxDecoration(color: c.background, borderRadius: BorderRadius.circular(12)),
                        // Lenses as their colour; frames and lashes as their photo (the website's ItemPic).
                        child: '${i['product_kind'] ?? 'lenses'}' == 'lenses' || '${i['image_url'] ?? ''}'.isEmpty
                            ? IrisDot('${i['color_hex']}', size: 34)
                            : NetImage('${i['image_url']}', label: '${i['product_name']}'),
                      ),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          spacing: 2,
                          children: [
                            Text('${i['product_name']}', style: context.text.headlineSmall),
                            Text(
                              '${i['variant_name']} · ${_item(i)}',
                              style: context.text.bodySmall.copyWith(color: c.textSecondary),
                            ),
                            if (i['lenses'] case final Map lenses) OrderLenses(lenses, controller: controller),
                            if (status == 'delivered' && me != null)
                              i['reviewed'] == true
                                  ? Text(
                                      t('order.reviewDone'),
                                      style: context.text.bodySmall.copyWith(color: c.success),
                                    )
                                  : TextButton(
                                      onPressed: () =>
                                          ReviewSheet.open(controller, '${i['sku_code']}', '${i['product_name']}'),
                                      style: TextButton.styleFrom(padding: EdgeInsets.zero),
                                      child: Text(caps(t('order.review'))),
                                    ),
                          ],
                        ),
                      ),
                      // The price and, under it, how many boxes (so the shade line never wraps on "× 1").
                      // At most a third of the row, so the name keeps room at the largest text sizes.
                      ConstrainedBox(
                        constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width / 3),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            // Before the code and points, as the website: those are the summary's own lines.
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                money((num.tryParse('${i['unit_price']}') ?? 0) * (i['quantity'] as num)),
                                style: context.text.titleSmall,
                              ),
                            ),
                            Text('× ${i['quantity']}', style: context.text.bodySmall.copyWith(color: c.muted)),
                          ],
                        ),
                      ),
                    ],
                  ),
                Divider(height: 1, color: c.line2),
                Column(
                  children: [
                    SummaryRow(t('bag.subtotal'), amount('subtotal')),
                    // The API's discount includes the points; the points have their own row.
                    if (less('discount', 'points_discount') > 0)
                      SummaryRow(
                        t('checkout.discount'),
                        '−${money(less('discount', 'points_discount'))}',
                        accent: true,
                      ),
                    if (some('points_discount'))
                      SummaryRow(
                        t('checkout.pointsRow', {'n': count(o['points_redeemed'])}),
                        '−${amount('points_discount')}',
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
                if (o['payment_method'] == 'cash_on_delivery' &&
                    o['payment_status'] != 'paid' &&
                    !const ['cancelled', 'payment_failed'].contains(status))
                  // What the courier collects: the total less what a gift card and the wallet already paid.
                  NoticeBox(
                    t(o['pickup_point'] != null ? 'order.collectPay' : 'order.codPay', {
                      'total': money(less('total', 'gift_card_amount') - (num.tryParse('${o['wallet_amount']}') ?? 0)),
                    }),
                    icon: AppIcons.wallet,
                  ),
                for (final r in o['returns'] as List? ?? const [])
                  NoticeBox(
                    t('order.returnLine', {
                      'n': '${r['return_number']}',
                      'status': t('order.returnStatuses.${r['return_status']}'),
                    }),
                  ),
                for (final r in o['refunds'] as List? ?? const [])
                  NoticeBox(
                    t(r['refund_status'] == 'succeeded' ? 'order.refundDone' : 'order.refundPending', {
                      'amount': money(r['refund_amount']),
                      'to': r['refund_to'] == 'wallet' || r['payment_method'] == 'wallet'
                          ? t('order.toWallet')
                          : t('order.toOriginal'),
                    }),
                    icon: AppIcons.arrowDownLeft,
                  ),
                // Wallet and gift card money comes straight back on a cancel: no refund to wait for (R4-A-20).
                if (const ['cancelled', 'payment_failed'].contains(status)) ...[
                  if (some('wallet_amount'))
                    NoticeBox(t('order.walletBack', {'amount': amount('wallet_amount')}), icon: AppIcons.wallet),
                  if (some('gift_card_amount'))
                    NoticeBox(t('order.giftCardBack', {'amount': amount('gift_card_amount')}), icon: AppIcons.wallet),
                ],
                Text(
                  '${pickup != null ? t('order.collectFrom') : t('order.deliveryTo')}: '
                  '${where.where((x) => '${x ?? ''}'.isNotEmpty).join(', ')}',
                  style: context.text.bodySmall.copyWith(color: c.textSecondary),
                ),
                if ('${pickup?['map_url'] ?? ''}' case final map when map.isNotEmpty)
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: TextButton.icon(
                      onPressed: () => launchUrl(Uri.parse(map), mode: LaunchMode.externalApplication),
                      icon: const Icon(AppIcons.mapPin, size: 16),
                      label: Text(caps(t('checkout.openMap'))),
                    ),
                  ),
                if ('${o['delivery_window'] ?? ''}'.isNotEmpty || o['delivery_date'] != null)
                  Text(
                    '${t('order.deliveryWindow')}: ${day(o['delivery_date'] as String?)} ${o['delivery_window'] ?? ''}'
                        .trim(),
                    style: context.text.bodySmall.copyWith(color: c.textSecondary),
                  ),
              ],
            ),
            if (history.isNotEmpty || shipments.isNotEmpty) ...[
              const SizedBox(height: 12),
              Semantics(header: true, child: Text(t('order.next'), style: context.text.headlineMedium)),
              const SizedBox(height: 16),
              _timeline(context, [for (final h in history) (t('order.status.${h['status']}'), when('${h['at']}'))]),
              for (final s in shipments)
                if (s['tracking_number'] != null) ...[
                  Text(
                    t('order.trackWith', {
                      'carrier': t('order.carriers.${s['carrier_code']}'),
                      'number': '${s['tracking_number']}',
                    }),
                    style: context.text.bodyMedium.copyWith(color: c.textSecondary),
                  ),
                  const SizedBox(height: 8),
                  _timeline(context, [
                    for (final e in s['events'] as List? ?? const [])
                      (
                        // The courier's words, or ours for its step when it sent none.
                        '${e['description'] ?? ''}'.isNotEmpty
                            ? '${e['description']}'
                            : t('app.tracking.${e['status']}'),
                        [when('${e['at']}'), if ('${e['location'] ?? ''}'.isNotEmpty) '${e['location']}'].join(' · '),
                      ),
                  ]),
                ],
              const SizedBox(height: 8),
            ],
            FilledButton.icon(
              onPressed: controller.busy.value || CartService.to.busy.value ? null : controller.buyAgain,
              icon: const Icon(AppIcons.handbag, size: 18),
              label: Text(caps(t('order.buyAgain'))),
            ),
            if (o['can_return'] == true) ...[
              const SizedBox(height: 10),
              OutlinedButton(onPressed: () => ReturnSheet.open(controller), child: Text(caps(t('order.return')))),
            ],
            if (o['can_cancel'] == true) ...[
              const SizedBox(height: 6),
              TextButton(
                onPressed: controller.busy.value ? null : () => _cancel(context, o),
                style: TextButton.styleFrom(foregroundColor: c.error),
                child: Text(caps(t('order.cancel'))),
              ),
            ],
            const SizedBox(height: 12),
            _help(),
          ];
        },
      );
    });
  }

  /// Steps on a thin line, oldest first, as the website's "What happens next": each step that happened has a plum
  /// dot, its name and when.
  static Widget _timeline(BuildContext context, List<(String, String)> steps) {
    final c = context.colors;
    return Column(
      children: [
        for (final (n, (title, date)) in steps.indexed)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 14,
              children: [
                SizedBox(
                  width: 13,
                  child: Column(
                    children: [
                      Container(
                        width: 13,
                        height: 13,
                        margin: const EdgeInsets.only(top: 4),
                        decoration: BoxDecoration(color: c.accent, shape: BoxShape.circle),
                      ),
                      if (n < steps.length - 1) Expanded(child: Container(width: 1, color: c.accent)),
                    ],
                  ),
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, height: 1.4)),
                        Text(date, style: context.text.bodySmall.copyWith(color: c.muted)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  String get number => controller.number;

  /// Help with this order: WhatsApp when staff set a number (Settings), with the order number typed in; otherwise
  /// the Contact page, as the website.
  Widget _help() {
    final whatsapp = '${ConfigService.to.config['support_whatsapp'] ?? ''}'.replaceAll(RegExp(r'\D'), '');
    return TextButton.icon(
      onPressed: whatsapp.isEmpty
          ? () => Get.toNamed(AppRoutes.contact)
          : () => launchUrl(
              Uri.parse('https://wa.me/$whatsapp?text=${Uri.encodeComponent(number)}'),
              mode: LaunchMode.externalApplication,
            ),
      icon: const Icon(AppIcons.chat, size: 18),
      label: Text(whatsapp.isEmpty ? t('order.helpContact') : t('order.help')),
    );
  }

  /// A lens's power ("No power" for none); anything else its item as kept at purchase ("52-18-145", "C · 12 mm").
  static String _item(Map i) {
    if ('${i['product_kind'] ?? 'lenses'}' != 'lenses') return itemLabel(i);
    final p = '${(i['attributes'] as Map?)?['lens_power'] ?? '0'}';
    return p == '0' ? t('bag.noPower') : power(p);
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
  Future<void> _cancel(BuildContext context, Map o) async {
    final paid = o['payment_status'] == 'paid' && AuthService.to.signedIn;
    // The refund choices are whole phrases: plain words, not the spaced capitals of short links.
    final plainLink = TextButton.styleFrom(
      textStyle: context.text.bodyMedium.copyWith(fontWeight: FontWeight.w600, letterSpacing: 0),
    );
    // Under the wallet's minimum it can't pay yet: said before she picks it, as the website.
    final walletNote = paid ? await controller.walletMinNote() : '';
    if (!context.mounted) return;
    final to = await Get.dialog<String>(
      AlertDialog(
        title: Text(t('order.cancelConfirm'), style: context.text.titleMedium),
        content: paid
            ? Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 8,
                children: [
                  Text(t('order.refundTo'), style: context.text.labelLarge),
                  if (walletNote.isNotEmpty)
                    Text(walletNote, style: context.text.bodySmall.copyWith(color: context.colors.textSecondary)),
                ],
              )
            : null,
        actions: [
          TextButton(onPressed: Get.back, child: Text(t('order.cancelKeep'))),
          if (paid)
            TextButton(
              onPressed: () => Get.back(result: 'wallet'),
              style: plainLink,
              child: Text(t('order.refundWallet')),
            ),
          TextButton(
            onPressed: () => Get.back(result: 'original'),
            style:
                (paid ? plainLink : null)?.merge(TextButton.styleFrom(foregroundColor: context.colors.error)) ??
                TextButton.styleFrom(foregroundColor: context.colors.error),
            child: Text(paid ? t('order.refundOriginal') : t('order.cancelYes')),
          ),
        ],
      ),
    );
    if (to != null) await controller.cancel(to);
  }
}
