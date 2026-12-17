import 'dart:async';
import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';

/// The shop's settings staff control in Admin (`/store/app-config`): home sections, delivery and payment options,
/// sign-in methods, the oldest app version still allowed. The last copy is kept so the app opens offline.
class ConfigService extends GetxService {
  static ConfigService get to => Get.find();

  final _box = GetStorage();
  final config = <String, dynamic>{}.obs;

  /// This build is older than Admin allows: the app opens on the Update screen.
  bool updateRequired = false;

  /// The first time the app opens: the slides staff set in Admin › Banners (App: welcome slides), with a picture.
  List<ShopBanner> welcome = const [];

  /// How messages reach shoppers ("email", "whatsapp"): empty until staff connect one, and then nothing on screen
  /// promises a message (as the website).
  List get channels => config['message_channels'] as List? ?? const [];

  String _version = '';
  DateTime _fetchedAt = DateTime(2000);
  AppLifecycleListener? _lifecycle;

  Future<ConfigService> init() async {
    config.value = Map<String, dynamic>.from(_box.read<Map>('config') ?? const {});
    _version = (await PackageInfo.fromPlatform()).version;
    // A slow or stalled API never holds the launch screen: after 4 s the app opens on the last copy, and the answer
    // is applied when it lands (the Update screen included).
    final fresh = Future.wait([refresh(), _firstOpen()]);
    var slow = false;
    await fresh.timeout(
      const Duration(seconds: 4),
      onTimeout: () {
        slow = true;
        return const [];
      },
    );
    updateRequired = _tooOld;
    if (slow) unawaited(fresh.then((_) => _apply()));
    ever(WordsService.to.locale, (_) => refresh());
    _lifecycle = AppLifecycleListener(onResume: () => unawaited(catchUp()));
    return this;
  }

  @override
  void onClose() {
    _lifecycle?.dispose();
    super.onClose();
  }

  bool get _tooOld =>
      isOlder(_version, '${(config['min_app_versions'] as Map?)?[Platform.isIOS ? 'ios' : 'android'] ?? ''}');

  Future<void> _firstOpen() async {
    if (_box.read<bool>('welcomed') ?? false) return;
    try {
      final list = await ApiService.to.get('/api/v1/store/banners', query: {'placement': 'app_welcome'}) as List;
      welcome = [for (final b in list) ShopBanner.fromJson(b as Map<String, dynamic>)]
          .where((b) => b.phoneImage.isNotEmpty)
          .toList();
      // None set in Admin: this phone has had its first open (slides added later are for new installs).
      if (welcome.isEmpty) await _box.write('welcomed', true);
    } catch (_) {
      // No connection on the very first open: it asks again next time.
    }
  }

  /// Fetched again when the language changes: names and words in it are in the shopper's language.
  Future<void> refresh() async {
    try {
      final fresh = Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/app-config') as Map);
      config.value = fresh;
      _fetchedAt = DateTime.now();
      await _box.write('config', fresh);
    } catch (_) {
      // Offline or the API is down: the last copy stays.
    }
  }

  /// Admin's latest settings and Site text in an app that stayed open: on coming back to it (at most once a minute)
  /// and on Home's pull to refresh (`force`). Every screen redraws with them, so the product page and checkout never
  /// disagree; a build below the minimum version goes to the Update screen, and out again once staff lower it.
  Future<void> catchUp({bool force = false}) async {
    if (!force && DateTime.now().difference(_fetchedAt) < const Duration(minutes: 1)) return;
    await Future.wait([refresh(), WordsService.to.refreshEdits()]);
    _apply();
  }

  void _apply() {
    if (_tooOld != updateRequired) {
      updateRequired = _tooOld;
      unawaited(Get.offAllNamed(updateRequired ? AppRoutes.update : AppRoutes.home));
    }
    unawaited(Get.forceAppUpdate()); // not awaited: it waits for the redraw (as Get.updateLocale)
  }
}

/// "1.2.0" against "1.10.0": true when `version` comes before `minimum`. An empty or unreadable minimum never blocks.
bool isOlder(String version, String minimum) {
  List<int> parts(String v) => v.split('.').map((p) => int.tryParse(p) ?? 0).toList();
  final a = parts(version), b = parts(minimum);
  if (minimum.trim().isEmpty) return false;
  for (var i = 0; i < 3; i++) {
    final x = i < a.length ? a[i] : 0, y = i < b.length ? b[i] : 0;
    if (x != y) return x < y;
  }
  return false;
}
