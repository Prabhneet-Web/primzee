import 'package:flutter/foundation.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';

/// A delivery option staff set in Admin › Delivery options, as app-config (or a bag's quote) sends it.
typedef DeliveryOption = Map<String, dynamic>;

Iterable<DeliveryOption> _delivered(List options) =>
    options.cast<DeliveryOption>().where((o) => o['carrier_code'] != 'pickup');

/// What delivery costs: free, free over an amount, or from a price. Null when no delivery option is on.
String? deliveryLine(List options, [String? freeFrom]) {
  final home = _delivered(options).toList();
  if (home.isEmpty) return null;
  final cheapest = home.map((o) => num.parse('${o['amount']}')).reduce((a, b) => a < b ? a : b);
  if (cheapest == 0) return t('pdp.freeDelivery');
  final thresholds = [for (final o in home) ?num.tryParse('${o['free_from']}')];
  final over = freeFrom ?? (thresholds.isEmpty ? null : thresholds.reduce((a, b) => a < b ? a : b));
  return over != null ? t('pdp.freeOver', {'amount': money(over)}) : t('pdp.deliveryFrom', {'amount': money(cheapest)});
}

/// A same-day option is on.
bool hasSameDay(List options) => _delivered(options).any((o) => o['days_max'] == 0);

/// What same-day costs ("QAR 35", or free), so its promise never hides the price (as the website).
String sameDayPrice(List options) {
  final prices = [
    for (final o in _delivered(options))
      if (o['days_max'] == 0) num.parse('${o['amount']}'),
  ];
  final cheapest = prices.isEmpty ? 0 : prices.reduce((a, b) => a < b ? a : b);
  return cheapest == 0 ? t('checkout.free') : money(cheapest);
}

/// Whether this phone can pay that way: Apple Pay on an iPhone, Google Pay on Android, the rest anywhere. A wallet
/// the phone can't use would end on the payment page with nothing to pay with.
bool onThisDevice(String method) => switch (method) {
  'apple_pay' => defaultTargetPlatform == TargetPlatform.iOS,
  'google_pay' => defaultTargetPlatform == TargetPlatform.android,
  _ => true,
};

/// A payment method's own name ("Card", "Apple Pay").
String paymentName(String method) => t(switch (method) {
  'apple_pay' => 'checkout.applePay',
  'google_pay' => 'checkout.googlePay',
  'cash_on_delivery' => 'checkout.cod',
  _ => 'checkout.card',
});

/// "card, Apple Pay or cash on delivery": the payment methods switched on, in the shopper's language.
String paymentList(List methods) {
  final arabic = WordsService.to.isArabic;
  String lower(String s) => arabic ? s : s.toLowerCase(); // mid-sentence; brand names keep their capitals
  final names = {
    'card': lower(t('checkout.card')),
    'apple_pay': t('checkout.applePay'),
    'google_pay': t('checkout.googlePay'),
    'cash_on_delivery': lower(t('checkout.cod')),
  };
  final listed = [
    for (final m in methods)
      if (onThisDevice('$m')) ?names[m],
  ];
  if (arabic) return listed.join(' أو ');
  if (listed.length < 3) return listed.join(' or ');
  return '${listed.sublist(0, listed.length - 1).join(', ')} or ${listed.last}';
}

/// "Standard delivery: Complimentary, 3 to 5 working days · free over QAR 200".
String optionLine(DeliveryOption o) {
  final amount = num.tryParse('${o['amount']}') ?? 0;
  final max = o['days_max'];
  final line = t('pdp.optionLine', {
    'name': '${o['method_name']}',
    'price': amount > 0 ? money(amount) : t('checkout.free'),
    'days': max == 0
        ? t('pdp.sameDayShort')
        : max == 1
        ? t('checkout.nextDay')
        : t('checkout.days', {'min': '${o['days_min']}', 'max': '$max'}),
  });
  return o['free_from'] != null && amount > 0
      ? '$line · ${t('pdp.freeOverShort', {'amount': money(o['free_from'])})}'
      : line;
}
