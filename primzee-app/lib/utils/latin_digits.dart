import 'package:flutter/services.dart';

/// Arabic-Indic (٠–٩) and Persian (۰–۹) digits become 0–9 as they're typed or pasted. An iPhone set to Arabic types
/// those on its number pad, and the API, the WhatsApp code and the courier all want the digits the website uses.
class LatinDigits extends TextInputFormatter {
  const LatinDigits();

  static String convert(String text) =>
      text.replaceAllMapped(RegExp('[٠-٩۰-۹]'), (m) => '${m[0]!.codeUnitAt(0) & 0xF}');

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) =>
      newValue.copyWith(text: convert(newValue.text)); // one character for one: the cursor stays where it was
}
