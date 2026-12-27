import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/utils/phone.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/step_section.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/widgets/assure_line.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/fold.dart';
import 'package:primzee/widgets/order_peek.dart';
import 'package:primzee/widgets/order_totals.dart';
import 'package:primzee/widgets/pick_sheet.dart';
import 'package:primzee/widgets/select_field.dart';
import 'package:primzee/widgets/skeleton.dart';
import 'package:primzee/widgets/tick_row.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/widgets/skeleton_box.dart';
import 'package:primzee/widgets/wallet_pay.dart';
import 'package:primzee/widgets/checkout_codes.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/choice_tile.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/utils/whatsapp.dart';
import 'package:primzee/services/config_service.dart';

/// The website's checkout on a phone: the order folded at the top, numbered sections (contact, delivery, address or
/// pickup, payment), then the summary with codes and points, and the agreements, with "Place order" always at the bottom.
class CheckoutScreen extends GetView<CheckoutController> {
  const CheckoutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, auth = AuthService.to;
    // Something that can have a problem, where Place order can find it.
    Widget spot(String name, Widget child) => Builder(
      builder: (context) {
        controller.places[name] = context;
        return child;
      },
    );
    Widget field(
      String name,
      String label, {
      TextInputType? keyboard,
      Iterable<String>? autofill,
      String? helper,
      int lines = 1,
      bool required = false,
    }) => spot(
      name,
      Focus(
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
      ),
    );
    Widget? problem(String name) => switch (controller.errors[name]) {
      final words? => Semantics(
        liveRegion: true,
        child: Text(words, style: context.text.bodySmall.copyWith(color: c.error)),
      ),
      _ => null,
    };
    Widget agree(RxBool value, String words, {String? name}) {
      final row = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          TickRow(
            value: value.value,
            onChanged: (on) {
              value.value = on;
              controller.errors.remove(name);
            },
            children: [RichWords(words, style: context.text.bodyMedium.copyWith(color: c.textSecondary))],
          ),
          ?problem(name ?? ''),
        ],
      );
      return name == null ? row : spot(name, row);
    }

    return PageScaffold(
      title: t('checkout.title'),
      barTitle: const SizedBox.shrink(), // the bar already says "Secure checkout", as the website's
      actions: [
        ConstrainedBox(
          constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .38),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Row(
              spacing: 8,
              children: [
                Icon(AppIcons.lock, size: 16, color: c.textSecondary),
                Text(t('checkout.secure'), style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
              ],
            ),
          ),
        ),
        const SizedBox(width: AppSpace.screen),
      ],
      bottom: Obx(() {
        final q = controller.quote.value;
        if (q == null || (q.lines.isEmpty && q.itemCount == 0)) return const SizedBox.shrink();
        return BottomBar(
          child: FilledButton.icon(
            onPressed: controller.busy.value ? null : controller.place,
            icon: const Icon(AppIcons.lock, size: 18),
            label: Text(
              controller.busy.value
                  ? t('checkout.placing')
                  : controller.covered
                  ? t('checkout.placeCovered')
                  : t('checkout.place', {'total': money(q.amountDue)}),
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
                : Skeleton(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const SkeletonBox(height: 56, radius: BorderRadius.all(Radius.circular(AppRadius.md))),
                        const SizedBox(height: 28),
                        const SkeletonBox(height: 22, share: .4),
                        for (var i = 0; i < 4; i++) ...const [
                          SizedBox(height: 20),
                          SkeletonBox(height: 12, share: .3),
                          SizedBox(height: 10),
                          SkeletonBox(height: 50, radius: BorderRadius.all(Radius.circular(AppRadius.field))),
                        ],
                      ],
                    ),
                  ),
          ];
        }
        if (q.lines.isEmpty && q.itemCount == 0) {
          return [
            EmptyState(
              icon: AppIcons.handbag,
              title: t('bag.empty'),
              text: t('bag.emptyText'),
              action: OutlinedButton(
                onPressed: () {
                  Get.until((route) => route.isFirst);
                  MainNavigationController.to.tab.value = MainNavigationController.shop;
                },
                child: Text(t('bag.explore')),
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
        String address(Map a) => [a['recipient_name'], plateText(a)].where((x) => '${x ?? ''}'.isNotEmpty).join(' · ');
        return [
          OrderPeek(q),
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
                      child: Text(t('checkout.signIn')),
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
            title: t('checkout.delivery'),
            children: [
              // Glasses made to a prescription: the days below already include making them (Checkout.tsx).
              if (q.makingDays > 0)
                Text(
                  t('checkout.makingDays', {'n': q.makingDays}),
                  style: context.text.bodySmall.copyWith(color: c.muted),
                ),
              Column(
                spacing: 10,
                children: [
                  for (final o in options)
                    ChoiceTile(
                      selected: controller.method.value == o.code,
                      title: o.name,
                      subtitle: o.note.isNotEmpty ? o.note : when((min: o.min, max: o.max)),
                      trailing: (num.tryParse(o.amount) ?? 0) == 0 ? t('checkout.free') : money(o.amount),
                      onTap: o.available ? () => controller.method.value = o.code : null,
                    ),
                ],
              ),
              if (!controller.pickupMode && days.isNotEmpty) ...[
                Text(t('checkout.deliveryDay'), style: context.text.labelMedium),
                // No space between rows: each chip is 48 high to tap, less to see.
                Wrap(
                  spacing: 8,
                  children: [
                    for (final d in days)
                      ChoiceChip(
                        label: Text(deliveryDay(d.date)),
                        selected: controller.day.value == d.date,
                        onSelected: (_) => controller.day.value = d.date,
                      ),
                  ],
                ),
                Text(t('checkout.deliveryWindow'), style: context.text.labelMedium),
                spot(
                  'delivery_slot_id',
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 10,
                    children: [
                      for (final s in shown?.slots ?? const <({int id, String label, bool available})>[])
                        ChoiceTile(
                          selected: controller.slot.value == s.id,
                          title: s.label,
                          subtitle: s.available ? null : t('checkout.windowFull'),
                          onTap: s.available
                              ? () {
                                  controller.slot.value = s.id;
                                  controller.errors.remove('delivery_slot_id');
                                }
                              : null,
                        ),
                      ?problem('delivery_slot_id'),
                    ],
                  ),
                ),
              ],
            ],
          ),
          StepSection(
            number: 3,
            title: controller.pickupMode ? t('checkout.pickupTitle') : t('checkout.address'),
            children: [
              field(
                'recipient_name',
                controller.pickupMode ? t('checkout.collector') : t('checkout.recipient'),
                autofill: [AutofillHints.name],
                required: true,
              ),
              if (controller.pickupMode) ...[
                Text(t('checkout.choosePickupLabel'), style: context.text.labelMedium),
                spot(
                  'pickup_point_id',
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 10,
                    children: [
                      for (final p in q.pickupPoints)
                        ChoiceTile(
                          selected: controller.pickup.value == p.id,
                          title: p.name,
                          subtitle: [p.address, p.hours].where((s) => s.isNotEmpty).join('\n'),
                          onTap: () {
                            controller.pickup.value = p.id;
                            controller.errors.remove('pickup_point_id');
                          },
                        ),
                      if (q.pickupPoints.firstWhereOrNull((p) => p.id == controller.pickup.value) case final p?
                          when p.map.isNotEmpty)
                        Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: TextButton.icon(
                            onPressed: () => launchUrl(Uri.parse(p.map), mode: LaunchMode.externalApplication),
                            style: TextButton.styleFrom(padding: EdgeInsets.zero),
                            icon: const Icon(AppIcons.mapPin, size: 16),
                            label: Text(t('checkout.openMap')),
                          ),
                        ),
                      ?problem('pickup_point_id'),
                    ],
                  ),
                ),
              ],
              if (!controller.pickupMode)
                field(
                  'recipient_phone',
                  t('checkout.recipientPhone'),
                  keyboard: TextInputType.phone,
                  helper: t('checkout.recipientPhoneHelp'),
                ),
              if (!controller.pickupMode && controller.addresses.length > 1)
                SelectField(
                  label: t('checkout.savedAddress'),
                  value: controller.saved.value == null ? t('checkout.newAddress') : address(controller.saved.value!),
                  onTap: () => openSheet(
                    PickSheet(
                      title: t('checkout.savedAddress'),
                      picks: [
                        for (final a in controller.addresses)
                          (
                            picture: null,
                            name: address(a),
                            note: '',
                            chosen: a == controller.saved.value,
                            onTap: () {
                              controller.useAddress(a);
                              Get.back();
                            },
                          ),
                      ],
                    ),
                  ),
                ),
              if (!controller.pickupMode) ...[
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton.icon(
                    onPressed: controller.locating.value ? null : controller.useMyLocation,
                    style: TextButton.styleFrom(padding: EdgeInsets.zero),
                    icon: const Icon(AppIcons.mapPin, size: 16),
                    label: Text(t('checkout.useLocation')),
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
                field('city', t('checkout.city'), autofill: [AutofillHints.addressCity], required: true),
                field('address_line', t('checkout.addressLine'), autofill: [AutofillHints.fullStreetAddress]),
              ],
            ],
          ),
          StepSection(
            number: 4,
            last: true,
            title: t('checkout.payment'),
            children: [
              if ((num.tryParse('${q.wallet?['balance']}') ?? 0) > 0) spot('use_wallet', WalletPay(controller)),
              if (!controller.covered)
                Column(
                  spacing: 10,
                  children: [
                    for (final m in q.paymentMethods)
                      ChoiceTile(
                        selected: controller.payment.value == m,
                        title: names[m] ?? m,
                        subtitle: m != 'cash_on_delivery'
                            ? null
                            : !q.codAvailable
                            ? (q.codUnavailableReason.isEmpty ? t('checkout.codUnavailable') : q.codUnavailableReason)
                            : controller.codFee > 0
                            ? '+${money(controller.codFee)}'
                            : null,
                        onTap: m == 'cash_on_delivery' && !q.codAvailable ? null : () => controller.payment.value = m,
                      ),
                  ],
                ),
              // What happens next with the chosen way to pay, said once.
              NoticeBox(
                t(
                  controller.covered
                      ? 'checkout.coveredNote'
                      : controller.cod
                      ? 'checkout.codNote'
                      : 'checkout.cardNote',
                ),
                icon: controller.cod ? AppIcons.truck : AppIcons.lock,
              ),
              if (controller.needsCode) NoticeBox(t(controller.cod ? 'checkout.codVerify' : 'checkout.orderVerify')),
              Fold(
                t('checkout.addNote'),
                small: true,
                open: controller.fields['customer_note']!.text.isNotEmpty,
                children: [field('customer_note', t('checkout.note'), lines: 3)],
              ),
            ],
          ),
          const SizedBox(height: 8),
          SectionCard(
            title: t('checkout.summary'),
            children: [
              CheckoutCodes(controller: controller),
              if (controller.pointsToUse > 0)
                TickRow(
                  value: controller.usePoints.value,
                  onChanged: controller.usePoints.call,
                  children: [
                    Text(
                      t('checkout.usePoints', {
                        'n': count(controller.pointsToUse),
                        'value': money(controller.pointsToUse * (num.tryParse('${q.rewards?['point_value']}') ?? 0)),
                      }),
                      style: context.text.bodyMedium.copyWith(color: c.textSecondary),
                    ),
                    // Why the points can't be used (as the website shows it), before Place order says so.
                    if (controller.usePoints.value && q.pointsError.isNotEmpty)
                      Text(q.pointsError, style: context.text.bodySmall.copyWith(color: c.error)),
                  ],
                ),
              OrderTotals(q),
              if (controller.cod)
                Text(
                  t('order.codPay', {'total': money(q.amountDue)}),
                  style: context.text.bodySmall.copyWith(color: c.muted),
                ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // "Unopened boxes only" is a lens rule: anything else takes the plain terms.
                  agree(
                    controller.terms,
                    t(q.lines.every((l) => l.kind == 'lenses') ? 'checkout.terms' : 'checkout.termsAny'),
                    name: 'terms',
                  ),
                  if (controller.powered) agree(controller.powersConfirmed, t('checkout.powerConfirm'), name: 'power'),
                  agree(controller.marketing, t('checkout.marketing')),
                ],
              ),
              if (controller.summary.value.isNotEmpty)
                Semantics(
                  liveRegion: true,
                  child: Text(controller.summary.value, style: context.text.bodyMedium.copyWith(color: c.error)),
                ),
              AssureLine(AppIcons.shieldCheck, t('checkout.secure')),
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
        ];
      },
    );
  }
}
