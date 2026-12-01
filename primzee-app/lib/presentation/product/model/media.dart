class Media {
  Media.fromJson(Map<String, dynamic> j)
    : url = j['media_url'] as String,
      role = '${j['media_role'] ?? ''}',
      alt = '${j['alt_text'] ?? ''}',
      variantCode = j['variant_code'] as String?;

  final String url, role, alt;
  final String? variantCode;
}
