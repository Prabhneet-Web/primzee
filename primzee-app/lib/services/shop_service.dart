import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/presentation/shop/model/shop_category.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';

/// The catalogue every screen shares: what the shop sells now (the categories switched on in Admin, every product in
/// them, bestsellers first) and the lens filter options staff set, plus the shopper's own picks kept on the phone as
/// the website keeps them in the browser: saved items, the two styles being compared and the last products opened.
class ShopService extends GetxService {
  static ShopService get to => Get.find();

  /// Lenses: always on (the website's CATEGORY). [filters] are theirs.
  static const category = 'coloured-lenses';

  final _box = GetStorage();
  final categories = <ShopCategory>[].obs;
  final products = <Product>[].obs;
  final filters = <Filter>[].obs;
  final loading = true.obs;

  /// The categories whose lists show their second photo (the shop's switch), for this visit.
  final turned = <String>{}.obs;

  /// The cheapest and dearest price in the catalogue, rounded to 5, for the price filter.
  var priceMin = 0, priceMax = 0;
  final failed = false.obs;
  late final wish = _stored('wish');
  late final compare = _stored('compare');
  late final recent = _stored('recent');

  RxList<String> _stored(String key) => List<String>.from(_box.read<List>(key) ?? const []).obs;

  Future<ShopService> init() async {
    for (final (key, list) in [('wish', wish), ('compare', compare), ('recent', recent)]) {
      ever(list, (value) => _box.write(key, value.toList()));
    }
    // Names, labels and prices arrive in the shopper's language.
    ever(WordsService.to.locale, (_) => load());
    // Signed in: the phone's saved shades join the account's (as the website merges the browser's).
    // Signed out (or the account deleted): the phone forgets her saved shades, so the next account never gets them.
    ever(AuthService.to.me, (me) {
      if (me != null) return unawaited(_sync());
      _synced = false;
      wish.clear();
    });
    if (AuthService.to.signedIn) unawaited(_sync());
    unawaited(load());
    // Opened offline, or back after a while: staff may have switched a category on or off since.
    AppLifecycleListener(
      onResume: () => products.isEmpty || DateTime.now().difference(_loadedAt) > const Duration(minutes: 5)
          ? unawaited(load())
          : null,
    );
    return this;
  }

  var _loadedAt = DateTime(0);

  /// Lens products only, for what shows shades (the hero, colour families, the ticker).
  Iterable<Product> get lenses => products.where((p) => p.isLenses);

  /// The shop sells more than Lenses: categories show in the shop, the home and the menu (the website's getShelves).
  bool get several => categories.length > 1;

  ShopCategory? categoryOf(String slug) => categories.where((c) => c.slug == slug).firstOrNull;

  Future<void> load() async {
    loading.value = true;
    failed.value = false;
    try {
      final api = ApiService.to;
      // No category: every one the shop sells now. ponytail: one page of 100, more when the catalogue passes it.
      final [list, options, shelves] = await Future.wait([
        api.get('/api/v1/store/products', query: {'sort': 'bestselling', 'page_size': '100'}),
        api.get('/api/v1/store/filters', query: {'category': category}),
        api.get('/api/v1/store/categories').catchError((_) => null), // unanswered: the ones known stay
      ]);
      if (shelves is List) {
        categories.value = [for (final c in shelves) ShopCategory.fromJson(c as Map<String, dynamic>)];
      }
      products.value = [for (final p in (list as Map)['results'] as List) ?Product.sellable(p as Map<String, dynamic>)];
      _loadedAt = DateTime.now();
      priceMin = (num.parse('${(options as Map)['price_min'] ?? 0}') / 5).floor() * 5;
      priceMax = (num.parse('${options['price_max'] ?? 0}') / 5).ceil() * 5;
      filters.value = [for (final f in options['attributes'] as List) Filter.fromJson(f as Map<String, dynamic>)];
    } catch (_) {
      failed.value = products.isEmpty;
    }
    loading.value = false;
  }

  List<FilterOption> options(String code) => filters.where((f) => f.code == code).firstOrNull?.options ?? const [];
  Product? bySlug(String slug) => products.where((p) => p.slug == slug).firstOrNull;

  /// Somebody wearing one of [list], in its own order, a frame staff marked as for women before the others; with a
  /// [code], one whose detail has that [value] (a round frame, a blue lens). The website's wornIn.
  String? worn(Iterable<Product> list, [String? code, String? value]) {
    final people = [
      for (final p in list)
        for (final v in p.variants)
          if (code == null || (v.attr(code) ?? p.attr(code))?.value == value)
            for (final m in p.media)
              if (m.role == 'model' && (m.variantCode ?? v.code) == v.code)
                (url: m.url, first: p.attr('frame_for')?.value == 'women'),
    ];
    return (people.where((m) => m.first).firstOrNull ?? people.firstOrNull)?.url;
  }

  bool wished(String variantCode) => wish.contains(variantCode);

  bool _synced = false;

  Future<void> _sync() async {
    if (_synced) return;
    try {
      final saved = await ApiService.to.post('/api/v1/store/wishlist', {'variant_codes': wish.toList()}) as Map;
      wish.value = [for (final c in saved['variant_codes'] as List? ?? const []) '$c'];
      _synced = true;
    } catch (_) {
      // Next sign-in or app start tries again; the phone's list stays meanwhile.
    }
  }

  void toggleWish(String variantCode) {
    final had = wish.remove(variantCode);
    if (!had) wish.add(variantCode);
    showToast(t(had ? 'toast.removed' : 'toast.saved'));
    if (AuthService.to.signedIn) {
      unawaited(
        (had
                ? ApiService.to.delete('/api/v1/store/wishlist/$variantCode')
                : ApiService.to.post('/api/v1/store/wishlist', {
                    'variant_codes': [variantCode],
                  }))
            .then<void>((_) {}, onError: (_) {}),
      );
    }
  }

  void toggleCompare(String slug) {
    if (compare.remove(slug)) return;
    if (compare.length >= 2) return showToast(t('compare.limit'), error: true);
    // Two of a kind, as the website: lenses beside frames have nothing to line up.
    String kind(String s) => bySlug(s)?.kind ?? 'lenses';
    if (compare.any((s) => kind(s) != kind(slug))) return showToast(t('compare.sameKind'), error: true);
    compare.add(slug);
  }

  void viewed(String slug) {
    if (recent.firstOrNull == slug) return;
    recent.value = [slug, ...recent.where((s) => s != slug)].take(12).toList();
  }
}
