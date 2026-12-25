import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/bag/model/cart.dart';
import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/sku.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/feedback.dart';

/// The bag, kept by the API (a guest's by its token, a shopper's by their account; signing in merges them). Every
/// change returns the whole priced bag, so the screen just shows what comes back.
class CartService extends GetxService {
  static CartService get to => Get.find();

  final cart = Rxn<Cart>();
  final busy = false.obs;

  /// The bag couldn't load (no connection): the bag page offers Try again instead of loading forever.
  final failed = false.obs;

  int get count => cart.value?.itemCount ?? 0;

  Future<CartService> init() async {
    // Names and prices in the shopper's language; signing in or out brings the account's bag.
    ever(WordsService.to.locale, (_) => load());
    ever(AuthService.to.me, (_) => load());
    unawaited(load());
    AppLifecycleListener(onResume: () => cart.value == null ? unawaited(load()) : null);
    return this;
  }

  /// Quietly: a bag that can't load now just loads next time.
  Future<void> load() async =>
      failed.value = !await _run(() => ApiService.to.get('/api/v1/store/cart'), quiet: true) && cart.value == null;

  /// Adds items (glasses with their `lenses`); false (with the API's reason shown) when it couldn't, e.g. the last
  /// box just sold.
  Future<bool> add(List<Map<String, Object>> items, {int? reorderDays, bool fromTryOn = false}) => _run(
    () => ApiService.to.post('/api/v1/store/cart/items', {
      'items': items,
      'reorder_every_days': ?reorderDays,
      'from_tryon': fromTryOn,
    }),
  );

  /// The frame last tried on with a lens colour the shop doesn't sell on it: the product page says so once it is added.
  String? triedTint;

  /// A card's quick add, as the website's: the only item of this colour goes in; of a lens the box with no power (0.00,
  /// the usual pick for coloured lenses; powers on the product page). A choice to make, or nothing in stock: its page
  /// opens. The list has no items, so the product's own page answers which.
  /// [fromTryOn]: the try-on's "Add to cart". A lens's power is then always theirs to choose, the page opens at the
  /// choice, and sold out says so here. [tinted]: with a lens colour the shop doesn't sell on this frame.
  Future<void> addOne(Product p, String code, {bool fromTryOn = false, bool tinted = false}) async {
    triedTint = tinted ? code : null;
    void open() {
      if (fromTryOn) rootMessengerKey.currentState?.clearSnackBars(); // "One moment…" is over
      AppRoutes.openProduct(p.slug, shade: code, pickPower: fromTryOn);
    }

    if (fromTryOn && p.isLenses) return open();
    // The try-on has closed: on a slow network nothing else says so. It stays until what comes next replaces it.
    if (fromTryOn) showToast(t('toast.wait'), persist: true);
    // From the look-up on, and while the try-on slides away: the page behind has its own Add to bag, in the same place.
    busy.value = true;
    final slide = fromTryOn ? Future<void>.delayed(const Duration(milliseconds: 600)) : null;
    try {
      final detail = Product.sellable(
        Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/products/${p.slug}') as Map),
      );
      final version = detail?.variants.where((v) => v.code == code).firstOrNull;
      final skus = version?.skus ?? const <Sku>[];
      if (fromTryOn && skus.every((s) => s.available <= 0)) {
        return showToast('${p.name} · ${t('pdp.outOfStock')}');
      }
      final pick = p.isLenses ? skus.where((s) => s.power == '0').firstOrNull : (skus.length == 1 ? skus.first : null);
      if (pick == null || pick.available <= 0) return open();
      if (!await add([
        {'sku_code': pick.code, 'quantity': 1},
      ], fromTryOn: fromTryOn)) {
        return;
      }
      showToast(
        p.isLenses
            ? t('bag.addedPlano', {'name': p.name, 'shade': version!.name})
            : t(tinted ? 'tryOn.addedNoTint' : 'bag.addedItem', {'name': p.name}),
        actionLabel: t('bag.title'),
        onAction: () {
          Get.until((route) => route.isFirst);
          MainNavigationController.to.tab.value = MainNavigationController.bag;
        },
      );
    } catch (_) {
      open(); // offline or gone: its page says why
    } finally {
      busy.value = true; // adding it has just ended that
      await slide;
      busy.value = false;
    }
  }

  /// Numbers of boxes tapped but not yet in the bag the API holds. The stepper shows them at once, so quick taps
  /// (+ + +) add up instead of each sending the same "one more"; each line sends its changes one at a time, always
  /// the newest (taps while one is on its way become one more request).
  final wanted = <String, int>{}.obs;
  final _sending = <String>{};

  int quantityOf(CartLine line) => wanted[line.key] ?? line.quantity;

  void setQuantity(CartLine line, int quantity) {
    wanted[line.key] = quantity;
    if (_sending.add(line.key)) unawaited(_send(line.key));
  }

  Future<void> _send(String key) async {
    try {
      for (int? n = wanted[key]; n != null; n = wanted[key]) {
        final done = await _run(() => ApiService.to.patch('/api/v1/store/cart/items/$key', {'quantity': n}));
        // Refused (the last boxes just sold…): the bag as the API holds it, with its reason shown.
        if (!done || wanted[key] == n) wanted.remove(key);
      }
    } finally {
      _sending.remove(key);
    }
  }

  /// Once every tapped number has reached the API: checkout then prices the bag the shopper sees.
  Future<void> settled() async {
    while (_sending.isNotEmpty) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
  }

  /// Another power of the same shade, keeping the boxes.
  Future<bool> replace(CartLine line, String sku) => _run(
    () => ApiService.to.patch('/api/v1/store/cart/items/${line.key}', {'quantity': line.quantity, 'replace_with': sku}),
  );

  Future<bool> remove(CartLine line) async {
    wanted.remove(line.key); // taps on its stepper no longer matter
    final done = await _run(() => ApiService.to.delete('/api/v1/store/cart/items/${line.key}'));
    if (done) await load();
    return done;
  }

  /// The promo code's problem in words, or "" when it applied.
  Future<String> applyCoupon(String code) async {
    try {
      final data = await ApiService.to.post('/api/v1/store/cart/coupon', {'coupon_code': code.trim()});
      cart.value = Cart.fromJson(Map<String, dynamic>.from(data as Map));
      return cart.value!.couponError;
    } on ApiError catch (e) {
      return e.message.isEmpty ? t('bag.failed') : e.message;
    } catch (_) {
      return t('bag.failed');
    }
  }

  Future<void> removeCoupon() async {
    await _run(() => ApiService.to.delete('/api/v1/store/cart/coupon'));
    await load();
  }

  /// The order took the bag: start a fresh one.
  void placed() {
    ApiService.to.cartToken = null;
    cart.value = null;
    unawaited(load());
  }

  Future<bool> _run(Future<dynamic> Function() call, {bool quiet = false}) async {
    busy.value = true;
    try {
      final data = await call();
      if (data is Map && data.containsKey('lines')) cart.value = Cart.fromJson(Map<String, dynamic>.from(data));
      return true;
    } on ApiError catch (e) {
      if (!quiet) showToast(e.message.isEmpty ? t('bag.failed') : e.message);
      return false;
    } catch (_) {
      if (!quiet) showToast(t('bag.failed'));
      return false;
    } finally {
      busy.value = false;
    }
  }
}
