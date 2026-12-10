import 'package:flutter/services.dart';

/// Arabic-Indic (٠–٩) and Persian (۰–۹) digits become 0–9 as they're typed or pasted. An iPhone set to Arabic types
/// those on its number pad, and the API, the WhatsApp code and the courier all want the digits the website uses.
class LatinDigits extends TextInputFormatter {
  const LatinDigits();

  static String convert(String text) =>
      text.replaceAllMapped(RegExp('[٠-٩۰-۹]'), (m) => '${m[0]!.codeUnitAt(0) & 0xF}');

  /// A typed amount: "75.5", "٧٥٫٥" (the Arabic decimal sign), "75,5" or "1,000". A comma before the last one or two
  /// digits is the decimal point, any other comma groups thousands. Null when it can't be read.
  static num? amount(String text) {
    var s = convert(text).trim().replaceAll('٫', '.').replaceAll(RegExp('[٬\\s]'), '');
    s = RegExp(r',\d{1,2}$').hasMatch(s) && !s.contains('.')
        ? s.replaceFirst(RegExp(r',(?=\d{1,2}$)'), '.').replaceAll(',', '')
        : s.replaceAll(',', '');
    return RegExp(r'^\d+(\.\d+)?$').hasMatch(s) ? num.parse(s) : null;
  }

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) =>
      newValue.copyWith(text: convert(newValue.text)); // one character for one: the cursor stays where it was
}
