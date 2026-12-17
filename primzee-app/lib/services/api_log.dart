import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

/// What the call does to the API, so a log line reads at a glance (as Rent Waala's api_log).
enum ApiOp { get, post, put, patch, delete }

/// Wraps an API call so debug builds print what was called, when, how long it took and what came back. In release
/// [kDebugMode] is false and this is a straight pass-through: no timing, no string building, no log line.
///
/// Usage: `logApi(ApiOp.get, '/api/v1/store/app-config', () => client.get(uri))`
Future<http.Response> logApi(ApiOp op, String name, Future<http.Response> Function() call) async {
  if (!kDebugMode) return call();

  final verb = op.name.toUpperCase().padRight(6);
  final started = DateTime.now();
  debugPrint('================[api] → $verb $name  ${_clock(started)}================');
  try {
    final res = await call();
    debugPrint(
      '================[api] ← $verb $name  ${_elapsed(started)}  HTTP ${res.statusCode}  '
      '${res.bodyBytes.length} bytes================',
    );
    return res;
  } catch (e) {
    // Logged, not swallowed: callers still see the failure.
    debugPrint('================[api] ✗ $verb $name  ${_elapsed(started)}  $e================');
    rethrow;
  }
}

String _clock(DateTime t) =>
    '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}:'
    '${t.second.toString().padLeft(2, '0')}.${t.millisecond.toString().padLeft(3, '0')}';

String _elapsed(DateTime from) => '${DateTime.now().difference(from).inMilliseconds}ms';
