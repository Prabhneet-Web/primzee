import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/model/item_detail_value.dart';
import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/sku.dart';
import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/events.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/power_ruler_controller.dart';
import 'package:primzee/widgets/product_stage.dart';

/// One thing an item is picked by (a frame's size, a lash's curl…) and its options, as the website's Axis.
typedef ItemAxis = ({String code, String name, List<({String value, String label, String hint})> options});

/// An item detail's value in words: a lash pack says its pairs, the rest read as Admin has them (web detailLabel).
String detailLabel(String code, ItemDetailValue v) => code != 'lash_pack'
    ? v.label
    : v.value == '1'
    ? t('pdp.pair')
    : t('pdp.pairs', {'n': v.value});

/// One product: its shades and photos, the power for each eye, how many boxes, reviews and questions. Glasses,
/// lashes and the rest pick an item instead of a power (web ItemView.tsx), and glasses can be made up with the
/// shopper's prescription lenses (web Lenses.tsx).
class ProductController extends GetxController {
  ProductController(this.slug, this.firstShade, {this.pickPower = false});

  final String slug;
  final String? firstShade;

  /// Opened from the try-on's "Add to cart": the power is all that's left to choose.
  final bool pickPower;

  final product = Rxn<Product>();

  /// The page's own answer is here, with its items. Until then the shop's list has given its photos, name, price and
  /// shades, so the page opens at once.
  final detailed = false.obs;
  final failed = false.obs;

  /// Not sold any more (unknown, unpublished, switched off, or no shade on sale): Try again can't help.
  final gone = false.obs;

  /// Its category is switched off in Admin: the API's words for it ("We're not selling Glasses right now").
  final offMessage = ''.obs;
  final selected = 0.obs;

  /// The shade before this one: its photo gives way to the new one's.
  String? before;

  /// The photo or drawing on show; null: the on-eye photo when the shade has one (lenses are judged on the eye).
  final view = RxnString();

  /// Two shades on one eye: the other one; null when it's off (see [other]).
  final versus = RxnInt();
  final eachEye = false.obs;
  final right = ''.obs;
  final left = ''.obs;
  final qty = 1.obs;
  final reviews = <Map<String, dynamic>>[].obs;

  /// The shopper's saved prescriptions, to fill the power picker from one (signed in only).
  final saved = <Map<String, dynamic>>[].obs;
  final rx = RxnInt();
  final questions = <Map<String, dynamic>>[].obs;

  /// The power picker (an item's choices), so "Choose your power" in the bottom bar can scroll to it.
  final powerKey = GlobalKey();

  /// The prescription lenses of a frame, for "Add your prescription".
  final lensKey = GlobalKey();

  /// The left eye's power, when each eye has its own, and what the product measures.
  final leftKey = GlobalKey(), measuresKey = GlobalKey();
  final rightRuler = PowerRulerController(), leftRuler = PowerRulerController();

  /// The item photo on show (not lenses).
  final shot = 0.obs;

  /// What's picked on each of an item's choices, by attribute code (the size by SKU code).
  final picks = <String, String>{}.obs;

  /// The photo gallery, swiped between views.
  final pages = PageController();

  /// The page's scroll; past the photo the see-through top bar turns to glass.
  final scroll = ScrollController();
  final solid = false.obs;

  /// The measurements have come into view: their lines draw themselves, once.
  final drawn = false.obs;

  /// Just added: a tick on the button for a moment.
  final added = false.obs;

  @override
  void onInit() {
    super.onInit();
    scroll.addListener(_scrolled);
    count('product_view', slug);
    _workers.addAll([
      ever(WordsService.to.locale, (_) => load()),
      // Signed in from the lens picker: their prescriptions, and the lenses they fit.
      ever(AuthService.to.me, (_) => _signedIn()),
      everAll([use, lensRx], (_) => _loadLenses()),
    ]);
    if (ShopService.to.bySlug(slug) case final known?) {
      selected.value = known.indexOfShade(firstShade);
      product.value = known;
    }
    load();
  }

  void _scrolled() {
    solid.value = scroll.offset > ProductStage.heightOf(Get.size) - 100;
    if (measuresKey.currentContext?.findRenderObject() case final RenderBox box when !drawn.value && box.attached) {
      drawn.value = box.localToGlobal(Offset.zero).dy < Get.height * .72;
    }
  }

  final _workers = <Worker>[];

  // After the first frame: onInit runs while the page is built, and Recently viewed on the page below listens.
  @override
  void onReady() {
    super.onReady();
    ShopService.to.viewed(slug);
  }

  Future<void> load() async {
    failed.value = false;
    final api = ApiService.to, path = '/api/v1/store/products/$slug';
    List<Map<String, dynamic>> results(Object? page) => [
      for (final r in (page as Map?)?['results'] as List? ?? const []) Map<String, dynamic>.from(r as Map),
    ];
    try {
      final [detail, said, asked] = await Future.wait([
        api.get(path),
        api.get('$path/reviews').catchError((_) => null),
        api.get('$path/questions').catchError((_) => null),
      ]);
      final p = Product.sellable(detail as Map<String, dynamic>);
      if (p == null) {
        product.value = null;
        gone.value = failed.value = true;
        return;
      }
      final fresh = !detailed.value;
      if (fresh) selected.value = p.indexOfShade(product.value == null ? firstShade : variant.code);
      product.value = p;
      detailed.value = true;
      if (pickPower) WidgetsBinding.instance.addPostFrameCallback((_) => toChoice());
      reviews.value = results(said);
      questions.value = results(asked);
      if (AuthService.to.signedIn && saved.isEmpty) await _loadSaved();
      if (fresh || lensOptions.value != null) await _loadLenses(); // its words in the new language too
    } catch (e) {
      if (!detailed.value) product.value = null; // what the shop's list knows isn't enough to buy it
      failed.value = product.value == null;
      gone.value = e is ApiError && e.status == 404;
      // Someone looked for what the shop has switched off: Admin › Categories shows the demand (once a page).
      if (e is ApiError && e.code == 'category_off') {
        if (offMessage.value.isEmpty) count('category_off', slug);
        offMessage.value = e.message;
      }
    }
  }

  Future<void> _loadSaved() async {
    final rows = await ApiService.to.get('/api/v1/store/me/prescriptions').catchError((_) => const []);
    saved.value = [for (final r in (rows is Map ? rows['results'] : rows) as List) Map<String, dynamic>.from(r as Map)];
  }

  Future<void> _signedIn() async {
    if (!AuthService.to.signedIn) {
      // Signed out: their prescriptions leave the page with them (the lenses reload without one).
      saved.clear();
      rx.value = null;
      lensRx.value = null;
      return;
    }
    await _loadSaved();
    await _loadLenses();
  }

  Variant get variant => product.value!.variants[selected.value];

  bool get isLenses => product.value!.isLenses;

  List<String> get views => [
    if (product.value!.photo('eye_closeup', variant.code) != null) 'worn',
    if (product.value!.photo('model', variant.code) != null) 'face',
    'lens',
    if (product.value!.photo('packshot', variant.code) != null) 'pack',
  ];

  String get shown => views.contains(view.value) ? view.value! : views.first;

  /// Chooses a shade; her powers stay chosen where that shade has them.
  void pickShade(int i) {
    if (i == selected.value) return;
    String kept(String power) => product.value!.variants[i].skus.any((s) => s.power == power) ? power : '';
    if (other != null) versus.value = selected.value; // comparing: with the one she had
    before = variant.code;
    selected.value = i;
    right.value = kept(right.value);
    left.value = kept(left.value);
    rx.value = null;
    picks.clear(); // another frame colour has its own sizes
    shot.value = 0;
    // The same picture of the new shade (the first one where it has none); another frame starts from its product.
    final at = isLenses ? views.indexOf(shown) : 0;
    if (pages.hasClients && pages.page?.round() != at) pages.jumpToPage(at);
  }

  /// A shade's own eye. A photo they all share tells none apart.
  String? ownEye(String code) =>
      product.value!.media.where((m) => m.role == 'eye_closeup' && m.variantCode == code).firstOrNull?.url;

  /// The other shades on the same eye: their photos lie on each other exactly, so never a mirrored one.
  List<int> get twins {
    final mine = ownEye(variant.code), all = product.value!.variants;
    if (mine == null) return const [];
    return [
      for (final (i, v) in all.indexed)
        if (i != selected.value)
          if (ownEye(v.code) case final eye? when PhotoPoints.irisOf(eye).flip == PhotoPoints.irisOf(mine).flip) i,
    ];
  }

  /// The shade beside hers on the same eye, while she compares two.
  int? get other {
    final asked = versus.value, all = twins;
    return asked == null || all.isEmpty ? null : (all.contains(asked) ? asked : all.first);
  }

  /// A swipe to another picture ends the comparing.
  void turnTo(int page) {
    if (page != 0) versus.value = null;
    view.value = views[page];
  }

  final _ahead = <String>{};

  /// Fetches the other shades' photos in one [role], once each.
  void fetchAhead(BuildContext context, String role, double width) {
    for (final m in product.value?.media ?? const <Media>[]) {
      if (m.role == role && m.variantCode != null && _ahead.add(m.url)) NetImage.ahead(context, m.url, width);
    }
  }

  void compareTwo() {
    versus.value = other == null ? twins.firstOrNull : null;
    view.value = views.first;
    if (pages.hasClients) pages.jumpToPage(0);
  }

  /// Fills the power picker from a saved prescription, as the website: an eye left blank there stays to be chosen,
  /// and a power this shade doesn't come in says so instead of choosing a different one.
  void useSaved(Map<String, dynamic> p) {
    String? valueOf(Object? sphere) => sphere == null
        ? ''
        : variant.skus.where((s) => num.tryParse(s.power) == num.tryParse('$sphere')).firstOrNull?.power;
    final r = valueOf(p['right_sphere']), l = valueOf(p['left_sphere']);
    if (r == null || l == null) return showToast(t('pdp.rxUnavailable', {'name': '${p['profile_name']}'}), error: true);
    rx.value = p['id'] as int?;
    eachEye.value = r != l;
    right.value = r;
    left.value = l;
  }

  /// This shade's boxes, strongest plus power first, as the website lists them.
  List<Sku> get powers =>
      [...variant.skus]..sort((a, b) => (num.tryParse(b.power) ?? 0).compareTo(num.tryParse(a.power) ?? 0));

  /// None until a power is chosen (an item with no power is not a lens: never "the first box").
  Sku? skuFor(String power) => power.isEmpty ? null : variant.skus.where((s) => s.power == power).firstOrNull;

  /// What goes in the bag: a box per eye; an item once everything is chosen (its lenses too, if asked for).
  List<Sku?> get chosen => !isLenses
      ? [lensMissing.isEmpty ? item : null]
      : eachEye.value
      ? [skuFor(right.value), skuFor(left.value)]
      : [skuFor(right.value)];

  bool get ready => detailed.value && chosen.every((s) => (s?.available ?? 0) > 0);

  /// No more than there are, ten at most: of two boxes for two eyes, the scarcer power decides.
  int get most => [
    10,
    for (final s in chosen)
      if (s != null && s.available > 0) s.available,
  ].reduce(min);

  int get boxes => min(qty.value, most);

  /// Sold out, with nothing else to choose.
  bool get soldOut =>
      detailed.value && !isLenses && axes.every((a) => a.options.length < 2) && (item?.available ?? 0) <= 0;

  /// The item whose price shows: the chosen box, or the chosen item even while its lenses are still to choose.
  Sku? get priced => isLenses ? chosen.first : item;

  num get unit => (num.tryParse(priced?.price ?? product.value!.priceFrom) ?? 0) + lensPrice;

  static const _size = 'size'; // a frame's three numbers are one size, not three choices

  String _valueOf(Sku sku, String code) => code == _size ? sku.code : sku.specs[code] ?? '';

  /// What the shopper picks by, as the website's axesOf: a frame's size; a lash's curl, length and pack; whatever
  /// Admin marks as a choice for the rest. Only values this version is made in.
  List<ItemAxis> get axes {
    final p = product.value!, skus = variant.skus;
    if (p.kind == 'glasses') {
      return [
        (
          code: _size,
          name: t('pdp.size'),
          options: [
            for (final s in [...skus]..sort((a, b) => _natural(a.label, b.label)))
              (value: s.code, label: s.label, hint: ''),
          ],
        ),
      ];
    }
    return [
      for (final d in p.itemDetails)
        if (d.isChoice)
          (
            code: d.code,
            name: d.name,
            options: [
              for (final v in d.values)
                if (skus.any((s) => s.specs[d.code] == v.value))
                  (value: v.value, label: detailLabel(d.code, v), hint: v.description),
            ],
          ),
    ].where((a) => a.options.isNotEmpty).toList(); // a choice this version's items don't have: nothing to pick
  }

  /// Only a lone choice is made for the shopper.
  String? picked(ItemAxis axis) => axis.options.length == 1 ? axis.options.first.value : picks[axis.code];

  bool _fits(Sku sku, List<ItemAxis> axes, [String? but]) =>
      axes.every((a) => a.code == but || picked(a) == null || _valueOf(sku, a.code) == picked(a));

  /// The first choice still to make.
  ItemAxis? get missing => axes.where((a) => picked(a) == null).firstOrNull;

  /// The item the choices settle on.
  Sku? get item {
    final all = axes;
    return all.any((a) => picked(a) == null) ? null : variant.skus.where((s) => _fits(s, all)).firstOrNull;
  }

  /// Whose size is drawn: the chosen one's, else the first's.
  Sku? get sized => item ?? variant.skus.firstOrNull;

  /// Keeps the other choices while that item exists; otherwise the newest choice wins.
  void choose(ItemAxis axis, String value) {
    final all = axes;
    final keep = variant.skus.any((s) => _valueOf(s, axis.code) == value && _fits(s, all, axis.code));
    picks.value = keep ? {...picks, axis.code: value} : {axis.code: value};
  }

  /// Why an option can't be had with the other choices: none left, or not made that way; null when it can.
  String? soldNote(ItemAxis axis, String value) {
    final all = axes;
    final made = variant.skus.where((s) => _valueOf(s, axis.code) == value && _fits(s, all, axis.code));
    if (made.any((s) => s.available > 0)) return null;
    return made.isEmpty ? t('pdp.notMade') : t('pdp.outOfStock');
  }

  /// "Only 2 left", "In stock", "Out of stock"; nothing until something is chosen.
  static String stockOf(Sku? sku) {
    if (sku == null) return '';
    if (sku.available <= 0) return t('pdp.outOfStock');
    return sku.available <= 3 ? t('pdp.onlyLeftItem', {'n': sku.available}) : t('pdp.inStock');
  }

  /// "Find my size": the three numbers printed inside the shopper's own pair; a millimetre of lens or bridge is
  /// felt more than one of temple.
  static const measures = [('frame_lens_width', 2, '52'), ('frame_bridge', 2, '18'), ('frame_temple', 1, '145')];

  /// The numbers typed in Find my size (kept here: the size choices rebuild around them).
  final myPair = <String, String>{}.obs;

  Sku? nearestSize(Map<String, String> mine) {
    num? of(String? text) => num.tryParse(LatinDigits.convert(text ?? '').trim());
    if (measures.any((m) => (of(mine[m.$1]) ?? 0) <= 0)) return null;
    num distance(Sku s) =>
        measures.fold(0, (sum, m) => sum + m.$2 * ((num.tryParse(s.specs[m.$1] ?? '') ?? 1e6) - of(mine[m.$1])!).abs());
    return ([...variant.skus]..sort((a, b) => distance(a).compareTo(distance(b)))).firstOrNull;
  }

  /// The first choice still to make, as it reads inside a sentence.
  String? get asked => WordsService.to.isArabic ? missing?.name : missing?.name.toLowerCase();

  /// The bottom bar's words until everything is chosen.
  String get chooseLabel {
    if (isLenses) return t('pdp.choosePower');
    if (asked case final name?) return t('pdp.chooseOption', {'name': name});
    return (item?.available ?? 0) <= 0 ? t('pdp.outOfStock') : lensMissing;
  }

  /// Scrolls to what's left to choose: the eye without a power (its ruler gives a nudge, so she sees it slides), or an
  /// item's choices, else the frame's lenses.
  void toChoice() {
    final done = eachEye.value && (skuFor(right.value)?.available ?? 0) > 0;
    final lensesLeft = !isLenses && missing == null && lensMissing.isNotEmpty && (item?.available ?? 0) > 0;
    final target = lensesLeft
        ? lensKey
        : isLenses && done
        ? leftKey
        : powerKey;
    show(target);
    if (isLenses) (done ? leftRuler : rightRuler).nudge();
  }

  /// Scrolls the page to one of its parts.
  void show(GlobalKey part, [double at = .3]) {
    final target = part.currentContext;
    if (target == null) return;
    Scrollable.ensureVisible(
      target,
      alignment: at,
      duration: MediaQuery.disableAnimationsOf(target) ? Duration.zero : const Duration(milliseconds: 300),
      curve: Curves.easeInOut,
    );
  }

  // ---- A frame's prescription lenses (web Lenses.tsx): off (frame only) until the shopper asks for them.

  final lensOn = false.obs;
  final use = 'distance'.obs;
  final lensRx = RxnInt();
  final packageId = RxnInt();
  final extraIds = <int>[].obs;

  /// `/store/products/{slug}/lenses` for what it's for and whose prescription: uses, packages and their problems.
  final lensOptions = Rxn<Map<String, dynamic>>();
  int _lensAsked = 0;

  /// The use and prescription [lensOptions] answers for: after either changes, its packages wait for the new answer.
  String? _lensFor;
  String get _lensNow => '${use.value} ${AuthService.to.signedIn ? lensRx.value : null}';

  Future<void> _loadLenses() async {
    if (product.value?.kind != 'glasses') return;
    final asked = ++_lensAsked, id = AuthService.to.signedIn ? lensRx.value : null, now = _lensNow;
    try {
      final data = await ApiService.to.get(
        '/api/v1/store/products/$slug/lenses',
        query: {'use': use.value, if (id != null) 'prescription_id': '$id'},
      );
      if (asked != _lensAsked) return;
      _lensFor = now;
      lensOptions.value = Map<String, dynamic>.from(data as Map);
    } catch (_) {
      // Unanswered: the frame sells on its own.
    }
  }

  List<Map<String, dynamic>> _list(Object? rows) => [
    for (final r in rows as List? ?? const []) Map<String, dynamic>.from(r as Map),
  ];

  List<Map<String, dynamic>> get packages => _list(lensOptions.value?['packages']);

  /// Lenses are offered with this frame (it takes a prescription and staff have packages for it).
  bool get offered => lensOptions.value?['prescription_ready'] == true && packages.isNotEmpty;

  String get rxProblem => '${lensOptions.value?['prescription_problem'] ?? ''}';

  Map<String, dynamic>? get pack => _lensFor != _lensNow
      ? null
      : packages.where((p) => p['id'] == packageId.value && '${p['problem'] ?? ''}'.isEmpty).firstOrNull;

  List<Map<String, dynamic>> get extras => _list(pack?['extras']);

  /// The lenses' price per pair, on top of the frame.
  num get lensPrice => !lensOn.value || !offered || pack == null
      ? 0
      : (num.tryParse('${pack!['price']}') ?? 0) +
            extras
                .where((e) => extraIds.contains(e['id']))
                .fold<num>(0, (sum, e) => sum + (num.tryParse('${e['price']}') ?? 0));

  /// What's still to choose for the lenses; empty when done (or frame only).
  String get lensMissing => !lensOn.value || !offered
      ? ''
      : lensRx.value == null || rxProblem.isNotEmpty
      ? t('glasses.chooseRx')
      : pack == null
      ? t('glasses.chooseLenses')
      : '';

  void pickUse(String next) {
    use.value = next;
    packageId.value = null;
    extraIds.clear();
  }

  void pickPackage(int id) {
    packageId.value = id;
    extraIds.clear();
  }

  /// One tint at most: choosing a tint drops the other.
  void toggleExtra(Map<String, dynamic> extra) {
    final id = extra['id'] as int;
    if (extraIds.remove(id)) return;
    if (extra['extra_group'] == 'tint') {
      extraIds.removeWhere((x) => extras.any((e) => e['id'] == x && e['extra_group'] == 'tint'));
    }
    extraIds.add(id);
  }

  /// Account › Prescriptions to add one; back here, a new one is chosen for these lenses.
  Future<void> addPrescription() async {
    final before = {for (final r in saved) r['id']};
    await Get.toNamed(AppRoutes.prescriptions);
    await _loadSaved();
    final added = saved.where((r) => !before.contains(r['id'])).firstOrNull;
    if (added != null) lensRx.value = added['id'] as int?;
  }

  num get total => unit * boxes * chosen.length;

  /// More of the same category, as the website: a lens in this colour family, a frame of this shape, a lash in this
  /// style first. ponytail: same kind stands for same category while each category has its own kind.
  List<Product> get related {
    final p = product.value!, family = p.variants.firstOrNull?.attr('color_family')?.value;
    int alike(Product o) => family != null
        ? (o.variants.any((v) => v.attr('color_family')?.value == family) ? 1 : 0)
        : p.highlights.where((code) {
            final value = p.attr(code)?.value;
            return value != null && o.attr(code)?.value == value;
          }).length;
    final others = ShopService.to.products.where((o) => o.slug != slug && o.kind == p.kind).indexed.toList()
      ..sort((a, b) => alike(b.$2) == alike(a.$2) ? a.$1 - b.$1 : alike(b.$2) - alike(a.$2));
    return [for (final (_, o) in others.take(4)) o];
  }

  /// Subscribe & reorder: every how many days to be reminded (null: one-time purchase).
  final reorder = RxnInt();

  /// Both eyes' boxes go in together; the toast offers the way to the bag.
  Future<void> addToBag() async {
    if (CartService.to.busy.value) return; // a second tap while the first is on its way would add the boxes twice
    final lenses = lensMissing.isEmpty && lensOn.value && offered
        ? {
            'use': use.value,
            'package_id': pack!['id'] as int,
            'extra_ids': extraIds.toList(),
            'prescription_id': lensRx.value!,
          }
        : null;
    final lines = [
      for (final s in chosen.nonNulls) {'sku_code': s.code, 'quantity': boxes, 'lenses': ?lenses},
    ];
    final fromTryOn = pickPower && variant.code == firstShade; // the shade the try-on sent them with
    if (!await CartService.to.add(lines, reorderDays: reorder.value, fromTryOn: fromTryOn)) return;
    added.value = true;
    showToast(
      isLenses
          ? t('bag.added', {'name': product.value!.name, 'shade': variant.name})
          : t(
              lenses == null && fromTryOn && CartService.to.triedTint == variant.code
                  ? 'tryOn.addedNoTint'
                  : 'bag.addedItem',
              {'name': product.value!.name},
            ),
      actionLabel: t('bag.view'),
      onAction: () {
        Get.until((route) => route.isFirst);
        MainNavigationController.to.tab.value = MainNavigationController.bag;
      },
    );
  }

  /// Asking about the product (signed in), as the website: staff answer in PRIMZEE Admin and the answer shows here.
  final question = TextEditingController();
  final asking = ''.obs; // '', busy, sent
  final askError = ''.obs;

  Future<void> ask() async {
    final text = question.text.trim();
    if (text.length < 10) {
      askError.value = t('pdp.askTooShort');
      return;
    }
    asking.value = 'busy';
    askError.value = '';
    try {
      await ApiService.to.post('/api/v1/store/questions', {'product_slug': slug, 'question_text': text});
      asking.value = 'sent';
    } on ApiError catch (e) {
      asking.value = '';
      askError.value = e.fields.values.firstOrNull ?? (e.message.isEmpty ? t('bag.failed') : e.message);
    } catch (_) {
      asking.value = '';
      askError.value = t('bag.failed');
    }
  }

  @override
  void onClose() {
    for (final w in _workers) {
      w.dispose();
    }
    question.dispose();
    pages.dispose();
    scroll.dispose();
    rightRuler.dispose();
    leftRuler.dispose();
    super.onClose();
  }
}

/// "49-18-140" before "52-18-145": numbers compared as numbers (the website's localeCompare with numeric).
int _natural(String a, String b) {
  final parts = RegExp(r'\d+|\D+');
  final x = [for (final m in parts.allMatches(a)) m[0]!], y = [for (final m in parts.allMatches(b)) m[0]!];
  for (var i = 0; i < x.length && i < y.length; i++) {
    final m = int.tryParse(x[i]), n = int.tryParse(y[i]);
    final c = m != null && n != null ? m.compareTo(n) : x[i].compareTo(y[i]);
    if (c != 0) return c;
  }
  return x.length - y.length;
}
