import 'dart:io';

import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';

/// The shop's settings staff control in Admin (`/store/app-config`): home sections, delivery and payment options,
/// sign-in methods, the oldest app version still allowed. The last copy is kept so the app opens offline.
class ConfigService extends GetxService {
  static ConfigService get to => Get.find();

  final _box = GetStorage();
  final config = <String, dynamic>{}.obs;

  /// This build is older than Admin allows: the app opens on the Update screen.
  bool updateRequired = false;

  Future<ConfigService> init() async {
    config.value = Map<String, dynamic>.from(_box.read<Map>('config') ?? const {});
    await refresh();
    ever(WordsService.to.locale, (_) => refresh());
    final info = await PackageInfo.fromPlatform();
    final minimum = (config['min_app_versions'] as Map?)?[Platform.isIOS ? 'ios' : 'android'];
    updateRequired = isOlder(info.version, '${minimum ?? ''}');
    return this;
  }

  /// Fetched again when the language changes: names and words in it are in the shopper's language.
  Future<void> refresh() async {
    try {
      final fresh = Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/app-config') as Map);
      config.value = fresh;
      await _box.write('config', fresh);
    } catch (_) {
      // Offline or the API is down: the last copy stays.
    }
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
