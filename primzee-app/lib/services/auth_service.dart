import 'dart:async';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';

import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';

/// The shopper's sign-in: a WhatsApp code, Google or Apple. The tokens live in the phone's Keychain/Keystore, never
/// in plain storage. The API rotates the refresh token and treats a replayed one as theft, so only one renewal runs
/// at a time.
class AuthService extends GetxService {
  static AuthService get to => Get.find();

  final _vault = const FlutterSecureStorage();

  /// The shopper (`/store/me`): name, phone and whether it is verified, email, language, ways to sign in.
  final me = Rxn<Map<String, dynamic>>();
  String? _refresh;
  Future<bool>? _renewing;

  bool get signedIn => me.value != null;

  Future<AuthService> init() async {
    // iOS keeps the Keychain after the app is deleted, but this app's storage goes with it: a fresh install starts
    // signed out, so a phone passed on after deleting the app doesn't open on her wallet (R4-A-12).
    final box = GetStorage();
    if (box.read<bool>('installed') != true) {
      await _vault.deleteAll();
      await box.write('installed', true);
    }
    final api = ApiService.to;
    api.access = await _vault.read(key: 'access');
    _refresh = await _vault.read(key: 'refresh');
    api.renew = renew;
    if (_refresh != null) unawaited(loadMe());
    return this;
  }

  Future<void> loadMe() async {
    try {
      me.value = Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/me') as Map);
    } on ApiError catch (e) {
      if (e.status == 401) await _forget();
    } catch (_) {
      // Offline: stay signed in, the details come next time.
    }
  }

  Future<bool> renew() => _renewing ??= _renew().whenComplete(() => _renewing = null);

  Future<bool> _renew() async {
    if (_refresh == null) return false;
    try {
      await _keep(await ApiService.to.post('/api/v1/auth/token/refresh', {'refresh': _refresh}));
      return true;
    } on ApiError catch (e) {
      // Refused (expired, replayed, account gone): signed out on this phone. The API busy or down (429, 5xx) is not
      // a refusal: stay signed in and try again later, as offline.
      if (e.status < 500 && e.status != 429) await _forget();
      return false;
    } catch (_) {
      return false; // offline: try again later
    }
  }

  /// Sends a 6-digit code to the number by WhatsApp.
  Future<void> requestCode(String phone) => ApiService.to.post('/api/v1/auth/otp/request', {'phone_number': phone});

  /// Signs in with the code; a guest's bag carries over to the account.
  Future<void> verifyCode(String phone, String code) async {
    await _keep(await ApiService.to.post('/api/v1/auth/otp/verify', {'phone_number': phone, 'code': code}));
    await loadMe();
  }

  /// Google or Apple: the provider's ID token (and the nonce it was made with) for the API to check.
  Future<void> social(String provider, String idToken, {String? nonce, String first = '', String last = ''}) async {
    await _keep(
      await ApiService.to.post('/api/v1/auth/social', {
        'provider': provider,
        'id_token': idToken,
        'nonce': ?nonce,
        'first_name': first,
        'last_name': last,
      }),
    );
    await loadMe();
  }

  Future<void> signOut({bool everywhere = false}) async {
    try {
      await ApiService.to.post(everywhere ? '/api/v1/auth/logout-all' : '/api/v1/auth/logout', {'refresh': _refresh});
    } catch (_) {
      // Signed out on this phone whatever the API says.
    }
    await _forget();
  }

  Future<void> _keep(Object? session) async {
    final s = session as Map;
    ApiService.to.access = '${s['access']}';
    _refresh = '${s['refresh']}';
    await _vault.write(key: 'access', value: ApiService.to.access);
    await _vault.write(key: 'refresh', value: _refresh);
  }

  Future<void> _forget() async {
    ApiService.to.access = null;
    _refresh = null;
    me.value = null;
    await _vault.deleteAll();
  }
}
