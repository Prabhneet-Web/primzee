import 'dart:async';
import 'dart:convert';
import 'dart:ui' show Locale;

import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';
import 'package:intl/intl.dart' show Intl;

import 'package:primzee/services/api_service.dart';

/// Every word the app shows, in English or Arabic. The shop's own wording (`make words` copies primzee-web's
/// en.json / ar.json) plus a few app-only words, with the edits staff make in Admin › Site text laid on top, so one
/// edit changes the website and the app together. The last edits are kept for opening offline.
class WordsService extends GetxService {
  static WordsService get to => Get.find();

  final _box = GetStorage();
  final locale = const Locale('en').obs;
  Map<String, String> _english = {};
  Map<String, String> _words = {};
  Map<String, String> _bundledNow = {};

  bool get isArabic => locale.value.languageCode == 'ar';

  Future<WordsService> init() async {
    final saved = _box.read<String>('language');
    await use(saved ?? (Get.deviceLocale?.languageCode == 'ar' ? 'ar' : 'en'));
    return this;
  }

  /// Switches the whole app's language (and the API's answers) at once.
  Future<void> use(String language) async {
    if (_english.isEmpty) _english = await _bundled('en');
    final bundled = _bundledNow = language == 'en' ? _english : await _bundled(language);
    _words = applyEdits(bundled, Map<String, String>.from(_box.read<Map>('edits_$language') ?? const {}));
    ApiService.to.language = language;
    locale.value = Locale(language);
    // A running app redraws every screen in the new language (and direction), not only the ones listening.
    if (Get.context != null) unawaited(Get.updateLocale(locale.value));
    await _box.write('language', language);
    unawaited(_fetchEdits(language, bundled));
  }

  /// Staff's latest Site text edits in an app that stayed open (ConfigService.catchUp redraws the screens).
  Future<void> refreshEdits() => _fetchEdits(locale.value.languageCode, _bundledNow);

  Future<void> _fetchEdits(String language, Map<String, String> bundled) async {
    try {
      final data = await ApiService.to.get('/api/v1/store/site-text');
      final edits = Map<String, String>.from((data as Map)['texts'] as Map);
      await _box.write('edits_$language', edits);
      if (locale.value.languageCode == language) _words = applyEdits(bundled, edits);
    } catch (_) {
      // Offline or the API is down: the last edits (or the built-in words) stay.
    }
  }

  Future<Map<String, String>> _bundled(String language) async {
    final shop = jsonDecode(await rootBundle.loadString('assets/words/$language.json')) as Map<String, dynamic>;
    final app = jsonDecode(await rootBundle.loadString('assets/words/app_$language.json')) as Map<String, dynamic>;
    return {
      ...flatten(shop),
      ...flatten({'app': app}),
    };
  }

  /// The words for `key` ("account.signInTitle"), English when Arabic lacks it, the key itself when neither has it.
  String t(String key, [Map<String, Object> vars = const {}]) => fill(_words[key] ?? _english[key] ?? key, vars);
}

/// Shorthand used by every screen.
String t(String key, [Map<String, Object> vars = const {}]) => WordsService.to.t(key, vars);

/// "45 styles": the words for a number, in the form it takes, as the website's plural(). Arabic has its own for 1, 2,
/// 3 to 10 and 11 to 99.
String plural(String key, int n) {
  final form = Intl.pluralLogic(
    n,
    locale: WordsService.to.locale.value.languageCode,
    one: 'one',
    two: 'two',
    few: 'few',
    many: 'many',
    other: 'other',
  );
  final words = t('$key.$form', {'n': n});
  return words == '$key.$form' ? t('$key.other', {'n': n}) : words;
}

/// `{"a": {"b": "x"}}` → `{"a.b": "x"}`: the dotted keys Admin › Site text uses. Only words; lists are skipped.
Map<String, String> flatten(Map<String, dynamic> tree, [String prefix = '']) => {
  for (final entry in tree.entries)
    if (entry.value is Map)
      ...flatten(Map<String, dynamic>.from(entry.value as Map), '$prefix${entry.key}.')
    else if (entry.value is String)
      '$prefix${entry.key}': entry.value as String,
};

/// "Only {n} left" + {n: 2} → "Only 2 left". A placeholder with no value stays as it is, as on the web.
String fill(String template, Map<String, Object> vars) =>
    template.replaceAllMapped(RegExp(r'\{(\w+)\}'), (m) => '${vars[m[1]] ?? m[0]}');

/// Staff edits change existing words only, so an edit can't add a key no screen reads (as the web's withEdits).
Map<String, String> applyEdits(Map<String, String> base, Map<String, String> edits) => {
  ...base,
  for (final e in edits.entries)
    if (base.containsKey(e.key)) e.key: e.value,
};
