import 'dart:async';
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';

import 'harness.dart';

void main() {
  setUp(() async {
    fakePlatform();
    await GetStorage.init();
    await GetStorage().erase();
    await GetStorage().write('installed', true); // not a fresh install: a kept sign-in is read
  });

  test('every call says it is the app and asks in the shopper\'s language', () async {
    final seen = <http.Request>[];
    final api = await ApiService(
      fakeApi({
        '/api/v1/store/app-config': {'ok': true},
      }, seen),
    ).init();
    api.language = 'ar';
    expect(await api.get('/api/v1/store/app-config'), {'ok': true});
    expect(seen.single.headers['Accept-Language'], 'ar');
    expect(seen.single.headers['X-Client'], matches(RegExp(r'^primzee-app/1\.0\.0 \((ios|android)\)$')));
  });

  test('an API error keeps its code, its plain message and the field messages', () async {
    final api = await ApiService(fakeApi({})).init();
    await expectLater(
      api.get('/api/v1/store/nope'),
      throwsA(isA<ApiError>().having((e) => e.status, 'status', 404).having((e) => e.message, 'message', 'Not found.')),
    );
    final e = ApiError.from(400, {
      'error': {
        'code': 'validation_failed',
        'message': 'Check the highlighted fields.',
        'field_messages': {'phone_number': 'Enter a Qatar number.'},
      },
    });
    expect([e.code, e.fields['phone_number']], ['validation_failed', 'Enter a Qatar number.']);
  });

  test('a guest bag: the token the API hands out is kept and sent back', () async {
    final seen = <http.Request>[];
    final api = await ApiService(
      MockClient((req) async {
        seen.add(req);
        return http.Response('{}', 200, headers: {'x-cart-token': 'tok-1'});
      }),
    ).init();
    await api.get('/api/v1/store/cart');
    await api.get('/api/v1/store/cart');
    expect(seen.first.headers['X-Cart-Token'], isNull);
    expect(seen.last.headers['X-Cart-Token'], 'tok-1');
    expect(api.cartToken, 'tok-1');
  });

  test('an expired sign-in is renewed once, then the call is asked again with the new token', () async {
    final seen = <http.Request>[];
    var renewals = 0;
    final api = await ApiService(
      MockClient((req) async {
        seen.add(req);
        final fresh = req.headers['Authorization'] == 'Bearer new';
        return http.Response(
          jsonEncode(
            fresh
                ? {'ok': true}
                : {
                    'error': {'code': 'not_authenticated'},
                  },
          ),
          fresh ? 200 : 401,
        );
      }),
    ).init();
    api.access = 'old';
    api.renew = () async {
      renewals++;
      api.access = 'new';
      return true;
    };
    expect(await api.get('/api/v1/store/me'), {'ok': true});
    expect(renewals, 1);
    expect(seen.map((r) => r.headers['Authorization']), ['Bearer old', 'Bearer new']);
  });

  test('a call that never answers gives up, so no spinner turns forever', () async {
    final api = await ApiService(MockClient((_) => Completer<http.Response>().future)).init();
    api.timeout = const Duration(milliseconds: 50);
    await expectLater(api.get('/api/v1/store/cart'), throwsA(isA<TimeoutException>()));
  });

  test('a sign-in is kept when renewing meets a busy or down API, and dropped only when refused', () async {
    for (final (status, kept) in [(503, true), (429, true), (401, false)]) {
      FlutterSecureStorage.setMockInitialValues({'access': 'old', 'refresh': 'r1'});
      Get.put(
        await ApiService(
          MockClient(
            (req) async => req.url.path == '/api/v1/auth/token/refresh'
                ? http.Response(
                    jsonEncode({
                      'error': {'code': 'x', 'message': 'No.'},
                    }),
                    status,
                  )
                : http.Response(jsonEncode({'first_name': 'Sara'}), 200),
          ),
        ).init(),
      );
      final auth = await AuthService().init();
      expect(await auth.renew(), isFalse);
      expect(await const FlutterSecureStorage().read(key: 'refresh'), kept ? 'r1' : null, reason: '$status');
      Get.reset();
    }
  });
}
