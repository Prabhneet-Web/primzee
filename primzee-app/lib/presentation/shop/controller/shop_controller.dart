import 'dart:async';
import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/shop/model/category_filters.dart';
import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/presentation/shop/model/shop_category.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/events.dart' as events;
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';

/// A shop page, as the website's /shop/…: every shade (the Shop tab) or one facet: a colour family, a wear,
/// "bestsellers" or "offers", and once the shop sells more than Lenses another category ("glasses") and a choice in
/// its first filter row ("glasses/round"); a view looks through every category then ("bestsellers/glasses": one).
/// Filters, search and sort reload the results as they change.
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

  /// A category this page shows besides Lenses (or the one a view looks through, Lenses too); null: Lenses, or
  /// everything in a view or a search once the shop sells several.
  final category = RxnString();

  /// The choices in another category's filters, by attribute code (Lenses keep theirs above).
  final picks = <String, String>{}.obs;

  /// Another category's filters from Admin (its first row and the Filters sheet), and its price range.
  final filters = <Filter>[].obs;
  int priceMin = 0, priceMax = 0;

  /// The page asks for a category the shop doesn't sell now: its message from the API (switched off in Admin), or
  /// '' for one it never had. The website's NotSold.
  final missing = RxnString();

  final results = <Product>[].obs;

  /// With a colour family chosen, each card starts on a shade of it, as the website's: a collection on the Blue page
  /// can have violet shades too, and showed its first one.
  Map<String, String> get shades => {
    if (family.value != null)
      for (final p in results)
        if (p.variants.where((v) => v.attr('color_family')?.value == family.value).firstOrNull case final v?)
          p.slug: v.code,
  };
  final count = 0.obs;
  final loading = true.obs;
  final failed = false.obs;
  final banner = Rxn<ShopBanner>();
  final search = TextEditingController();
  int _asked = 0;

  /// A lead choice from the address ("glasses/round"), applied once the category's filters arrive; it stays on
  /// Clear, as a colour family from the address does.
  String? _option, _fixed;
  String? _filtersOf = '-'; // the shelf whose filters are in place
  Worker? _recheck;

  /// "bestsellers" or "offers" when this page is one of the menu's views.
  String? get view => views.contains(facet?.split('/').first) ? facet!.split('/').first : null;

  /// A search on a page that isn't a view: once the shop sells several, it looks through everything (the website's
  /// search page) until a category is picked.
  bool get searching => view == null && query.value.trim().isNotEmpty;

  /// Where the results come from: this page's category, else Lenses; null (everything) for a view or a search once
  /// the shop sells several.
  String? get shelf => category.value ?? ((view != null || searching) && ShopService.to.several ? null : lenses);
  static const lenses = ShopService.category;
  bool get isLenses => shelf == lenses;

  /// The categories as pills, once there are several: a view or a search starts with "All" (null).
  List<ShopCategory?> get pills {
    final shop = ShopService.to;
    if (!shop.several) return const [];
    return [if (view != null || searching) null, ...shop.categories];
  }

  bool isPill(ShopCategory? c) =>
      category.value == c?.slug || (c?.slug == lenses && category.value == null && shelf == lenses);

  /// The first filter row of another category (frame shape, lash style).
  Filter? get lead => isLenses ? null : filters.where((f) => f.place == 'lead').firstOrNull;

  /// How many of the sheet's filters are on, for "Filters (n)".
  int get filtersOn => isLenses
      ? [wear.value, effect.value, power.value, maxPrice.value].nonNulls.length + (dark.value ? 1 : 0)
      : picks.keys.where((code) => code != lead?.code).length + (maxPrice.value == null ? 0 : 1);

  @override
  void onInit() {
    super.onInit();
    _open(facet?.split('/') ?? const []);
    if (view == 'bestsellers') sort.value = 'bestselling';
    power.value = inPower;
    everAll([family, wear, effect, power, dark, maxPrice, sort, category, picks], (_) => load());
    debounce(query, (_) => load(), time: const Duration(milliseconds: 400));
    ever(WordsService.to.locale, (_) => _refresh(names: true));
    _refresh();
  }

  /// What the address asks for, as the website's shelfOf: a view, a category, then one choice in its first row.
  void _open(List<String> parts) {
    final shop = ShopService.to, rest = [...parts];
    if (view != null) rest.removeAt(0);
    final named = rest.isEmpty ? null : shop.categoryOf(rest.first);
    if (named != null) {
      rest.removeAt(0);
      if (named.slug != lenses || view != null) category.value = named.slug;
    }
    if (rest.length > 1) return unawaited(_notSold(rest.first, then: rest[1]));
    final choice = rest.firstOrNull;
    if (choice == null) return;
    if (!isLenses) {
      _option = choice; // checked against the category's first row when its filters arrive
      return;
    }
    final known = shop.filters.isNotEmpty;
    if (shop.options('replacement_schedule').any((o) => o.value == choice)) {
      wear.value = choice;
    } else if (shop.options('color_family').any((o) => o.value == choice)) {
      family.value = choice;
    } else if (!known) {
      family.value = choice; // before the lens filters arrive, as it always was; checked again once they do
      _recheck = once(shop.filters, (_) {
        if (family.value != choice || shop.options('color_family').any((o) => o.value == choice)) return;
        family.value = null; // a category ("glasses") or nothing the shop sells
        _open(parts);
      });
    } else {
      unawaited(_notSold(choice, then: ''));
    }
  }

  /// Not a colour, wear or category the shop has now: switched off (the API says so, and the visit counts as
  /// demand in Admin › Categories), or never sold. [then]: the rest of the address ('' for none) when [slug] came
  /// from it as a category: one the shop does sell (its list was behind, as when switched on since) opens.
  Future<void> _notSold(String slug, {String? then}) async {
    missing.value = '';
    try {
      await CategoryFilters.fetch(slug);
      if (then == null) return;
      missing.value = null;
      unawaited(ShopService.to.load()); // its name and pill
      _option = then.isEmpty ? null : then;
      if (slug == lenses && view == null) return unawaited(load());
      category.value = slug; // loads the results, and its filters with the choice
    } on ApiError catch (e) {
      if (e.code != 'category_off') return;
      missing.value = e.message;
      unawaited(
        ApiService.to
            .post('/api/v1/store/events', {'event': 'category_off', 'category_slug': slug})
            .then<void>((_) {}, onError: (_) {}),
      );
    } catch (_) {
      // Offline: "not found" stays.
    }
  }

  @override
  void onClose() {
    _recheck?.dispose();
    search.dispose();
    super.onClose();
  }

  Future<void> _refresh({bool names = false}) async {
    if (names) _filtersOf = '-'; // option names in the new language
    load();
    final banners = await ShopBanner.fetch('category_top'); // Admin › Banners › "Shop: header"
    banner.value = banners.firstOrNull;
  }

  /// This shelf's filters and price range: Lenses keep the shop's own; another category its Admin filters; a view
  /// over everything only the price, across every category.
  Future<void> _filters() async {
    final shop = ShopService.to, slug = shelf;
    _filtersOf = slug;
    if (slug == lenses) {
      filters.clear();
      priceMin = shop.priceMin;
      priceMax = shop.priceMax;
      return;
    }
    try {
      final slugs = slug == null ? [for (final c in shop.categories) c.slug] : [slug];
      final found = await Future.wait(slugs.map(CategoryFilters.fetch));
      if (slug != shelf) return; // another category was picked meanwhile
      priceMin = found.map((f) => f.priceMin).fold(1 << 30, min);
      priceMax = found.map((f) => f.priceMax).fold(0, max);
      final own = slug == null ? <Filter>[] : found.first.attributes.where((f) => f.place.isNotEmpty).toList();
      if (_option case final option?) {
        _option = null;
        final first = own.where((f) => f.place == 'lead').firstOrNull;
        if (first != null && first.options.any((o) => o.value == option)) {
          _fixed = first.code;
          picks[first.code] = option; // loads the results
        } else {
          unawaited(_notSold(option));
        }
      }
      filters.value = own;
    } on ApiError catch (e) {
      _filtersOf = '-'; // tried again on the next load
      if (slug != null && e.code == 'category_off') missing.value = e.message;
    } catch (_) {
      _filtersOf = '-'; // offline: the results still list, without this category's filters, until the next load
    }
  }

  /// The shopper pressed Search: a search that found nothing is demand the shop missed (Analytics), as the website
  /// counts its search page. Typing alone counts nothing.
  Future<void> searched() async {
    await load();
    if (results.isEmpty && query.value.trim().isNotEmpty) events.count('search_empty');
  }

  Future<void> load() async {
    if (missing.value != null) return;
    final asked = ++_asked; // a newer search or filter wins over a slower older answer
    if (shelf != _filtersOf) unawaited(_filters());
    loading.value = true;
    failed.value = false;
    try {
      final lens = isLenses;
      final data = await ApiService.to.get(
        '/api/v1/store/products',
        query: {
          'category': ?shelf,
          'sort': sort.value,
          'page_size': '48', // ponytail: one page until the catalogue passes 48, as the website
          if (query.value.trim().isNotEmpty) 'q': query.value.trim(),
          if (maxPrice.value != null) 'price_max': '${maxPrice.value}',
          if (view == 'offers') 'on_sale': 'true',
          if (lens && family.value != null) 'attributes[color_family]': family.value!,
          if (lens && wear.value != null) 'attributes[replacement_schedule]': wear.value!,
          if (lens && effect.value != null) 'attributes[effect_intensity]': effect.value!,
          if (lens && dark.value) 'attributes[suits_dark_eyes]': 'true',
          if (lens && power.value != null) 'attributes[lens_power]': power.value!,
          if (!lens)
            for (final MapEntry(:key, :value) in picks.entries) 'attributes[$key]': value,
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

  /// Another category (a pill): sort carries over, and a search in a view or a search page; filters don't, as the
  /// website's links.
  void pickCategory(String? slug) {
    _resetFilters();
    if (view == null && !searching) {
      search.clear();
      query.value = '';
    }
    _fixed = null;
    // Lenses outside a view or a search is the page's own shelf (null); inside one, a pick like any other.
    category.value = slug == lenses && view == null && !searching ? null : slug;
  }

  void _resetFilters() {
    picks.clear();
    family.value = null;
    wear.value = null;
    effect.value = null;
    power.value = null;
    dark.value = false;
    maxPrice.value = null;
  }

  /// A choice in another category's filters, or none (tapping the chosen one again clears it).
  void pick(String code, String? value) =>
      value == null || picks[code] == value ? picks.remove(code) : picks[code] = value;

  /// Every filter, search and sort back to how the page opened.
  void clear() {
    search.clear();
    query.value = '';
    effect.value = null;
    power.value = null;
    dark.value = false;
    maxPrice.value = null;
    picks.removeWhere((code, _) => code != _fixed);
    if (facet == null || view != null) {
      family.value = null;
      wear.value = null;
    }
    sort.value = view == 'bestsellers' ? 'bestselling' : 'featured';
  }

  /// The choice in another category's first row, for the title and words.
  FilterOption? get _picked => lead?.options.where((o) => o.value == picks[lead!.code]).firstOrNull;

  /// The page's heading, as the website's shelfTitle: the view, the category (and its first-row choice), else the
  /// colour family or the wear; the Lenses category's name once there are several.
  String get title {
    final shop = ShopService.to;
    String? label(String code, String? value) => shop.options(code).where((o) => o.value == value).firstOrNull?.label;
    if (missing.value case final message?) return t(message.isEmpty ? 'notFound.eyebrow' : 'notSold.eyebrow');
    if (view == 'offers') return t('shop.offersTitle');
    if (view == 'bestsellers') return t('shop.bestTitle');
    final own = shop.categoryOf(shelf ?? '');
    if (!isLenses && own != null) {
      final option = _picked;
      return option == null ? own.name : t('shop.categoryOption', {'category': own.name, 'option': option.label});
    }
    if (searching && shelf == null) return t('shop.searchTitle');
    final familyName = label('color_family', family.value);
    if (familyName != null) return t('shop.familyShades', {'family': familyName});
    final wearName = label('replacement_schedule', wear.value);
    if (wearName != null) return t('shop.wearColours', {'wear': wearName});
    return shop.several && own != null ? own.name : t('shop.allShades');
  }

  /// The words under the heading: the view's, else the description staff wrote for the choice (colour, wear, frame
  /// shape) or, once there are several, the category.
  String get lede {
    final shop = ShopService.to, any = !isLenses;
    if (missing.value != null) return '';
    if (view == 'offers') return t(any ? 'shop.offersLedeAny' : 'shop.offersLede');
    if (view == 'bestsellers') return t(any ? 'shop.bestLedeAny' : 'shop.bestLede');
    String? about(String code, String? value) =>
        shop.options(code).where((o) => o.value == value).firstOrNull?.description;
    final own = shop.categoryOf(shelf ?? '')?.description;
    if (any) return _picked?.description ?? own ?? '';
    return about('color_family', family.value) ??
        about('replacement_schedule', wear.value) ??
        (shop.several ? own : null) ??
        '';
  }
}
