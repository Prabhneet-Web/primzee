class Media {
  Media.fromJson(Map<String, dynamic> j)
    : url = j['media_url'] as String,
      role = '${j['media_role'] ?? ''}',
      alt = '${j['alt_text'] ?? ''}',
      variantCode = j['variant_code'] as String?,
      darkEyes = j['dark_eyes'] == true;

  final String url, role, alt;
  final bool darkEyes; // shot on dark brown eyes: the gallery says so
  final String? variantCode;

  /// Somebody wearing it, not the product alone.
  bool get worn => role == 'model' || role == 'eye_closeup';
}
