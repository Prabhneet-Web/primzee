/// "5555 1234" → "+97455551234": Qatar numbers can be typed without the country code; others start with + or 00.
String e164(String typed) {
  final digits = typed.replaceAll(RegExp(r'[^\d+]'), '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return '+${digits.substring(2)}';
  if (digits.length == 8) return '+974$digits';
  return digits.isEmpty ? '' : '+$digits';
}

/// A plausible international mobile number, so "1234" is caught while typing, not after the whole form.
bool validPhone(String typed) => RegExp(r'^\+\d{8,15}$').hasMatch(e164(typed));

/// A phone number shown inside other words: kept left to right, so in Arabic "+97455512345" never reads
/// "97455512345+" (Unicode left-to-right isolate).
String ltrNumber(String number) => number.isEmpty ? number : '\u2066$number\u2069';
