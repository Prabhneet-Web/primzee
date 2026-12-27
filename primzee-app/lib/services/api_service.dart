import 'dart:convert';
import 'dart:io';

import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';
import 'package:http/http.dart' as http;
import 'package:package_info_plus/package_info_plus.dart';

import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_log.dart';

/// One way to the PRIMZEE API (`/api/v1`), for every screen. Every call says who is asking (`X-Client`, so orders
/// count as the app in Admin › Analytics) and in which language, carries the guest bag's token and the shopper's
/// sign-in, and renews an expired sign-in once before giving up.
class ApiService extends GetxService {
  ApiService([http.Client? client]) : _client = client ?? http.Client();

  static ApiService get to => Get.find();

  /// Set per build: `--dart-define=API_URL=https://api.primzee.com`. The default is the API on this Mac.
  static const base = String.fromEnvironment('API_URL', defaultValue: 'http://localhost:8000');

  /// The website's address, per build: `--dart-define=SITE_URL=https://primzee.com`. Payments come back to it, shared
  /// links open it, and it makes the pictures small (NetImage).
  static const site = String.fromEnvironment('SITE_URL', defaultValue: 'http://localhost:3000');

  final http.Client _client;
  final _box = GetStorage();
  String _clientName = 'primzee-app';

  /// "en" or "ar"; WordsService keeps it in step with the app's language.
  String language = 'en';

  /// The signed-in shopper's access token, and how to get a fresh one when it runs out (both set by AuthService).
  String? access;
  Future<bool> Function()? renew;

  /// A guest's bag: the API hands out the token, the app keeps it and sends it back. Safe to lose.
  String? get cartToken => _box.read<String>('cart_token');
  set cartToken(String? token) => token == null ? _box.remove('cart_token') : _box.write('cart_token', token);

  /// A development API hands out picture links on "localhost", which a real phone can't reach: they go to the
  /// API's own address instead. Live links are never on localhost, so they pass unchanged.
  static String reachable(String url) {
    final link = Uri.tryParse(url), api = Uri.parse(base);
    if (link == null || !{'localhost', '127.0.0.1'}.contains(link.host) || link.host == api.host) return url;
    return link.replace(host: api.host).toString();
  }

  Future<ApiService> init() async {
    final info = await PackageInfo.fromPlatform();
    _clientName = 'primzee-app/${info.version} (${Platform.isIOS ? 'ios' : 'android'})';
    return this;
  }

  Map<String, String> _headers(Map<String, String>? extra) => {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'Accept-Language': language,
    'X-Client': _clientName,
    'X-Cart-Token': ?cartToken,
    if (access case final token?) 'Authorization': 'Bearer $token',
    ...?extra,
  };

  /// How long a call may take before it gives up (tests shorten it).
  Duration timeout = const Duration(seconds: 30);

  Uri _uri(String path, Map<String, String>? query) => Uri.parse('$base$path').replace(queryParameters: query);

  Future<dynamic> get(String path, {Map<String, String>? query, Map<String, String>? headers}) =>
      _send(ApiOp.get, path, headers, (h) => _client.get(_uri(path, query), headers: h));

  /// A file the API makes (the wallet statement's CSV), as its bytes.
  Future<List<int>> file(String path) async =>
      await _send(ApiOp.get, path, null, (h) => _client.get(_uri(path, null), headers: h), raw: true) as List<int>;

  Future<dynamic> post(String path, [Object? body, Map<String, String>? headers]) =>
      _send(ApiOp.post, path, headers, (h) => _client.post(_uri(path, null), headers: h, body: jsonEncode(body ?? {})));

  Future<dynamic> patch(String path, Object body) =>
      _send(ApiOp.patch, path, null, (h) => _client.patch(_uri(path, null), headers: h, body: jsonEncode(body)));

  /// A file sent as a form (a prescription's photo, field `file`); the API reads what it is from its bytes.
  Future<dynamic> upload(String path, List<int> bytes, String filename) => _send(ApiOp.post, path, null, (h) async {
    final form = http.MultipartRequest('POST', _uri(path, null))
      ..headers.addAll(h..remove('Content-Type')) // the form sets its own, with the boundary
      ..files.add(http.MultipartFile.fromBytes('file', bytes, filename: filename));
    return http.Response.fromStream(await _client.send(form));
  });

  Future<dynamic> delete(String path) =>
      _send(ApiOp.delete, path, null, (h) => _client.delete(_uri(path, null), headers: h));

  Future<dynamic> _send(
    ApiOp op,
    String path,
    Map<String, String>? extra,
    Future<http.Response> Function(Map<String, String> headers) call, {
    bool raw = false,
  }) async {
    // A connection that stalls gives up, so no spinner turns forever; the screen offers Try again.
    Future<http.Response> ask() => logApi(op, path, () => call(_headers(extra)).timeout(timeout));
    var res = await ask();
    // Access tokens last 15 minutes: renew once (shared by every call waiting), then ask again.
    if (res.statusCode == 401 &&
        access != null &&
        !path.startsWith('/api/v1/auth/') &&
        await (renew?.call() ?? Future.value(false))) {
      res = await ask();
    }
    if (res.headers['x-cart-token'] case final token? when token.isNotEmpty) cartToken = token;
    if (raw && res.statusCode < 400) return res.bodyBytes;
    final data = res.bodyBytes.isEmpty ? null : jsonDecode(utf8.decode(res.bodyBytes));
    if (res.statusCode >= 400) throw ApiError.from(res.statusCode, data);
    return data;
  }
}
