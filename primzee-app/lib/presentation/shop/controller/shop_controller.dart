import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/events.dart' as events;
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';

/// A shop page: every shade (the Shop tab) or one facet, as the website's /shop/{facet}: a colour family, a wear,
/// "bestsellers" or "offers". Filters, search and sort reload the results as they change.
class ShopController extends GetxController {
  ShopController([this.facet, this.inPower]);

  static const tabTag = 'tab';
  static const views = ['bestsellers', 'offers'];

  final String? facet;

  /// Opened for one power ("shades in stock in −3.00", from a sold-out power on a product page).
  final String? inPower;

  final family = RxnString();
  final wear = RxnString();
  final effect = RxnString();
  final power = RxnString();
  final dark = false.obs;
  final maxPrice = RxnInt();
  final query = ''.obs;
  final sort = 'featured'.obs;

  final results = <Product>[].obs;
  final count = 0.obs;
  final loading = true.obs;
  final failed = false.obs;
  final banner = Rxn<ShopBanner>();
  final search = TextEditingController();
  int _asked = 0;

  /// "bestsellers" or "offers" when this page is one of the menu's views.
  String? get view => views.contains(facet) ? facet : null;

  /// How many of the sheet's filters are on, for "Filters (n)".
  int get filtersOn => [wear.value, effect.value, power.value, maxPrice.value].nonNulls.length + (dark.value ? 1 : 0);

  @override
  void onInit() {
    super.onInit();
    final wears = ShopService.to.options('replacement_schedule').map((o) => o.value);
    if (view == null && facet != null) {
      wears.contains(facet) ? wear.value = facet : family.value = facet;
    }
    if (view == 'bestsellers') sort.value = 'bestselling';
    power.value = inPower;
    everAll([family, wear, effect, power, dark, maxPrice, sort], (_) => load());
    debounce(query, (_) => load(), time: const Duration(milliseconds: 400));
    ever(WordsService.to.locale, (_) => _refresh());
    _refresh();
  }

  @override
  void onClose() {
    search.dispose();
    super.onClose();
  }

  Future<void> _refresh() async {
    load();
    final banners = await ShopBanner.fetch('category_top'); // Admin › Banners › "Shop: header"
    banner.value = banners.firstOrNull;
  }

  /// The shopper pressed Search: a search that found nothing is demand the shop missed (Analytics), as the website
  /// counts its search page. Typing alone counts nothing.
  Future<void> searched() async {
    await load();
    if (results.isEmpty && query.value.trim().isNotEmpty) events.count('search_empty');
  }

  Future<void> load() async {
    final asked = ++_asked; // a newer search or filter wins over a slower older answer
    loading.value = true;
    failed.value = false;
    try {
      final data = await ApiService.to.get(
        '/api/v1/store/products',
        query: {
          'category': ShopService.category,
          'sort': sort.value,
          'page_size': '48', // ponytail: one page until the catalogue passes 48, as the website
          if (query.value.trim().isNotEmpty) 'q': query.value.trim(),
          if (maxPrice.value != null) 'price_max': '${maxPrice.value}',
          if (view == 'offers') 'on_sale': 'true',
          if (family.value != null) 'attributes[color_family]': family.value!,
          if (wear.value != null) 'attributes[replacement_schedule]': wear.value!,
          if (effect.value != null) 'attributes[effect_intensity]': effect.value!,
          if (dark.value) 'attributes[suits_dark_eyes]': 'true',
          if (power.value != null) 'attributes[lens_power]': power.value!,
        },
      );
      if (asked != _asked) return;
      final rows = (data as Map)['results'] as List;
      results.value = [for (final p in rows) ?Product.sellable(p as Map<String, dynamic>)];
      // Less any left out for having no shade on sale, so "N styles" matches what shows.
      count.value = ((data['count'] as num?)?.toInt() ?? rows.length) - (rows.length - results.length);
    } catch (_) {
      if (asked == _asked) failed.value = true;
    }
    if (asked == _asked) loading.value = false;
  }

  /// Every filter, search and sort back to how the page opened.
  void clear() {
    search.clear();
    query.value = '';
    effect.value = null;
    power.value = null;
    dark.value = false;
    maxPrice.value = null;
    if (facet == null || view != null) {
      family.value = null;
      wear.value = null;
    }
    sort.value = view == 'bestsellers' ? 'bestselling' : 'featured';
  }

  /// The page's heading, as the website names it: the view, else the colour family, else the wear.
  String get title {
    final shop = ShopService.to;
    String? label(String code, String? value) => shop.options(code).where((o) => o.value == value).firstOrNull?.label;
    if (view == 'offers') return t('shop.offersTitle');
    if (view == 'bestsellers') return t('shop.bestTitle');
    final familyName = label('color_family', family.value);
    if (familyName != null) return t('shop.familyShades', {'family': familyName});
    final wearName = label('replacement_schedule', wear.value);
    if (wearName != null) return t('shop.wearColours', {'wear': wearName});
    return t('shop.allShades');
  }

  /// The words under the heading: the view's, else the description staff wrote for the colour or wear.
  String get lede {
    if (view == 'offers') return t('shop.offersLede');
    if (view == 'bestsellers') return t('shop.bestLede');
    final shop = ShopService.to;
    String? about(String code, String? value) =>
        shop.options(code).where((o) => o.value == value).firstOrNull?.description;
    return about('color_family', family.value) ?? about('replacement_schedule', wear.value) ?? '';
  }
}
