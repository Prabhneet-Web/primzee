import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/utils/phone.dart';
import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/aura.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/step_section.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/checkout_codes.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/choice_tile.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/summary_row.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/utils/whatsapp.dart';
import 'package:primzee/services/config_service.dart';

/// The website's checkout on a phone: numbered sections (contact, address or pickup, delivery, payment), codes,
/// the summary and the agreements, with "Place order" always at the bottom.
class CheckoutScreen extends GetView<CheckoutController> {
  const CheckoutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, auth = AuthService.to;
    Widget field(
      String name,
      String label, {
      TextInputType? keyboard,
      Iterable<String>? autofill,
      String? helper,
      int lines = 1,
      bool required = false,
    }) => Focus(
      onFocusChange: (focused) => focused ? null : controller.leave(name),
      child: Obx(
        () => LabeledField(
          label: label,
          help: helper,
          required: required,
          error: controller.errors[name],
          child: TextField(
            controller: controller.fields[name],
            keyboardType: keyboard,
            inputFormatters: const [LatinDigits()],
            // A phone number reads left to right in Arabic too: "+974…", never "…974+".
            textDirection: keyboard == TextInputType.phone ? TextDirection.ltr : null,
            autofillHints: autofill,
            maxLines: lines,
            textInputAction: lines > 1 ? TextInputAction.newline : TextInputAction.next,
            decoration: InputDecoration(enabledBorder: problemBorder(context, controller.errors[name])),
          ),
        ),
      ),
    );
    Widget agree(RxBool value, String words, String? error) => Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        CheckboxListTile(
          value: value.value,
          onChanged: (on) => value.value = on ?? false,
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          activeColor: c.text,
          title: RichWords(words, style: context.text.bodyMedium),
        ),
        if (error != null) Text(error, style: context.text.bodySmall.copyWith(color: c.error)),
      ],
    );
    // Where the shopper is: Bag done, Details and payment now, Confirmation next (the website's steps).
    Widget steps() {
      Widget dot(Widget child, {Color? fill, Color? edge}) => Container(
        width: 26,
        height: 26,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: fill,
          shape: BoxShape.circle,
          border: Border.all(color: edge ?? c.line2),
        ),
        child: child,
      );
      final small = context.text.labelSmall.copyWith(fontSize: 12, letterSpacing: 0);
      return Row(
        spacing: 10,
        children: [
          Semantics(
            label: t('checkout.stepBag'),
            child: dot(
              Icon(AppIcons.check, size: 14, color: c.onCta),
              fill: c.accent,
              edge: c.accent,
            ),
          ),
          Container(width: 14, height: 1, color: c.line2),
          dot(Text('2', style: small), edge: c.text),
          Flexible(child: Text(caps(t('checkout.stepDetails')), style: small.copyWith(letterSpacing: .8))),
          Container(width: 14, height: 1, color: c.line2),
          Semantics(
            label: t('checkout.stepDone'),
            child: dot(Text('3', style: small.copyWith(color: c.muted))),
          ),
        ],
      );
    }

    // "Your order · QAR 79", folded: the boxes in the order open under it (the website's summary on a phone).
    Widget peek(List<CartLine> lines, String total) => Material(
      color: c.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: BorderSide(color: c.line2),
      ),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        tilePadding: const EdgeInsets.symmetric(horizontal: 16),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        shape: const Border(),
        collapsedShape: const Border(),
        title: Row(
          children: [
            Expanded(child: Text(t('checkout.summary'), style: context.text.titleSmall)),
            Text(total, style: context.text.titleSmall),
          ],
        ),
        children: [
          for (final line in lines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(
                spacing: 12,
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    clipBehavior: Clip.antiAlias,
                    decoration: aura(line.hex, radius: BorderRadius.circular(12), day: context.colors.isDay),
                    child: line.image.isNotEmpty
                        ? NetImage(line.image, label: '${line.name}, ${line.shade}')
                        : line.kind == 'lenses'
                        ? Padding(padding: const EdgeInsets.all(10), child: LensArt(line.hex))
                        : null,
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${line.quantity} × ${line.name}', style: context.text.titleSmall),
                        Text(
                          '${line.shade} · ${line.kind == 'lenses' ? (line.power == '0' ? t('bag.noPower') : power(line.power)) : itemText(line.label, line.power)}',
                          style: context.text.bodySmall.copyWith(color: c.muted),
                        ),
                        if (line.lenses case final lenses?)
                          Text(
                            t('bag.withLenses', {
                              'lenses': [
                                lenses['package_name'],
                                lenses['lens_index'],
                              ].where((s) => '${s ?? ''}'.isNotEmpty).join(' · '),
                            }),
                            style: context.text.bodySmall.copyWith(color: c.muted),
                          ),
                      ],
                    ),
                  ),
                  Text(money(line.total), style: context.text.bodyMedium),
                ],
              ),
            ),
        ],
      ),
    );
    return PageScaffold(
      eyebrow: t('checkout.secure'),
      title: t('checkout.title'),
      bottom: Obx(() {
        final q = controller.quote.value;
        if (q == null || (q.lines.isEmpty && q.itemCount == 0)) return const SizedBox.shrink();
        return BottomBar(
          child: FilledButton.icon(
            onPressed: controller.busy.value ? null : controller.place,
            icon: const Icon(AppIcons.lock, size: 18),
            label: Text(
              caps(
                controller.busy.value
                    ? t('checkout.placing')
                    : controller.covered
                    ? t('checkout.placeCovered')
                    : t('checkout.place', {'total': money(q.amountDue)}),
              ),
            ),
          ),
        );
      }),
      body: () {
        final q = controller.quote.value;
        if (q == null) {
          return [
            controller.failed.value
                ? LoadFailed(onRetry: controller.requote)
                : const Padding(
                    padding: EdgeInsets.all(40),
                    child: Center(child: CircularProgressIndicator(strokeWidth: 1.5)),
                  ),
          ];
        }
        if (q.lines.isEmpty && q.itemCount == 0) {
          return [
            EmptyState(
              title: plain(t('bag.empty')),
              text: t('bag.emptyText'),
              action: OutlinedButton(
                onPressed: () {
                  Get.until((route) => route.isFirst);
                  MainNavigationController.to.tab.value = MainNavigationController.shop;
                },
                child: Text(caps(t('bag.explore'))),
              ),
            ),
          ];
        }
        final me = auth.me.value;
        final options = q.shippingOptions, days = q.deliveryDays;
        final shown = days.where((d) => d.date == controller.day.value).firstOrNull;
        final names = {
          'card': t('checkout.card'),
          'apple_pay': t('checkout.applePay'),
          'google_pay': t('checkout.googlePay'),
          'cash_on_delivery': t('checkout.cod'),
        };
        String when(({int min, int max}) d) => d.max == 0
            ? t('checkout.today')
            : d.max == 1
            ? t('checkout.nextDay')
            : d.min == d.max
            ? t('checkout.daysExact', {'n': d.max})
            : t('checkout.days', {'min': d.min, 'max': d.max});
        return [
          Transform.translate(offset: const Offset(0, -10), child: steps()),
          const SizedBox(height: 10),
          peek(q.lines, money(q.amountDue)),
          const SizedBox(height: 28),
          StepSection(
            number: 1,
            title: t('checkout.contact'),
            children: [
              if (me != null)
                Text(
                  t('checkout.signedInAs', {
                    'who': '${me['first_name'] ?? ''}'.isEmpty
                        ? ltrNumber('${me['phone_number'] ?? me['email']}')
                        : '${me['first_name']}',
                  }),
                  style: context.text.bodySmall.copyWith(color: c.muted),
                )
              else
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(t('checkout.haveAccount'), style: context.text.bodySmall.copyWith(color: c.muted)),
                    TextButton(
                      onPressed: () async {
                        if (await Get.toNamed(AppRoutes.signIn) == true) Get.offNamed(AppRoutes.checkout);
                      },
                      child: Text(caps(t('checkout.signIn'))),
                    ),
                  ],
                ),
              field(
                'phone_number',
                t('checkout.phone'),
                keyboard: TextInputType.phone,
                autofill: [AutofillHints.telephoneNumber],
                helper: t(ConfigService.to.channels.isEmpty ? 'checkout.phoneHelpPlain' : 'checkout.phoneHelp'),
                required: true,
              ),
              field(
                'email',
                t('checkout.email'),
                keyboard: TextInputType.emailAddress,
                autofill: [AutofillHints.email],
                helper: t('checkout.emailHelp'),
              ),
            ],
          ),
          StepSection(
            number: 2,
            title: controller.pickupMode ? t('checkout.pickupTitle') : t('checkout.address'),
            children: [
              field(
                'recipient_name',
                controller.pickupMode ? t('checkout.collector') : t('checkout.recipient'),
                autofill: [AutofillHints.name],
                required: true,
              ),
              if (!controller.pickupMode)
                field(
                  'recipient_phone',
                  t('checkout.recipientPhone'),
                  keyboard: TextInputType.phone,
                  helper: t('checkout.recipientPhoneHelp'),
                ),
              if (!controller.pickupMode && controller.addresses.length > 1)
                LabeledField(
                  label: t('checkout.savedAddress'),
                  child: DropdownButtonFormField<Map<String, dynamic>>(
                    initialValue:
                        controller.addresses.firstWhereOrNull((a) => a['is_default_shipping'] == true) ??
                        controller.addresses.first,
                    isExpanded: true,
                    items: [
                      for (final a in controller.addresses)
                        DropdownMenuItem(
                          value: a,
                          child: Text(
                            [a['recipient_name'], plateText(a)].where((x) => '${x ?? ''}'.isNotEmpty).join(' · '),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (a) => a == null ? null : controller.useAddress(a),
                  ),
                ),
              if (!controller.pickupMode) ...[
                field('city', t('checkout.city'), autofill: [AutofillHints.addressCity], required: true),
                Row(
                  spacing: 10,
                  children: [
                    Expanded(child: field('zone_number', t('checkout.zone'), keyboard: TextInputType.number)),
                    Expanded(child: field('street_number', t('checkout.street'), keyboard: TextInputType.number)),
                  ],
                ),
                Row(
                  spacing: 10,
                  children: [
                    Expanded(child: field('building_number', t('checkout.building'), keyboard: TextInputType.number)),
                    Expanded(child: field('unit_number', t('checkout.unit'))),
                  ],
                ),
                field('address_line', t('checkout.addressLine'), autofill: [AutofillHints.fullStreetAddress]),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton.icon(
                    onPressed: controller.locating.value ? null : controller.useMyLocation,
                    icon: const Icon(AppIcons.mapPin, size: 16),
                    label: Text(caps(t('checkout.useLocation'))),
                  ),
                ),
                if (controller.locationNote.value.isNotEmpty)
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      controller.locationNote.value,
                      style: context.text.bodySmall.copyWith(color: c.textSecondary),
                    ),
                  ),
                if (controller.pin.value != null)
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(
                        '${t('checkout.locationSaved')} · ',
                        style: context.text.bodySmall.copyWith(color: c.textSecondary),
                      ),
                      TextButton(onPressed: controller.clearPin, child: Text(t('checkout.removePin'))),
                    ],
                  ),
              ],
            ],
          ),
          StepSection(
            number: 3,
            title: t('checkout.delivery'),
            children: [
              // Glasses made to a prescription: the days below already include making them (Checkout.tsx).
              if (q.makingDays > 0) NoticeBox(t('checkout.makingDays', {'n': q.makingDays})),
              for (final o in options)
                ChoiceTile(
                  selected: controller.method.value == o.code,
                  title: o.name,
                  subtitle: o.note.isNotEmpty ? o.note : when((min: o.min, max: o.max)),
                  trailing: (num.tryParse(o.amount) ?? 0) == 0 ? t('checkout.free') : money(o.amount),
                  onTap: o.available ? () => controller.method.value = o.code : null,
                ),
              if (controller.pickupMode) ...[
                Text(caps(t('checkout.choosePickupLabel')), style: context.text.labelMedium),
                for (final p in q.pickupPoints)
                  ChoiceTile(
                    selected: controller.pickup.value == p.id,
                    title: p.name,
                    subtitle: [p.address, p.hours].where((s) => s.isNotEmpty).join(' · '),
                    onTap: () => controller.pickup.value = p.id,
                  ),
                if (controller.errors['pickup_point_id'] case final e?)
                  Text(e, style: context.text.bodySmall.copyWith(color: c.error)),
              ] else if (days.isNotEmpty) ...[
                Text(caps(t('checkout.deliveryDay')), style: context.text.labelMedium),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final d in days)
                      ChoiceChip(
                        label: Text(deliveryDay(d.date)),
                        selected: controller.day.value == d.date,
                        onSelected: (_) => controller.day.value = d.date,
                      ),
                  ],
                ),
                Text(caps(t('checkout.deliveryWindow')), style: context.text.labelMedium),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final s in shown?.slots ?? const <({int id, String label, bool available})>[])
                      ChoiceChip(
                        label: Text(s.available ? s.label : '${s.label} · ${t('checkout.windowFull')}'),
                        selected: controller.slot.value == s.id,
                        onSelected: s.available ? (_) => controller.slot.value = s.id : null,
                      ),
                  ],
                ),
                if (controller.errors['delivery_slot_id'] case final e?)
                  Text(e, style: context.text.bodySmall.copyWith(color: c.error)),
              ],
              ExpansionTile(
                title: Text(caps(t('checkout.addNote')), style: context.text.labelMedium),
                tilePadding: EdgeInsets.zero,
                shape: const Border(),
                collapsedShape: const Border(),
                children: [field('customer_note', t('checkout.note'), lines: 3)],
              ),
            ],
          ),
          StepSection(
            number: 4,
            last: true,
            title: t('checkout.payment'),
            children: [
              if (controller.covered)
                NoticeBox(t('checkout.coveredNote'))
              else ...[
                for (final m in q.paymentMethods)
                  ChoiceTile(
                    selected: controller.payment.value == m,
                    title: names[m] ?? m,
                    trailing: m == 'cash_on_delivery' && controller.codFee > 0 ? '+${money(controller.codFee)}' : null,
                    subtitle: m == 'cash_on_delivery'
                        ? (q.codAvailable
                              ? t('checkout.codNote')
                              : (q.codUnavailableReason.isEmpty
                                    ? t('checkout.codUnavailable')
                                    : q.codUnavailableReason))
                        : t('checkout.cardNote'),
                    onTap: m == 'cash_on_delivery' && !q.codAvailable ? null : () => controller.payment.value = m,
                  ),
                if (controller.needsCode) NoticeBox(t(controller.cod ? 'checkout.codVerify' : 'checkout.orderVerify')),
              ],
              if (controller.pointsToUse > 0)
                CheckboxListTile(
                  value: controller.usePoints.value,
                  onChanged: (on) => controller.usePoints.value = on ?? false,
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  activeColor: c.text,
                  title: Text(
                    t('checkout.usePoints', {
                      'n': count(controller.pointsToUse),
                      'value': money(controller.pointsToUse * (num.tryParse('${q.rewards?['point_value']}') ?? 0)),
                    }),
                  ),
                  // Why the points can't be used (as the website shows it), before Place order says so.
                  subtitle: controller.usePoints.value && q.pointsError.isNotEmpty
                      ? Text(q.pointsError, style: context.text.bodySmall.copyWith(color: c.error))
                      : null,
                ),
              if ((num.tryParse('${q.wallet?['balance']}') ?? 0) > 0)
                CheckboxListTile(
                  value: controller.useWallet.value && !controller.walletBelowMin,
                  onChanged: controller.walletBelowMin ? null : (on) => controller.useWallet.value = on ?? false,
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  activeColor: c.text,
                  title: Text(t('checkout.useWallet', {'amount': money(q.wallet?['balance'])})),
                  subtitle: controller.walletBelowMin
                      ? Text(
                          t('checkout.walletBelowMin', {'least': money(q.wallet?['min_use'])}),
                          style: context.text.bodySmall.copyWith(color: c.muted),
                        )
                      : controller.useWallet.value && q.walletError.isNotEmpty
                      ? Text(q.walletError, style: context.text.bodySmall.copyWith(color: c.error))
                      : null,
                ),
              CheckoutCodes(controller: controller),
            ],
          ),
          SectionCard(
            title: t('checkout.summary'),
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SummaryRow(t('bag.subtotal'), money(q.subtotal)),
                  if (q.couponDiscount > 0)
                    SummaryRow(t('checkout.discount'), '−${money(q.couponDiscount)}', accent: true),
                  if (q.pointsUsed > 0)
                    SummaryRow(
                      t('checkout.pointsRow', {'n': count(q.pointsUsed)}),
                      '−${money(q.pointsDiscount)}',
                      accent: true,
                    ),
                  // The cash-on-delivery fee has its own line; Delivery is what's left of `shipping`.
                  if ((num.tryParse(q.shipping) ?? 0) - (num.tryParse(q.codFee) ?? 0) case final delivery)
                    SummaryRow(t('checkout.shipping'), delivery == 0 ? t('checkout.free') : money(delivery)),
                  if ((num.tryParse(q.codFee) ?? 0) > 0) SummaryRow(t('checkout.codFee'), money(q.codFee)),
                  const Divider(height: 20),
                  SummaryRow(t('checkout.total'), money(q.total), total: true),
                  if ((num.tryParse(q.giftCardAmount) ?? 0) > 0)
                    SummaryRow(t('checkout.giftCard'), '−${money(q.giftCardAmount)}'),
                  if ((num.tryParse(q.walletAmount) ?? 0) > 0)
                    SummaryRow(t('checkout.walletRow'), '−${money(q.walletAmount)}'),
                  if (q.amountDue != q.total) SummaryRow(t('checkout.toPay'), money(q.amountDue), total: true),
                  if (controller.cod)
                    Text(
                      t('order.codPay', {'total': money(q.amountDue)}),
                      style: context.text.bodySmall.copyWith(color: c.muted),
                    ),
                ],
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (controller.powered)
                  agree(controller.powersConfirmed, t('checkout.powerConfirm'), controller.errors['power']),
                // "Unopened boxes only" is a lens rule: anything else takes the plain terms.
                agree(
                  controller.terms,
                  t(q.lines.every((l) => l.kind == 'lenses') ? 'checkout.terms' : 'checkout.termsAny'),
                  controller.errors['terms'],
                ),
                CheckboxListTile(
                  value: controller.marketing.value,
                  onChanged: (on) => controller.marketing.value = on ?? false,
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  activeColor: c.text,
                  title: Text(t('checkout.marketing'), style: context.text.bodyMedium),
                ),
                if (controller.summary.value.isNotEmpty)
                  Semantics(
                    liveRegion: true,
                    child: Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(controller.summary.value, style: context.text.bodyMedium.copyWith(color: c.error)),
                    ),
                  ),
                // A question before ordering: WhatsApp, once Settings has a number (as the website).
                if (whatsappChat(t('common.whatsappHello')) case final chat?)
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: TextButton.icon(
                      onPressed: () => launchUrl(chat, mode: LaunchMode.externalApplication),
                      icon: const Icon(AppIcons.chat, size: 18),
                      label: Text(t('info.whatsapp')),
                    ),
                  ),
              ],
            ),
          ),
        ];
      },
    );
  }
}
