import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';

/// The catalogue every screen shares (all shades, bestsellers first, and the filter options staff set), plus the
/// shopper's own picks kept on the phone as the website keeps them in the browser: saved shades, the two styles
/// being compared and the last products opened.
class ShopService extends GetxService {
  static ShopService get to => Get.find();

  static const category = 'coloured-lenses'; // ponytail: one vertical at launch, as the website

  final _box = GetStorage();
  final products = <Product>[].obs;
  final filters = <Filter>[].obs;
  final loading = true.obs;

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
    AppLifecycleListener(onResume: () => products.isEmpty ? unawaited(load()) : null); // opened offline
    return this;
  }

  Future<void> load() async {
    loading.value = true;
    failed.value = false;
    try {
      final api = ApiService.to;
      final [list, options] = await Future.wait([
        api.get('/api/v1/store/products', query: {'category': category, 'sort': 'bestselling', 'page_size': '100'}),
        api.get('/api/v1/store/filters', query: {'category': category}),
      ]);
      products.value = [for (final p in (list as Map)['results'] as List) ?Product.sellable(p as Map<String, dynamic>)];
      priceMin = (num.parse('${(options as Map)['price_min'] ?? 0}') / 5).floor() * 5;
      priceMax = (num.parse('${options['price_max'] ?? 0}') / 5).ceil() * 5;
      filters.value = [for (final f in options['attributes'] as List) Filter.fromJson(f as Map<String, dynamic>)];
    } catch (_) {
      failed.value = products.isEmpty;
    }
    loading.value = false;
  }

  List<FilterOption> options(String code) => filters.where((f) => f.code == code).firstOrNull?.options ?? const [];
  String? filterName(String code) => filters.where((f) => f.code == code).firstOrNull?.name;
  Product? bySlug(String slug) => products.where((p) => p.slug == slug).firstOrNull;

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
    if (compare.length >= 2) return showToast(t('compare.limit'));
    compare.add(slug);
  }

  void viewed(String slug) {
    if (recent.firstOrNull == slug) return;
    recent.value = [slug, ...recent.where((s) => s != slug)].take(12).toList();
  }
}
