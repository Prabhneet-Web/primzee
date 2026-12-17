/// The API's error, `{"error": {"code", "message", "field_messages"}}`. Its message is already plain and in the
/// shopper's language, so screens show it as it is.
class ApiError implements Exception {
  const ApiError(this.status, this.code, this.message, [this.fields = const {}]);

  factory ApiError.from(int status, Object? body) {
    final error = body is Map && body['error'] is Map ? body['error'] as Map : const {};
    final fields = error['field_messages'] is Map ? error['field_messages'] as Map : const {};
    return ApiError(
      status,
      '${error['code'] ?? 'http_$status'}',
      '${error['message'] ?? ''}',
      fields.map((k, v) => MapEntry('$k', '$v')),
    );
  }

  final int status;
  final String code;
  final String message;
  final Map<String, String> fields;

  @override
  String toString() => 'ApiError($status $code: $message)';
}
