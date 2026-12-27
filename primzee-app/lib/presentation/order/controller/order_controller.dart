import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/order_tokens.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/feedback.dart';

/// One order: its state (waiting for the payment to land after the gateway), what's in it, where it goes, and what
/// the shopper can do: pay again, buy again, cancel, return unopened boxes, review what arrived.
class OrderController extends GetxController {
  OrderController(this.number, {this.fresh = false});

  final String number;

  /// Just placed: the page thanks the shopper.
  final bool fresh;

  final order = Rxn<Map<String, dynamic>>();
  final failed = false.obs;
  final busy = false.obs;

  /// Still unpaid once the wait for the gateway is over: the payment page was most likely closed (offer to pay).
  final unpaid = false.obs;

  // The return form.
  final returning = <String, int>{}.obs;
  final reason = RxnString();
  final details = TextEditingController();
  final unopened = false.obs;
  final refundTo = 'original'.obs;
  // Paid in cash, refunded "the way I paid": a bank transfer, so where to.
  final bankName = TextEditingController();
  final iban = TextEditingController();

  bool get paidCash => order.value?['payment_method'] == 'cash_on_delivery';

  // The review form.
  final rating = 0.obs;
  final reviewTitle = TextEditingController();
  final reviewBody = TextEditingController();

  Timer? _poll;
  int _tries = 0;
  late bool _paid = fresh; // back from the payment page: its answer may be a moment away

  Map<String, String> get _token => {'X-Order-Token': ?orderToken(number)};

  @override
  void onInit() {
    super.onInit();
    load();
  }

  @override
  void onClose() {
    _poll?.cancel();
    details.dispose();
    bankName.dispose();
    iban.dispose();
    reviewTitle.dispose();
    reviewBody.dispose();
    if (_prescriptions != null) Get.delete<PrescriptionsController>(tag: 'order-$number');
    super.onClose();
  }

  Future<void> load() async {
    _poll?.cancel(); // one look at a time (a load from Pay now or a pull to refresh replaces the waiting one)
    try {
      order.value = Map<String, dynamic>.from(
        await ApiService.to.get('/api/v1/store/orders/$number', headers: _token) as Map,
      );
      failed.value = false;
    } catch (_) {
      failed.value = order.value == null;
    }
    // The gateway tells the API by webhook, moments after the shopper is back: look again for about a minute, also
    // after a look that failed.
    if (order.value?['order_status'] == 'pending_payment' && !isClosed) {
      // Pay now waits for that, so nobody pays twice; an order only opened from the list has it at once.
      if (!_paid || _tries >= 20) unpaid.value = true;
      if (_tries++ < 20) _poll = Timer(const Duration(seconds: 3), load);
    }
  }

  /// A new payment page for an order still waiting for its payment, as the website's "Pay now". The API refuses once
  /// the order ran out of time; the page then shows it as it is.
  Future<void> payNow() async {
    await _act(() async {
      final back = '${ApiService.site}/${WordsService.to.locale.value.languageCode}/order/$number';
      final session = await ApiService.to.post('/api/v1/store/orders/$number/payments', {
        'payment_method': '${order.value?['payment_method'] ?? 'card'}',
        'return_url': back,
      }, _token);
      unpaid.value = false;
      await PaymentScreen.open('${(session as Map)['redirect_url']}', back);
    });
    _tries = 0; // look again for about a minute
    _paid = true;
    await load();
  }

  /// The card was refused and cash on delivery is offered for this total: the same boxes back in the bag, then
  /// checkout with it chosen (as the website's "Pay on delivery instead"). Not for prescription glasses: made for
  /// one person, they're paid online.
  bool get canPayCash {
    final config = ConfigService.to.config;
    final limit = num.tryParse('${config['cod_max_order_amount']}') ?? 0;
    final items = order.value?['items'] as List? ?? const [];
    return !items.any((i) => i['lenses'] != null) &&
        (config['payment_methods'] as List? ?? const []).contains('cash_on_delivery') &&
        (num.tryParse('${order.value?['total']}') ?? 0) + (num.tryParse('${config['cod_fee_amount']}') ?? 0) <= limit;
  }

  /// A refused card ends the order, so trying again is a new one: the same boxes and code, then checkout.
  Future<void> payAgain([String? method]) async {
    if (!await buyAgain(missing: true)) return; // sold out since: said, and she stays here
    final code = order.value?['coupon_code'];
    if (code is String && code.isNotEmpty) {
      final problem = await CartService.to.applyCoupon(code); // the order's code goes back on, or we say why not
      if (problem.isNotEmpty) showToast(problem, error: true);
    }
    if (CartService.to.cart.value?.lines.isNotEmpty ?? false) {
      CheckoutController.refill(order.value ?? const {});
      Get.toNamed(AppRoutes.checkout, arguments: method);
    }
  }

  /// The order's boxes back in the bag, or only the `missing` ones (trying to pay a second time). False: not added.
  Future<bool> buyAgain({bool missing = false}) async {
    if (CartService.to.busy.value) return false; // a double tap would put everything in the bag twice
    final had = {if (missing) ...?CartService.to.cart.value?.lines.map((l) => l.sku)};
    final items = [
      for (final i in order.value?['items'] as List? ?? const [])
        if (!had.contains('${i['sku_code']}'))
          {
            'sku_code': '${i['sku_code']}',
            'quantity': (i['quantity'] as num).toInt(),
            // Glasses come back with the same lenses and prescription, not as a bare frame.
            if (i['lenses'] case final Map l)
              'lenses': {
                for (final k in const ['use', 'package_id', 'extra_ids', 'prescription_id']) k: l[k],
              },
          },
    ];
    if (items.isEmpty ? had.isEmpty : !await CartService.to.add(items)) return false;
    Get.until((route) => route.isFirst);
    MainNavigationController.to.tab.value = MainNavigationController.bag;
    return true;
  }

  /// Refunded to a wallet still under staff's minimum, the money can't pay yet: said beside that choice (as the
  /// website). Empty when it's fine, or offline (the wallet page says the rule).
  Future<String> walletMinNote() async {
    try {
      final w = await ApiService.to.get('/api/v1/store/me/wallet') as Map;
      final o = order.value ?? const {};
      num n(Object? v) => num.tryParse('${v ?? ''}') ?? 0;
      final elsewise = n(o['total']) - n(o['wallet_amount']) - n(o['gift_card_amount']);
      return n(w['min_use']) > n(w['balance']) + elsewise
          ? t('order.refundWalletMin', {'least': money(w['min_use'])})
          : '';
    } catch (_) {
      return '';
    }
  }

  final walletNote = ''.obs;

  Future<void> cancel(String to) => _act(() async {
    order.value = Map<String, dynamic>.from(
      await ApiService.to.post('/api/v1/store/orders/$number/cancel', {'reason': '', 'refund_to': to}, _token) as Map,
    );
    unawaited(Get.find<AccountController>().load()); // the Account tab: its order on the way, a refund to the wallet
    showToast(t('order.cancelled'));
  });

  /// Boxes of a line already on a return (a rejected one gives them back), as the API counts them.
  int onReturn(String lineKey) => [
    for (final r in order.value?['returns'] as List? ?? const [])
      if (r['return_status'] != 'rejected')
        for (final i in r['items'] as List)
          if (i['line_key'] == lineKey) (i['quantity'] as num).toInt(),
  ].fold(0, (a, b) => a + b);

  Future<void> sendReturn() async {
    final items = [
      for (final e in returning.entries)
        if (e.value > 0) {'sku_code': e.key, 'quantity': e.value},
    ];
    if (items.isEmpty) return showToast(t('order.returnNone'), error: true);
    if (reason.value == null) return showToast(t('order.returnChoose'), error: true);
    await _act(() async {
      final sent = await ApiService.to.post('/api/v1/store/orders/$number/returns', {
        'items': items,
        'reason_code': reason.value,
        'reason': details.text.trim(),
        'unopened': unopened.value,
        'refund_to': refundTo.value,
        'refund_account_name': bankName.text.trim(),
        'refund_iban': iban.text.trim(),
      }, _token);
      Get.back();
      showToast(t('order.returnSent', {'n': '${(sent as Map)['return_number'] ?? ''}'}));
      await load();
    });
  }

  Future<void> sendReview(String sku) async {
    if (rating.value == 0) return showToast(t('order.reviewRatingMissing'), error: true);
    await _act(() async {
      await ApiService.to.post('/api/v1/store/orders/$number/reviews', {
        'sku_code': sku,
        'rating': rating.value,
        'review_title': reviewTitle.text.trim(),
        'review_body': reviewBody.text.trim(),
      }, _token);
      Get.back();
      showToast(t('order.reviewThanks'));
      await load();
    });
  }

  /// The optician asked about the prescription for these glasses: the shopper corrects it (the form, agreeing to its
  /// use for glasses), then it goes back to them, as the website's GlassesLine. Signed out, they sign in first (a
  /// prescription is kept in the account).
  Future<void> fixPrescription(Map lenses) async {
    if (!AuthService.to.signedIn) {
      Get.toNamed(AppRoutes.signIn);
      return;
    }
    final rx = _prescriptions ?? Get.put<PrescriptionsController>(PrescriptionsController(), tag: 'order-$number');
    _prescriptions = rx;
    await rx.load();
    await rx.edit(
      rx.items.where((p) => p['id'] == lenses['prescription_id']).firstOrNull,
      true,
      (saved) => _act(() async {
        await ApiService.to.post('/api/v1/store/orders/$number/glasses/${lenses['job_id']}/answer', {
          'prescription_id': saved['id'],
        }, _token);
        showToast(t('order.lensAnswerSent'));
        await load();
      }),
    );
  }

  /// The prescription form's, made when first needed and kept until the order closes (its sheet may still be
  /// closing when the answer is sent).
  PrescriptionsController? _prescriptions;

  Future<void> _act(Future<void> Function() call) async {
    busy.value = true;
    try {
      await call();
    } on ApiError catch (e) {
      showToast(e.fields.values.firstOrNull ?? (e.message.isEmpty ? t('bag.failed') : e.message), error: true);
    } catch (_) {
      showToast(t('bag.failed'), error: true);
    } finally {
      busy.value = false;
    }
  }
}
