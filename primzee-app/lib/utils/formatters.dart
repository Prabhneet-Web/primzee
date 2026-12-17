import 'dart:ui' show Color;

import 'package:intl/intl.dart';

import 'package:primzee/services/words_service.dart';

/// "129.000" → "QAR 129" (English) or "129 ر.ق." (Arabic), as the website writes prices: Latin digits, no ".00".
String money(Object? amount) {
  final value = num.tryParse('${amount ?? ''}');
  if (value == null) return '';
  // Rounded half up on the amount the API writes (3 decimals), as the website: "1.005" is 1.01, never 1.00 (the
  // binary 1.00499… that toStringAsFixed would round).
  final cents = ((value.abs() * 1000).round() + 5) ~/ 10;
  final whole = '${cents ~/ 100}'.replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => ',');
  final fraction = '${cents % 100}'.padLeft(2, '0');
  final number = '${value < 0 && cents > 0 ? '−' : ''}$whole${fraction == '00' ? '' : '.$fraction'}';
  // Word joiners keep "ر.ق." whole: with big text it broke after its first dot onto two lines.
  return WordsService.to.isArabic ? '$number\u00a0ر.\u2060ق.' : 'QAR\u00a0$number';
}

/// 1250 → "1,250": points and counts grouped as the website writes them, Latin digits in both languages.
String count(Object? n) => '${n ?? 0}'.replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => ',');

/// "-2" → "−2.00", "0" → "0.00", "1.5" → "+1.50" (dioptres, as printed on lens boxes). Kept left to right inside
/// Arabic text, so it never reads "2.00−".
String power(String value) {
  final n = num.tryParse(value) ?? 0;
  final fixed = n.abs().toStringAsFixed(2);
  return '\u2066${n < 0
      ? '−$fixed'
      : n > 0
      ? '+$fixed'
      : fixed}\u2069';
}

/// "#839298" → a colour; grey when the catalogue has none.
Color hexColor(String hex) => Color(int.tryParse('FF${hex.replaceFirst('#', '')}', radix: 16) ?? 0xFF888888);

/// Words in capitals for labels and buttons, as the website sets them. Arabic has no capitals and stays as it is.
String caps(String words) => WordsService.to.isArabic ? words : words.toUpperCase();

/// "2026-11-29" → "29 Nov 2026" (English) or "29 نوفمبر 2026" (Arabic): day first, Latin digits, as the website.
/// A time from the API ("2026-11-30T01:30:00+03:00") is shown on the phone's clock, as the browser does: Dart reads
/// it as UTC, which would show 29 Nov for an order placed at 1:30 in the morning in Doha.
String day(String? iso, {bool long = false}) => _format(iso, long ? 'd MMMM y' : 'd MMM y');

/// A bag or order line's item as the website names it: "No power" for plano lenses, else the label kept at purchase
/// ("−0.50 · 10 lenses", "52-18-145", "C · 12 mm"), isolated so it reads left to right in Arabic.
String itemText(String label, String lensPower) => lensPower == '0' ? t('bag.noPower') : '\u2066$label\u2069';

/// The same for an order line as the API sends it.
String itemLabel(Map line) =>
    itemText('${line['item_label'] ?? ''}', '${(line['attributes'] as Map?)?['lens_power'] ?? ''}');

/// "10 mm, 12 mm", as the website's listOf: each value kept whole and in its order inside Arabic, a number and its
/// unit on one line.
String listOf(Iterable<String> values) => values
    .map((v) => '\u2068${v.replaceAllMapped(RegExp(r'(\d) '), (m) => '${m[1]}\u00a0')}\u2069')
    .join(WordsService.to.isArabic ? '، ' : ', ');

/// A delivery day as the website labels it, by its date in Doha (UTC+3 all year): Today, Tomorrow, else "Sat 19 Dec".
String deliveryDay(String iso) {
  final doha = DateTime.now().toUtc().add(const Duration(hours: 3));
  final date = DateTime.tryParse('${iso}T00:00:00Z');
  return switch (date?.difference(DateTime.utc(doha.year, doha.month, doha.day)).inDays) {
    0 => t('checkout.today'),
    1 => t('checkout.tomorrow'),
    _ => _format('${iso}T12:00:00Z', 'EEE d MMM'),
  };
}

/// "30 Nov 2026, 13:05": a step in an order's history, with its time (the website's medium date, short time).
String when(String? iso) => _format(iso, 'd MMM y${WordsService.to.isArabic ? '،' : ','} HH:mm');

String _format(String? iso, String pattern) {
  final date = DateTime.tryParse(iso ?? '')?.toLocal();
  if (date == null) return '';
  final text = DateFormat(pattern, WordsService.to.locale.value.languageCode).format(date);
  return text.replaceAllMapped(RegExp('[٠-٩]'), (m) => '${m[0]!.codeUnitAt(0) - 0x0660}');
}

/// A Qatar address's numbers with their names, as the website writes them: "Zone 66, Street 850, Building 12".
String plateText(Map? a) => [
  for (final (key, word) in [
    ('zone_number', 'checkout.zone'),
    ('street_number', 'checkout.street'),
    ('building_number', 'checkout.building'),
    ('unit_number', 'checkout.unit'),
  ])
    if ('${a?[key] ?? ''}'.isNotEmpty) '${t(word)} ${a![key]}',
].join(', ');
