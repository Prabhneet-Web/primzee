import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get_storage/get_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'package:primzee/main.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/shop_service.dart';

/// A fake PRIMZEE API: `routes` maps a path to the JSON it answers; anything else is a 404 in the API's own shape.
/// Records every request so tests can read the headers sent. `slow` delays each change (not reads), as a phone's
/// network would.
MockClient fakeApi(Map<String, Object> routes, [List<http.Request>? seen, Duration? slow]) => MockClient((req) async {
  seen?.add(req);
  if (slow != null && req.method != 'GET') await Future<void>.delayed(slow);
  final body = routes[req.url.path];
  if (body == null) {
    return http.Response(
      jsonEncode({
        'error': {'code': 'not_found', 'message': 'Not found.'},
      }),
      404,
    );
  }
  return http.Response.bytes(utf8.encode(jsonEncode(body)), 200, headers: {'content-type': 'application/json'});
});

/// What the plugins answer in tests: app version 1.0.0, and a fresh folder for GetStorage.
void fakePlatform({String version = '1.0.0'}) {
  TestWidgetsFlutterBinding.ensureInitialized();
  PackageInfo.setMockInitialValues(
    appName: 'PRIMZEE',
    packageName: 'com.primzee.app',
    version: version,
    buildNumber: '1',
    buildSignature: '',
  );
  FlutterSecureStorage.setMockInitialValues({}); // signed out
  final folder = Directory.systemTemp.createTempSync('primzee_test').path;
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
    const MethodChannel('plugins.flutter.io/path_provider'),
    (call) async => folder,
  );
}

/// Each test starts from an empty phone: no saved language, config or edits.
Future<void> boot(
  WidgetTester tester,
  Map<String, Object> routes, [
  List<http.Request>? seen,
  http.Client? client,
  bool freshInstall = false,
]) async {
  await tester.runAsync(() async {
    await GetStorage.init();
    await GetStorage().erase();
    // The app has been opened before (its sign-in is kept); a fresh install starts signed out.
    if (!freshInstall) await GetStorage().write('installed', true);
    await start(api: ApiService(client ?? fakeApi(routes, seen)));
    await ShopService.to.load(); // the catalogue in place before the first frame, so spinners settle
  });
  await tester.pumpWidget(const PrimzeeApp());
  await tester.pumpAndSettle();
}

Map<String, Object> shop({String minimum = '1.0.0'}) => {
  '/api/v1/store/app-config': {
    'min_app_versions': {'ios': minimum, 'android': minimum},
  },
  '/api/v1/store/site-text': {'texts': <String, String>{}},
};
