import 'dart:convert';
import 'dart:io';

import 'package:flutter/widgets.dart' show Locale;

import 'package:flutter_test/flutter_test.dart';

import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:get/get.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';

import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/utils/phone.dart';

import 'harness.dart';

void main() {
  setUpAll(fakePlatform);

  test('words: nested keys flatten to the dotted keys Site text uses; lists are skipped', () {
    expect(
      flatten({
        'account': {
          'title': 'Your account',
          'tabs': ['a'],
        },
        'home': 'Home',
      }),
      {'account.title': 'Your account', 'home': 'Home'},
    );
  });

  test('words: placeholders fill in, an unknown one stays as it is', () {
    expect(fill('Only {n} left in {power}', {'n': 2}), 'Only 2 left in {power}');
  });

  test('words: every key a screen asks for is in both languages (`make words` may drop one the website retired)', () {
    Map<String, dynamic> words(String file) =>
        jsonDecode(File('assets/words/$file.json').readAsStringSync()) as Map<String, dynamic>;
    final code = [
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart')) f.readAsStringSync(),
    ].join();
    for (final language in ['en', 'ar']) {
      final tree = {...words(language), 'app': words('app_$language')};
      final known = flatten(tree).keys.toSet();
      final asked = RegExp(r"t\(\s*'(\w+(?:\.\w+)+)'").allMatches(code).map((m) => m[1]!).toSet();
      expect(asked, isNotEmpty);
      expect(asked.difference(known), isEmpty, reason: language);
    }
  });

  test('words: staff edits change existing words only', () {
    expect(applyEdits({'a': 'old', 'b': 'keep'}, {'a': 'new', 'ghost': 'x'}), {'a': 'new', 'b': 'keep'});
  });

  test('a phone number inside Arabic words keeps its + in front (left-to-right isolate)', () {
    expect(ltrNumber('+97455551234'), '\u2066+97455551234\u2069');
    expect(ltrNumber(''), '');
  });

  test('update: a build older than the minimum is blocked; equal, newer or no minimum is not', () {
    expect(isOlder('1.2.0', '1.10.0'), isTrue);
    expect(isOlder('1.0.0', '1.0.1'), isTrue);
    expect(isOlder('1.0.0', '1.0.0'), isFalse);
    expect(isOlder('2.0', '1.9.9'), isFalse);
    expect(isOlder('1.0.0', ''), isFalse);
  });

  test('prices: QAR with Latin digits and no ".00", in English and in Arabic', () {
    final words = Get.put(WordsService());
    expect(money('129.000'), 'QAR\u00a0129');
    expect(money('1250.5'), 'QAR\u00a01,250.50');
    expect(money(null), '');
    // Rounded as the website's Intl rounds the API's 3-decimal amounts (half up), not as binary doubles do.
    for (final (amount, shown) in [('1.005', '1.01'), ('2.675', '2.68'), ('0.125', '0.13'), ('99.995', '100')]) {
      expect(money(amount), 'QAR\u00a0$shown');
    }
    expect(money('-50.000'), 'QAR\u00a0−50');
    expect(money('-0.001'), 'QAR\u00a00');
    words.locale.value = const Locale('ar');
    expect(money('129.000'), '129\u00a0ر.\u2060ق.');
    Get.reset();
  });

  test('taken off or put in: the sign stands before its number in both languages', () {
    final words = Get.put(WordsService());
    expect(signed('−', money('20.000')), '−QAR\u00a020');
    words.locale.value = const Locale('ar');
    expect(signed('−', money('1250.500')), '\u2066−1,250.50\u2069\u00a0ر.\u2060ق.');
    expect(signed('+', count(1250)), '\u2066+1,250\u2069');
    Get.reset();
  });

  test('dates: an API time is shown on the phone\'s own clock, as the browser shows it', () async {
    await initializeDateFormatting();
    Get.put(WordsService());
    // 22:30 UTC on the 29th is the 30th in Doha (and on this Mac); the UTC date would be a day early.
    const iso = '2026-11-29T22:30:00Z';
    final local = DateTime.parse(iso).toLocal();
    expect(day(iso), DateFormat('d MMM y').format(local));
    expect(when(iso), DateFormat('d MMM y, HH:mm').format(local));
    expect(day('2026-12-01'), '1 Dec 2026');
    expect(day('not a date'), '');
    Get.reset();
  });

  test('powers: signed with two decimals, kept left to right inside Arabic', () {
    expect(power('-2'), '\u2066−2.00\u2069');
    expect(power('1.5'), '\u2066+1.50\u2069');
    expect(power('0'), '\u20660.00\u2069');
  });

  // Data check 2026-11-30: an iPhone set to Arabic types ٥٥٥٥ on its number pad; the code and the number were lost.
  test('Arabic-Indic and Persian digits become the digits the website and the API use', () {
    expect(LatinDigits.convert('٥٥٥٥ ١٢٣٤'), '5555 1234');
    expect(LatinDigits.convert('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
    expect(LatinDigits.convert('Zone ٢٣, building 7'), 'Zone 23, building 7');
    final typed = const LatinDigits().formatEditUpdate(TextEditingValue.empty, const TextEditingValue(text: '١٢٣٤٥٦'));
    expect(typed.text, '123456');
    expect(e164(LatinDigits.convert('٥٥٥٥ ١٢٣٤')), '+97455551234');
  });

  // R4-A-03: the top-up charged QAR 100 for "٧٥٫٥", "75,5" and "1,000".
  test('typed amounts: the Arabic decimal sign, a decimal comma and thousands commas', () {
    expect(LatinDigits.amount('75.5'), 75.5);
    expect(LatinDigits.amount('٧٥٫٥'), 75.5);
    expect(LatinDigits.amount('75,5'), 75.5);
    expect(LatinDigits.amount('75,55'), 75.55);
    expect(LatinDigits.amount('1,000'), 1000);
    expect(LatinDigits.amount('١٬٠٠٠'), 1000);
    expect(LatinDigits.amount('1,000.5'), 1000.5);
    expect(LatinDigits.amount('٧٥'), 75);
    expect(LatinDigits.amount('abc'), isNull);
    expect(LatinDigits.amount('7.5.5'), isNull);
    expect(LatinDigits.amount(''), isNull);
  });

  test('phones: Qatar numbers without +974, international ones as typed, nonsense refused', () {
    expect(e164('5555 1234'), '+97455551234');
    expect(e164('+974 5555-1234'), '+97455551234');
    expect(e164('0044 7700 900123'), '+447700900123');
    expect(validPhone('5555 1234'), isTrue);
    expect(validPhone('1234'), isFalse);
  });

  test('the payment page closes when it sends the shopper back, however the web view writes the address', () {
    const back = 'http://Prabhneets-Mac-mini.local:3000/en/order/PRZ-26-ABC';
    // What the phone's web view reported: the host in lower case, which a text match missed.
    expect(PaymentScreen.isBack('http://prabhneets-mac-mini.local:3000/en/order/PRZ-26-ABC', back), isTrue);
    expect(PaymentScreen.isBack('http://prabhneets-mac-mini.local:3000/en/order/PRZ-26-ABC?paid=1', back), isTrue);
    expect(
      PaymentScreen.isBack('http://prabhneets-mac-mini.local:8000/api/v1/webhooks/payments/fake/checkout', back),
      isFalse,
    );
    expect(PaymentScreen.isBack('http://prabhneets-mac-mini.local:3000/en/shop', back), isFalse);
    expect(PaymentScreen.isBack('https://evil.example/en/order/PRZ-26-ABC', back), isFalse);
  });
}
