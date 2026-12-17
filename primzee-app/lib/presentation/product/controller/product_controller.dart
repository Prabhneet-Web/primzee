import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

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
import 'package:primzee/widgets/feedback.dart';

/// One product: its shades and photos, the power for each eye, how many boxes, reviews and questions.
class ProductController extends GetxController {
  ProductController(this.slug, this.firstShade, {this.pickPower = false});

  final String slug;
  final String? firstShade;

  /// Opened from the try-on's "Add to cart": the power is all that's left to choose.
  final bool pickPower;

  final product = Rxn<Product>();
  final failed = false.obs;

  /// Not sold any more (unknown, unpublished, switched off, or no shade on sale): Try again can't help.
  final gone = false.obs;
  final selected = 0.obs;

  /// The photo or drawing on show; null: the on-eye photo when the shade has one (lenses are judged on the eye).
  final view = RxnString();
  final eachEye = false.obs;
  final right = ''.obs;
  final left = ''.obs;
  final qty = 1.obs;
  final reviews = <Map<String, dynamic>>[].obs;

  /// The shopper's saved prescriptions, to fill the power picker from one (signed in only).
  final saved = <Map<String, dynamic>>[].obs;
  final rx = RxnInt();
  final questions = <Map<String, dynamic>>[].obs;

  /// The power picker, so "Choose your power" in the bottom bar can scroll to it.
  final powerKey = GlobalKey();

  /// The photo gallery, swiped between views.
  final pages = PageController();

  /// The page's scroll; past the photo the see-through top bar turns white.
  final scroll = ScrollController();
  final solid = false.obs;

  @override
  void onInit() {
    super.onInit();
    scroll.addListener(() => solid.value = scroll.offset > 260);
    count('product_view', slug);
    ever(WordsService.to.locale, (_) => load());
    load();
  }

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
        gone.value = failed.value = true;
        return;
      }
      if (product.value == null) selected.value = p.indexOfShade(firstShade);
      product.value = p;
      if (pickPower) WidgetsBinding.instance.addPostFrameCallback((_) => _toPower());
      reviews.value = results(said);
      questions.value = results(asked);
      if (AuthService.to.signedIn && saved.isEmpty) {
        final rows = await api.get('/api/v1/store/me/prescriptions').catchError((_) => const []);
        saved.value = [
          for (final r in (rows is Map ? rows['results'] : rows) as List) Map<String, dynamic>.from(r as Map),
        ];
      }
    } catch (e) {
      failed.value = product.value == null;
      gone.value = e is ApiError && e.status == 404;
    }
  }

  Variant get variant => product.value!.variants[selected.value];

  List<String> get views => [
    if (product.value!.photo('eye_closeup', variant.code) != null) 'worn',
    if (product.value!.photo('model', variant.code) != null) 'face',
    'lens',
    if (product.value!.photo('packshot', variant.code) != null) 'pack',
  ];

  String get shown => views.contains(view.value) ? view.value! : views.first;

  void pickShade(int i) {
    selected.value = i;
    right.value = '';
    left.value = '';
    rx.value = null;
  }

  /// Fills the power picker from a saved prescription, as the website: an eye left blank there stays to be chosen,
  /// and a power this shade doesn't come in says so instead of choosing a different one.
  void useSaved(Map<String, dynamic> p) {
    String? valueOf(Object? sphere) => sphere == null
        ? ''
        : variant.skus.where((s) => num.tryParse(s.power) == num.tryParse('$sphere')).firstOrNull?.power;
    final r = valueOf(p['right_sphere']), l = valueOf(p['left_sphere']);
    if (r == null || l == null) return showToast(t('pdp.rxUnavailable', {'name': '${p['profile_name']}'}));
    rx.value = p['id'] as int?;
    eachEye.value = r != l;
    right.value = r;
    left.value = l;
  }

  /// This shade's boxes, strongest plus power first, as the website lists them.
  List<Sku> get powers =>
      [...variant.skus]..sort((a, b) => (num.tryParse(b.power) ?? 0).compareTo(num.tryParse(a.power) ?? 0));

  Sku? skuFor(String power) => variant.skus.where((s) => s.power == power).firstOrNull;

  List<Sku?> get chosen => eachEye.value ? [skuFor(right.value), skuFor(left.value)] : [skuFor(right.value)];

  bool get ready => chosen.every((s) => s != null && s.available >= qty.value);

  num get unit => num.tryParse(chosen.first?.price ?? product.value!.priceFrom) ?? 0;

  num get total => unit * qty.value * chosen.length;

  /// "Only 2 left in this power", "In stock", "Out of stock"; nothing until a power is chosen.
  String stockNote(String power) {
    final sku = skuFor(power);
    if (sku == null) return '';
    if (sku.available <= 0) return t('pdp.outOfStock');
    return sku.available <= 3 ? t('pdp.onlyLeft', {'n': sku.available}) : t('pdp.inStock');
  }

  /// Other products, those sharing this one's colour family first (the website's "More shades to try").
  List<Product> get related {
    final family = product.value?.variants.firstOrNull?.attr('color_family')?.value;
    bool near(Product p) => p.variants.any((v) => v.attr('color_family')?.value == family);
    final others = ShopService.to.products.where((p) => p.slug != slug).toList();
    return [...others.where(near), ...others.where((p) => !near(p))].take(4).toList();
  }

  /// Subscribe & reorder: every how many days to be reminded (null: one-time purchase).
  final reorder = RxnInt();

  /// Both eyes' boxes go in together; the toast offers the way to the bag.
  Future<void> addToBag() async {
    if (CartService.to.busy.value) return; // a second tap while the first is on its way would add the boxes twice
    final lines = [
      for (final s in chosen.nonNulls) {'sku_code': s.code, 'quantity': qty.value},
    ];
    final fromTryOn = pickPower && variant.code == firstShade; // the shade the try-on sent them with
    if (!await CartService.to.add(lines, reorderDays: reorder.value, fromTryOn: fromTryOn)) return;
    showToast(
      t('bag.added', {'name': product.value!.name, 'shade': variant.name}),
      actionLabel: t('bag.title'),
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
    question.dispose();
    pages.dispose();
    scroll.dispose();
    super.onClose();
  }

  void _toPower() {
    final picker = powerKey.currentContext;
    if (picker != null) Scrollable.ensureVisible(picker, alignment: .2, duration: const Duration(milliseconds: 300));
  }
}
