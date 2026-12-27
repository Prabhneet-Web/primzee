import 'dart:async';
import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:geolocator/geolocator.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/bag/model/cart.dart';
import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/events.dart';
import 'package:primzee/services/order_tokens.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/formatters.dart' show money;
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/utils/phone.dart';

/// Checkout: contact, a Qatar address (or a pickup point), delivery with its day and time, payment, codes, wallet
/// and points, then the order. Every choice asks the API for a fresh quote, so the totals are always the API's own.
class CheckoutController extends GetxController {
  static const fieldNames = [
    'phone_number',
    'email',
    'recipient_name',
    'recipient_phone', // someone else receives it: the courier calls them
    'city',
    'zone_number',
    'street_number',
    'building_number',
    'unit_number',
    'address_line',
    'customer_note',
  ];

  final fields = {for (final name in fieldNames) name: TextEditingController()};

  /// A guest's typed contact and address, kept while the app is open: stepping back to the bag to change a box and
  /// returning no longer empties the form (as the website keeps them for the tab). Signed in, the account fills it;
  /// gone once an order is placed. Memory only, never written to the phone.
  static Map<String, String> _draft = const {};

  /// A refused card's order, tried again: its contact and address are filled in, as on the website (not a collection
  /// point's address: that isn't hers).
  static void refill(Map<String, dynamic> order) {
    final to = order['shipping_address'] as Map? ?? const {};
    _draft = {
      for (final e in to.entries)
        if (order['pickup_point'] == null || e.key == 'recipient_name') '${e.key}': '${e.value ?? ''}',
      'phone_number': '${order['customer_phone'] ?? ''}',
      'recipient_phone': to['phone_number'] == order['customer_phone'] ? '' : '${to['phone_number'] ?? ''}',
      'email': '${order['customer_email'] ?? ''}',
    };
  }

  var _placed = false;
  final quote = Rxn<Cart>();
  final failed = false.obs;
  final busy = false.obs;
  final method = RxnString();
  final payment = 'card'.obs;
  final day = RxnString();
  final slot = RxnInt();
  final pickup = RxnInt();
  final usePoints = false.obs;
  final useWallet = true.obs;
  final giftCode = ''.obs;
  final terms = false.obs;
  final powersConfirmed = false.obs;
  final marketing = false.obs;
  final errors = <String, String>{}.obs;
  final summary = ''.obs;

  /// Use my location: the spot pinned for the driver (it goes with the order), and what finding it said. Picking a
  /// saved address or changing the city, zone, street or building after pinning drops it: the pin is where she
  /// stood, and a driver sent there for her home address goes to the wrong place (round 4).
  final pin = Rxn<({String latitude, String longitude})>();
  static const _pinFields = ['city', 'zone_number', 'street_number', 'building_number'];
  Map<String, String> _pinnedWith = const {};
  final locationNote = ''.obs;
  final locating = false.obs;
  String _attempt = '';
  int _quotes = 0; // only the newest quote's answer is shown

  /// Less from the wallet than it could pay, once she types how much; null: all it can. [walletProblem]: what is typed
  /// can't be read or isn't there, so it isn't used, and the order waits.
  final walletAsked = Rxn<num>();
  final walletProblem = ''.obs;
  final walletInput = TextEditingController();
  Timer? _typing;

  /// Where on the page each part that can have a problem is, so the first one can be brought into view.
  final places = <String, BuildContext>{};
  static const _pageOrder = [
    'phone_number', 'email', 'delivery_slot_id', 'recipient_name', 'pickup_point_id', 'recipient_phone', //
    'zone_number', 'street_number', 'building_number', 'unit_number', 'city', 'address_line', //
    'use_wallet', 'terms', 'power',
  ];

  final couponInput = TextEditingController();
  final giftInput = TextEditingController();
  final couponError = ''.obs;
  final giftError = ''.obs;

  @override
  void onInit() {
    super.onInit();
    final me = AuthService.to.me.value;
    if (me != null) {
      fields['phone_number']!.text = '${me['phone_number'] ?? ''}';
      fields['email']!.text = '${me['email'] ?? ''}';
      fields['recipient_name']!.text = '${me['first_name'] ?? ''} ${me['last_name'] ?? ''}'.trim();
    }
    // What was typed before, or the refused order's, over the account's own. Another mobile only once it's confirmed.
    _draft.forEach((name, text) {
      if (text.isNotEmpty) fields[name]?.text = text;
    });
    if (me?['phone_verified'] == true && !verified) fields['phone_number']!.text = '${me!['phone_number']}';
    if (AuthService.to.signedIn) unawaited(_loadAddresses());
    if (Get.arguments == 'cash_on_delivery') payment.value = 'cash_on_delivery'; // "Pay on delivery instead"
    count('checkout');
    everAll([method, payment, usePoints, useWallet, giftCode], (_) => requote());
    for (final name in _pinFields) {
      fields[name]!.addListener(() {
        if (pin.value != null && fields[name]!.text != _pinnedWith[name]) clearPin();
      });
    }
    requote();
  }

  /// The shopper's saved addresses: the default fills the form (unless an address was typed before), and with more than
  /// one they can pick another.
  final addresses = <Map<String, dynamic>>[].obs;

  /// The one that filled the form; null while it holds what she typed.
  final saved = Rxn<Map<String, dynamic>>();

  Future<void> _loadAddresses() async {
    try {
      final rows = await ApiService.to.get('/api/v1/store/me/addresses');
      addresses.value = [
        for (final r in (rows is Map ? rows['results'] : rows) as List) Map<String, dynamic>.from(r as Map),
      ];
      final typed = [..._pinFields.skip(1), 'address_line'].any((name) => (_draft[name] ?? '').isNotEmpty);
      if (addresses.isNotEmpty && !typed) {
        useAddress(addresses.firstWhereOrNull((a) => a['is_default_shipping'] == true) ?? addresses.first);
      }
    } catch (_) {
      // They type it in, as a guest does.
    }
  }

  void useAddress(Map<String, dynamic> address) {
    saved.value = address;
    for (final name in [
      'recipient_name',
      'city',
      'zone_number',
      'street_number',
      'building_number',
      'unit_number',
      'address_line',
    ]) {
      fields[name]!.text = '${address[name] ?? ''}';
    }
    if (fields['phone_number']!.text.isEmpty) fields['phone_number']!.text = '${address['phone_number'] ?? ''}';
    clearPin();
  }

  /// The cash-on-delivery fee staff set (Settings › Payments), shown on the option before it's chosen.
  num get codFee => num.tryParse('${ConfigService.to.config['cod_fee_amount']}') ?? 0;

  void clearPin() {
    pin.value = null;
    locationNote.value = '';
  }

  /// The WhatsApp code screen with the order's number filled in; true once it's confirmed. Signed in, a number that
  /// isn't the account's own (a sister's) is confirmed for orders only: it never becomes the account's number.
  Future<bool> _confirmPhone() async {
    final done = await Get.toNamed(
      AppRoutes.signIn,
      arguments: fields['phone_number']!.text,
      parameters: {'for': 'order', if (cod) 'cod': '1'},
    );
    return done == true && verified;
  }

  @override
  void onClose() {
    _draft = AuthService.to.signedIn || _placed ? const {} : {for (final e in fields.entries) e.key: e.value.text};
    _typing?.cancel();
    for (final field in [...fields.values, couponInput, giftInput, walletInput]) {
      field.dispose();
    }
    super.onClose();
  }

  Cart? get q => quote.value;
  bool get pickupMode => q?.pickupPoints.isNotEmpty ?? false;

  /// A lens with a power is in the order: the shopper confirms it (lashes and glasses have none, '').
  bool get powered => q?.lines.any((l) => l.power.isNotEmpty && l.power != '0') ?? false;
  bool get covered =>
      (num.tryParse(q?.amountDue ?? '') ?? 1) == 0 &&
      (num.tryParse(q?.giftCardAmount ?? '') ?? 0) + (num.tryParse(q?.walletAmount ?? '') ?? 0) > 0;
  bool get cod => payment.value == 'cash_on_delivery' && !covered;

  /// The order's mobile must be confirmed by a WhatsApp code first, as the website asks: always for cash on
  /// delivery, for every order while Admin's switch is on (so a mistyped number can't place one).
  bool get needsCode => (cod || ConfigService.to.config['verify_phone_for_orders'] == true) && !verified;
  bool get verified {
    final me = AuthService.to.me.value, typed = e164(fields['phone_number']!.text);
    return me != null &&
        ((me['phone_verified'] == true && me['phone_number'] == typed) ||
            (me['order_phones'] as List? ?? const []).contains(typed));
  }

  /// The points to use: as many as the shopper has, up to the share of the order staff allow (after the code's money
  /// off, as the API counts it).
  int get pointsToUse {
    final r = q?.rewards;
    if (r == null) return 0;
    final balance = (r['balance'] as num?)?.toInt() ?? 0, value = num.tryParse('${r['point_value']}') ?? 0;
    final base = (num.tryParse(q!.subtotal) ?? 0) - q!.couponDiscount;
    final cap = value > 0 ? (base * ((r['max_percent'] as num?) ?? 0) / 100 / value).floor() : 0;
    final points = min(balance, cap);
    return points >= ((r['min_redeem'] as num?)?.toInt() ?? 0) ? points : 0;
  }

  /// As the website: the phone's position is pinned for the driver, then the city and the street and area come from
  /// the map (through the API). The zone, street and building numbers stay the shopper's, from the blue plate.
  Future<void> useMyLocation() async {
    locating.value = true;
    try {
      var allowed = await Geolocator.checkPermission();
      if (allowed == LocationPermission.denied) allowed = await Geolocator.requestPermission();
      if (allowed == LocationPermission.deniedForever) {
        // The phone won't ask again: only Settings can turn it back on.
        locationNote.value = t('app.locationBlocked');
        await Geolocator.openAppSettings();
        return;
      }
      if (allowed != LocationPermission.whileInUse && allowed != LocationPermission.always) {
        locationNote.value = t('checkout.locationFailed');
        return;
      }
      final spot = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(timeLimit: Duration(seconds: 10)),
      );
      pin.value = (latitude: spot.latitude.toStringAsFixed(6), longitude: spot.longitude.toStringAsFixed(6));
      _pinnedWith = {for (final name in _pinFields) name: fields[name]!.text};
      locationNote.value = t('checkout.locationLooking');
      final found = await ApiService.to.get(
        '/api/v1/store/address-from-location',
        query: {'latitude': '${spot.latitude}', 'longitude': '${spot.longitude}'},
      );
      _pinnedWith = {..._pinnedWith, if ('${(found as Map)['city'] ?? ''}'.isNotEmpty) 'city': '${found['city']}'};
      for (final name in ['city', 'address_line']) {
        if ('${found[name] ?? ''}'.isNotEmpty) fields[name]!.text = '${found[name]}';
      }
      locationNote.value = t('checkout.locationFilled');
    } on ApiError catch (e) {
      // Pinned but the address lookup failed: the pin still helps the driver, the address is typed.
      if (e.code != 'outside_qatar') {
        locationNote.value = t('checkout.locationLookupFailed');
      } else {
        pin.value = null; // no use to the driver
        locationNote.value = e.message.isEmpty ? t('checkout.locationFailed') : e.message;
      }
    } catch (_) {
      // Location off or too slow: nothing pinned. Pinned but the lookup didn't answer: the pin still helps.
      locationNote.value = pin.value == null ? t('checkout.locationFailed') : t('checkout.locationLookupFailed');
    } finally {
      locating.value = false;
    }
  }

  /// Under the staff's minimum (Settings › Wallet) the wallet can't pay yet: shown, switched off, saying why.
  bool get walletBelowMin =>
      (num.tryParse('${q?.wallet?['balance']}') ?? 0) < (num.tryParse('${q?.wallet?['min_use']}') ?? 0);

  /// The most the wallet can pay: all of it, or up to what needs no WhatsApp code.
  num get _walletMost {
    final w = q?.wallet;
    final balance = num.tryParse('${w?['balance']}') ?? 0, cap = num.tryParse('${w?['step_up_amount']}') ?? 0;
    return cap > 0 ? min(balance, cap) : balance;
  }

  /// Wallet credit pays first, by itself: the most it can, or what she asked for.
  String get walletToUse {
    if (!useWallet.value || _walletMost <= 0 || walletBelowMin) return '0';
    return '${min(walletAsked.value ?? _walletMost, _walletMost)}';
  }

  /// The wallet on or off: on, it pays all it can again.
  void switchWallet(bool on) {
    _typing?.cancel();
    walletAsked.value = null;
    walletProblem.value = '';
    errors.remove('use_wallet');
    showWalletAmount();
    useWallet.value = on;
  }

  /// Its field starts with the amount being used.
  void showWalletAmount() {
    if (walletAsked.value == null && walletProblem.value.isEmpty) {
      walletInput.text = _walletMost.toString().replaceFirst(RegExp(r'\.0$'), '');
    }
  }

  /// Another amount, as it is typed: a moment after the last digit the totals follow.
  void askWallet(String typed) {
    _typing?.cancel();
    final amount = LatinDigits.amount(typed);
    if (amount == null || amount > _walletMost) {
      walletProblem.value = t('checkout.walletRange', {'amount': money(_walletMost)});
      return;
    }
    walletProblem.value = '';
    errors.remove('use_wallet');
    walletAsked.value = amount;
    _typing = Timer(const Duration(milliseconds: 500), requote);
  }

  Future<void> requote() async {
    final mine = ++_quotes, wallet = walletToUse;
    try {
      final data = await ApiService.to.post('/api/v1/store/checkout/quote', {
        'shipping_method_code': ?method.value,
        'payment_method': payment.value,
        'use_points': usePoints.value ? pointsToUse : 0,
        'gift_card_code': giftCode.value,
        'use_wallet': wallet,
      });
      if (mine != _quotes) return; // a newer choice's quote is on its way: this answer is out of date
      final fresh = Cart.fromJson(Map<String, dynamic>.from(data as Map));
      quote.value = fresh;
      failed.value = false;
      // A gift card that's refused is let go, as on the website: kept, it would refuse the order too.
      if (fresh.giftCardError.isNotEmpty) {
        giftError.value = fresh.giftCardError;
        giftCode.value = '';
      }
      // The quote may move a choice that's no longer offered (same day closed meanwhile, a method switched off).
      if (fresh.shippingMethod != null && fresh.shippingMethod != method.value) method.value = fresh.shippingMethod;
      if (fresh.paymentMethods.isNotEmpty && !fresh.paymentMethods.contains(payment.value)) {
        payment.value = fresh.paymentMethods.first;
      }
      final days = fresh.deliveryDays;
      if (days.isNotEmpty && !days.any((d) => d.date == day.value)) {
        day.value = (days.where((d) => d.slots.any((s) => s.available)).firstOrNull ?? days.first).date;
      }
      if (slot.value != null && !days.any((d) => d.slots.any((s) => s.id == slot.value && s.available))) {
        slot.value = null;
      }
      // The first quote with a balance (a gift card just added, signed in here) asks once more, using it.
      if (mine == _quotes && walletToUse != wallet) await requote();
    } catch (_) {
      failed.value = quote.value == null;
    }
  }

  /// A field's problem in words, or null when it's fine (checked as the shopper leaves it, and on Place order).
  String? check(String name) {
    final value = fields[name]?.text.trim() ?? '';
    const required = {
      'phone_number': 'checkout.phone',
      'recipient_name': 'checkout.recipient',
      'city': 'checkout.city',
    };
    if (required.containsKey(name) && !(name == 'city' && pickupMode) && value.isEmpty) {
      return t('checkout.required', {'field': t(required[name]!).toLowerCase()});
    }
    if (name == 'email' && value.isNotEmpty && !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(value)) {
      return t('checkout.invalidEmail');
    }
    if (name == 'phone_number' && value.isNotEmpty && !validPhone(value)) return t('checkout.invalidPhone');
    return null;
  }

  void leave(String name) {
    final problem = check(name);
    problem == null ? errors.remove(name) : errors[name] = problem;
  }

  /// The first problem on the page, brought into view (Place order is always under the thumb, so it may be far above).
  void _showProblem() => WidgetsBinding.instance.addPostFrameCallback((_) {
    final at = places[_pageOrder.firstWhereOrNull((name) => errors.containsKey(name) && places.containsKey(name))];
    if (at == null || !at.mounted) return;
    Scrollable.ensureVisible(at, alignment: .2, duration: AppMotion.of(at), curve: AppMotion.open);
  });

  Future<void> place() async {
    final found = <String, String>{
      for (final name in ['phone_number', 'recipient_name', 'city', 'email']) name: ?check(name),
      if (pickupMode && pickup.value == null) 'pickup_point_id': t('checkout.choosePickup'),
      if (!pickupMode && (q?.deliveryDays.isNotEmpty ?? false) && slot.value == null)
        'delivery_slot_id': t('checkout.chooseWindow'),
      if (!terms.value) 'terms': t('checkout.accept'),
      if (powered && !powersConfirmed.value) 'power': t('checkout.confirmPower'),
      if (walletProblem.isNotEmpty) 'use_wallet': walletProblem.value,
    };
    errors.assignAll(found);
    if (found.isNotEmpty) {
      summary.value = t('checkout.fixFields');
      _showProblem();
      return;
    }
    // Another wallet amount typed just now: the button's total follows it first.
    if (_typing?.isActive ?? false) {
      _typing!.cancel();
      return requote();
    }
    // The number confirmed by WhatsApp first (a guest's code signs them in with it). Then back to the page with fresh
    // totals, not straight on: signing in can bring the account's own bag into this one, so the shopper sees what
    // they're ordering and taps Place order again, as on the website.
    if (needsCode) {
      if (await _confirmPhone()) await requote();
      return;
    }
    busy.value = true;
    summary.value = '';
    // One key per attempt: a double tap replays the same order, a retry after an error starts afresh.
    if (_attempt.isEmpty) {
      _attempt = List.generate(16, (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0')).join();
    }
    final text = {for (final e in fields.entries) e.key: e.value.text.trim()};
    try {
      final order = await _send({
        ...text,
        'phone_number': e164(text['phone_number']!),
        'recipient_phone': pickupMode || text['recipient_phone']!.isEmpty ? '' : e164(text['recipient_phone']!),
        'shipping_method_code': q?.shippingMethod ?? method.value,
        if (pickupMode) 'pickup_point_id': pickup.value,
        if (!pickupMode && slot.value != null) ...{'delivery_date': day.value, 'delivery_slot_id': slot.value},
        'payment_method': payment.value,
        'marketing_opt_in': marketing.value,
        'use_points': usePoints.value ? pointsToUse : 0,
        'gift_card_code': giftCode.value,
        'use_wallet': walletToUse,
        if (pin.value case final p? when !pickupMode) ...{'latitude': p.latitude, 'longitude': p.longitude},
        'accept_terms': true,
        'expected_amount_due': ?q?.amountDue, // the total on the button: a changed bag or price is refused (409)
        'expected_total': ?q?.total, // and the total above it, which "nothing to pay" would hide
      });
      final number = '${order['order_number']}', token = '${order['order_token']}';
      keepOrderToken(number, token);
      CartService.to.placed();
      _placed = true; // the draft goes with it
      unawaited(AuthService.to.loadMe());
      final paid = cod || order['payment_status'] == 'paid';
      final problem = paid ? null : await PaymentScreen.pay(number, payment.value);
      Get.offNamed(AppRoutes.order, arguments: (number: number, fresh: true, unpaid: problem != null));
      if (problem != null) showToast(problem.isEmpty ? t('bag.failed') : problem, error: true);
    } on ApiError catch (e) {
      _attempt = '';
      errors.assignAll(e.fields);
      summary.value = e.message.isEmpty ? t('bag.failed') : e.message;
      _showProblem();
      // Sold out, a cut-off passed, the total changed: the page shows what's true now.
      unawaited(requote());
      unawaited(CartService.to.load());
      // Admin turned the check on since this page opened: confirm the number now; the next tap places the order.
      if (e.code == 'phone_not_verified') unawaited(_confirmPhone());
    } catch (_) {
      // Still no answer after asking again with the same key: the order may exist. The key stays, so the next tap
      // finds that order instead of placing a second one; the bag reloads to show if it went through.
      summary.value = t('app.orderUnsure');
      unawaited(CartService.to.load());
    } finally {
      busy.value = false;
    }
  }

  /// Places the order with this attempt's key. A slow or dropped answer is asked again with the same key (the API
  /// hands back the order if the first try placed it), and "still being placed" is waited out, so a shopper is never
  /// told it failed while the order goes through.
  Future<Map<String, dynamic>> _send(Map<String, Object?> body) async {
    for (var tries = 0; ; tries++) {
      try {
        final order = await ApiService.to.post('/api/v1/store/orders', body, {'Idempotency-Key': _attempt});
        return Map<String, dynamic>.from(order as Map);
      } on ApiError catch (e) {
        if (e.code != 'order_in_progress' || tries >= 10) rethrow;
        await Future<void>.delayed(const Duration(seconds: 2));
      } catch (_) {
        if (tries >= 1) rethrow;
      }
    }
  }

  Future<void> applyCoupon() async {
    if (couponInput.text.trim().isEmpty) return;
    couponError.value = await CartService.to.applyCoupon(couponInput.text);
    if (couponError.value.isEmpty) couponInput.clear();
    await requote();
  }

  Future<void> removeCoupon() async {
    await CartService.to.removeCoupon();
    await requote();
  }

  void removeGift() {
    giftInput.clear();
    giftCode.value = '';
  }

  var _redeeming = false; // a double tap would send the card twice and say it was used up

  /// Signed in: the gift card goes into the wallet and is used at once. A guest's code pays this order.
  Future<void> applyGift() async {
    final code = giftInput.text.trim();
    if (code.isEmpty || _redeeming) return;
    giftError.value = '';
    if (!AuthService.to.signedIn) {
      giftCode.value = code;
      return;
    }
    _redeeming = true;
    try {
      await ApiService.to.post('/api/v1/store/me/wallet/redeem', {'code': code});
      giftInput.clear();
      switchWallet(true);
      await requote();
      showWalletAmount(); // with the card's money in it
    } on ApiError catch (e) {
      giftError.value = e.message.isEmpty ? t('bag.failed') : e.message;
    } catch (_) {
      giftError.value = t('bag.failed');
    } finally {
      _redeeming = false;
    }
  }
}
