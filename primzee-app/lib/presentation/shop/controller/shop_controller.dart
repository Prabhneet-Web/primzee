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
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/rhythm.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/rich_words.dart';

/// A shop page, as the website's /shop/…: every shade (the Shop tab while only Lenses sell) or one facet: a colour
/// family, a wear, another category ("glasses") and a choice in its first filter row ("glasses/round"), or a view,
/// which looks through everything the shop sells: "bestsellers", "offers", "search" ("bestsellers/glasses": one
/// category of it). Filters, search and sort reload the results as they change.
class ShopController extends GetxController {
  ShopController([this.facet, this.inPower]);

  static const tabTag = 'tab';
  static const views = ['bestsellers', 'offers', 'search'];

  final String? facet;

  /// Opened for one power ("shades in stock in −3.00", from a sold-out power on a product page).
  final String? inPower;

  /// What's chosen in each filter, by attribute code.
  final picks = <String, String>{}.obs;
  final maxPrice = RxnInt();
  final query = ''.obs;
  final sort = 'featured'.obs;

  /// A category this page shows besides Lenses (or the one a view looks through, Lenses too); null: Lenses, or
  /// everything in a view once the shop sells several.
  final category = RxnString();

  /// Another category's filters from Admin, and the page's price range. (Lenses: ShopService has theirs.)
  final _filters = <Filter>[].obs;
  int priceMin = 0, priceMax = 0;

  /// The page asks for a category the shop doesn't sell now: its message from the API (switched off in Admin), or
  /// '' for one it never had. The website's NotSold.
  final missing = RxnString();

  final results = <Product>[].obs;
  final count = 0.obs;
  final loading = true.obs;
  final failed = false.obs;

  /// "Show more" is on its way.
  final adding = false.obs;
  final banner = Rxn<ShopBanner>();
  final search = TextEditingController();
  int _asked = 0;
  var _soon = false;

  /// The page's own scroll. [folded]: the band has gone up out of sight, at [fold].
  final page = ScrollController();
  final folded = false.obs;
  double fold = double.infinity;

  /// She has seen the Shop tab: its gazes stay open.
  bool looked = false;

  /// A lead choice from the address ("glasses/round"), applied once the category's filters arrive; it stays on
  /// Clear, as a colour family from the address does.
  String? _option, _fixed;
  String? _filtersOf = '-'; // the shelf whose filters are in place
  Worker? _recheck;

  /// "bestsellers", "offers" or "search" when this page is one of the views.
  String? get view => views.contains(facet?.split('/').first) ? facet!.split('/').first : null;
  bool get searching => view == 'search';

  /// Where the results come from: this page's category, else Lenses; null (everything) for a view once the shop sells
  /// several.
  String? get shelf => category.value ?? (view != null && ShopService.to.several ? null : lenses);
  static const lenses = ShopService.category;
  static const _family = 'color_family', _wear = 'replacement_schedule';
  bool get isLenses => shelf == lenses;

  /// The tabs of a view, once there are several categories: "All" (null) and each of them; of the offers, only those
  /// that have one.
  List<ShopCategory?> get tabs {
    final shop = ShopService.to;
    if (view == null || !shop.several) return const [];
    final some = shop.categories.where(
      (c) =>
          view != 'offers' ||
          c.slug == category.value ||
          shop.products.any((p) => p.kind == c.kind && p.compareAtFrom != null),
    );
    return some.length > 1 ? [null, ...some] : const [];
  }

  List<Filter> get filters => isLenses ? ShopService.to.filters : _filters;

  /// The filter most shoppers use (colour family, frame shape, lash style): the band shows it as round pictures. Under
  /// a view's categories there's no second row of pictures: it's in the Filters sheet there.
  Filter? get lead {
    if (view != null && ShopService.to.several) return null;
    return filters.where((f) => f.place == 'lead').firstOrNull ??
        (isLenses ? filters.where((f) => f.code == _family).firstOrNull : null);
  }

  /// The choice in [lead].
  FilterOption? get look => lead?.options.where((o) => o.value == picks[lead!.code]).firstOrNull;

  /// What's applied besides the band's pictures, each with what takes it off.
  List<({String label, VoidCallback remove})> get applied => [
    for (final f in filters)
      if (f.code != lead?.code)
        if (picks[f.code] case final value?) (label: f.labelOf(value), remove: () => picks.remove(f.code)),
    if (maxPrice.value case final max?)
      (label: t('shop.upTo', {'price': money(max)}), remove: () => maxPrice.value = null),
  ];

  /// With a colour family chosen, each card starts on a shade of it, as the website's: a collection on the Blue page
  /// can have violet shades too, and showed its first one.
  Map<String, String> get shades => {
    if (picks.isNotEmpty)
      for (final p in results)
        if (p.variants.where((v) => v.attributes.every((a) => (picks[a.code] ?? a.value) == a.value)).firstOrNull
            case final v?)
          p.slug: v.code,
  };

  /// The switch's two words, for a list of one kind of product that somebody wears: a mix has no one word for its
  /// second photos.
  List<String> get faces =>
      shelf == null || !results.any((p) => p.media.any((m) => m.role == 'model' || m.role == 'eye_closeup'))
      ? const []
      : isLenses
      ? [t('shop.showFace'), t('shop.showEye')]
      : [t('shop.showProduct'), t('shop.showOn')];
  bool get turned => faces.isNotEmpty && ShopService.to.turned.contains(shelf);
  void turn(bool on) => on ? ShopService.to.turned.add(shelf!) : ShopService.to.turned.remove(shelf);

  @override
  void onInit() {
    super.onInit();
    _open(facet?.split('/') ?? const []);
    if (view == 'bestsellers') sort.value = 'bestselling';
    if (inPower case final power?) picks['lens_power'] = power;
    everAll([picks, maxPrice, sort, category], (_) => _reload());
    debounce(query, (_) => load(), time: const Duration(milliseconds: 400));
    ever(WordsService.to.locale, (_) => _refresh(names: true));
    page.addListener(() => folded.value = page.offset >= fold);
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
    if (shop.options(_wear).any((o) => o.value == choice)) {
      picks[_wear] = choice;
    } else if (shop.options(_family).any((o) => o.value == choice)) {
      picks[_family] = choice;
    } else if (!known) {
      picks[_family] = choice; // before the lens filters arrive, as it always was; checked again once they do
      _recheck = once(shop.filters, (_) {
        if (picks[_family] != choice || shop.options(_family).any((o) => o.value == choice)) return;
        picks.remove(_family); // a category ("glasses") or nothing the shop sells
        _open(parts);
      });
    } else {
      return unawaited(_notSold(choice, then: ''));
    }
    _fixed = picks.keys.firstOrNull;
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
      unawaited(ShopService.to.load()); // its name and tab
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
    page.dispose();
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
  Future<void> _loadFilters() async {
    final shop = ShopService.to, slug = shelf;
    _filtersOf = slug;
    if (slug == lenses) {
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
      _filters.value = own;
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

  /// Several choices made at once (another category) ask once.
  void _reload() {
    if (_soon) return;
    _soon = true;
    scheduleMicrotask(() {
      _soon = false;
      load();
    });
  }

  /// What the list, or the count on the Filters sheet, asks the shop for.
  Map<String, String> asks(Map<String, String> picks, int? max) => {
    'category': ?shelf,
    if (query.value.trim().isNotEmpty) 'q': query.value.trim(),
    if (max != null) 'price_max': '$max',
    if (view == 'offers') 'on_sale': 'true',
    for (final MapEntry(:key, :value) in picks.entries) 'attributes[$key]': value,
  };

  Future<void> load() => _load(1);

  /// The last page that came, and how many products on them were left out for having no shade on sale.
  int _part = 1, _hidden = 0;

  /// The next page, under what's there.
  Future<void> more() async {
    if (adding.value || loading.value) return;
    adding.value = true;
    await _load(_part + 1);
    adding.value = false;
  }

  Future<void> _load(int part) async {
    if (missing.value != null) return;
    final asked = ++_asked; // a newer search or filter wins over a slower older answer
    if (shelf != _filtersOf) unawaited(_loadFilters());
    if (part == 1) loading.value = true;
    failed.value = false;
    try {
      final data = await ApiService.to.get(
        '/api/v1/store/products',
        query: {
          ...asks(picks, maxPrice.value),
          'sort': sort.value,
          'page_size': '$shopPage',
          if (part > 1) 'page': '$part',
        },
      );
      if (asked != _asked) return;
      final rows = (data as Map)['results'] as List;
      final found = [for (final p in rows) ?Product.sellable(p as Map<String, dynamic>)];
      _part = part;
      _hidden = (part == 1 ? 0 : _hidden) + rows.length - found.length;
      // Less those, so "N styles" matches what shows.
      count.value = ((data['count'] as num?)?.toInt() ?? rows.length) - _hidden;
      results.value = part == 1 ? found : [...results, ...found];
      // From halfway down, a new list is read from its start: the toolbar stays where it is, its first products
      // under it.
      if (part == 1 && page.hasClients && page.offset > fold) page.jumpTo(fold);
    } catch (_) {
      if (asked != _asked) return;
      // What's already on her screen stays; Show more is there to try again.
      part == 1 ? failed.value = true : showToast(plain(t('error.title')), error: true);
    }
    if (asked == _asked) loading.value = false;
  }

  /// Another category (a tab): sort carries over, and a view's search; filters don't, as the website's links.
  void pickCategory(String? slug) {
    picks.clear();
    maxPrice.value = null;
    _fixed = null;
    // Lenses outside a view is the page's own shelf (null); inside one, a pick like any other.
    category.value = slug == lenses && view == null ? null : slug;
  }

  /// A choice in the band's pictures, or none.
  void pickLook(String? value) => value == null ? picks.remove(lead!.code) : picks[lead!.code] = value;

  /// The Filters sheet's choices, all at once.
  void apply(Map<String, String> chosen, int? max) {
    picks.assignAll(chosen);
    maxPrice.value = max;
  }

  /// Every filter back to how the page opened.
  void clear() {
    picks.removeWhere((code, _) => code != _fixed);
    maxPrice.value = null;
  }

  /// The top of the page, where the pictures are.
  void toTop() {
    if (!page.hasClients) return;
    final time = AppMotion.of(page.position.context.storageContext);
    time == Duration.zero ? page.jumpTo(0) : page.animateTo(0, duration: time, curve: AppMotion.open);
  }

  /// Somebody wearing what the page shows, for its band: the choice in the pictures, the category as Admin has it, or
  /// the first of a view's own list.
  ({String url, String kind})? get worn {
    final shop = ShopService.to, own = shop.categoryOf(shelf ?? '');
    if (missing.value != null || searching) return null;
    if (look case final look?) return wornIn(look);
    final url = view != null && (category.value == null || own == null)
        // Among its first ones, as the website: who she sees is who the list starts with.
        ? shop.worn(shop.products.where((p) => view == 'bestsellers' || p.compareAtFrom != null).take(8))
        : own?.image;
    return url == null || url.isEmpty ? null : (url: url, kind: own?.kind ?? 'lenses');
  }

  /// The one for a choice in the pictures; its own picture where nobody wears it yet.
  ({String url, String kind})? wornIn(FilterOption look) {
    final shop = ShopService.to, kind = shop.categoryOf(shelf ?? '')?.kind ?? 'lenses';
    final url = shop.worn(shop.products.where((p) => p.kind == kind), lead!.code, look.value) ?? look.image;
    return url.isEmpty ? null : (url: url, kind: kind);
  }

  /// The page's heading, as the website's shelfTitle: the view, the category (and its first-row choice), else the
  /// colour family or the wear; the Lenses category's name once there are several.
  String get title {
    final shop = ShopService.to;
    String? label(String code) => shop.options(code).where((o) => o.value == picks[code]).firstOrNull?.label;
    if (missing.value case final message?) return t(message.isEmpty ? 'notFound.eyebrow' : 'notSold.eyebrow');
    if (view case final view?) {
      return t(switch (view) {
        'offers' => 'shop.offersTitle',
        'bestsellers' => 'shop.bestTitle',
        _ => 'shop.searchTitle',
      });
    }
    final own = shop.categoryOf(shelf ?? '');
    if (!isLenses && own != null) {
      return look == null ? own.name : t('shop.categoryOption', {'category': own.name, 'option': look!.label});
    }
    if (label(_family) case final family?) return t('shop.familyShades', {'family': family});
    if (label(_wear) case final wear?) return t('shop.wearColours', {'wear': wear});
    return shop.several && own != null ? own.name : t('shop.allShades');
  }
}
