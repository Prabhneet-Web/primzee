import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/utils/delivery.dart';

typedef DeliveryChoice = ({
  String code,
  String name,
  String carrier,
  String amount,
  int min,
  int max,
  bool available,
  String note,
});
typedef DeliverySlot = ({int id, String label, bool available});
typedef DeliveryDay = ({String date, List<DeliverySlot> slots});
typedef PickupPoint = ({int id, String name, String address, String hours, String map});

/// The priced bag (`/store/cart`), or a checkout quote (`/store/checkout/quote`), which adds the delivery days,
/// pickup points, rewards and wallet. Amounts stay strings, as the API sends them (no float drift).
class Cart {
  Cart.fromJson(this.json)
    : lines = [for (final l in json['lines'] as List? ?? const []) CartLine.fromJson(l as Map<String, dynamic>)];

  final Map<String, dynamic> json;
  final List<CartLine> lines;

  String _s(String key) => '${json[key] ?? ''}';

  int get itemCount => (json['item_count'] as num?)?.toInt() ?? 0;

  /// Working days to make prescription glasses (a quote's); the delivery dates already include them.
  int get makingDays => (json['making_days'] as num?)?.toInt() ?? 0;
  String get subtotal => _s('subtotal');
  String get discount => _s('discount');
  String get shipping => _s('shipping');
  String get total => _s('total');
  String get amountDue => _s('amount_due');
  String? get coupon => json['coupon_code'] as String?;
  String get couponError => _s('coupon_error');
  int get pointsUsed => (json['points_used'] as num?)?.toInt() ?? 0;
  String get pointsDiscount => _s('points_discount');

  /// The code's money off: the API's discount includes the points, which have their own row.
  num get couponDiscount => (num.tryParse(discount) ?? 0) - (num.tryParse(pointsDiscount) ?? 0);
  String get pointsError => _s('points_error');
  String get giftCardAmount => _s('gift_card_amount');
  String get giftCardError => _s('gift_card_error');
  String get walletAmount => _s('wallet_amount');
  String get walletError => _s('wallet_error');

  /// Cash on delivery fee, already inside `shipping`: shown on its own line.
  String get codFee => _s('cod_fee');
  String? get freeShippingFrom => json['free_shipping_from'] as String?;
  String? get shippingMethod => json['shipping_method_code'] as String?;
  bool get codAvailable => json['cod_available'] == true;

  /// Why cash on delivery isn't offered (over the limit, earlier refused deliveries), in the API's words.
  String get codUnavailableReason => '${json['cod_unavailable_reason'] ?? ''}';

  /// The methods staff switched on that this phone can use (no Apple Pay on Android).
  List<String> get paymentMethods => [
    for (final m in json['payment_methods'] as List? ?? const [])
      if (onThisDevice('$m')) '$m',
  ];

  /// Signed-in shoppers: points to spend and wallet credit, with their limits.
  Map<String, dynamic>? get rewards => json['rewards'] as Map<String, dynamic>?;
  Map<String, dynamic>? get wallet => json['wallet'] as Map<String, dynamic>?;

  List<DeliveryChoice> get shippingOptions => [
    for (final o in json['shipping_options'] as List? ?? const [])
      (
        code: '${o['method_code']}',
        name: '${o['method_name']}',
        carrier: '${o['carrier_code']}',
        amount: '${o['amount']}',
        min: (o['estimated_days_min'] as num?)?.toInt() ?? 0,
        max: (o['estimated_days_max'] as num?)?.toInt() ?? 0,
        available: o['available'] != false,
        note: '${o['note'] ?? ''}',
      ),
  ];

  List<DeliveryDay> get deliveryDays => [
    for (final d in json['delivery_days'] as List? ?? const [])
      (
        date: '${d['date']}',
        slots: [
          for (final s in d['slots'] as List? ?? const [])
            (id: (s['slot_id'] as num).toInt(), label: '${s['slot_label']}', available: s['available'] != false),
        ],
      ),
  ];

  List<PickupPoint> get pickupPoints => [
    for (final p in json['pickup_points'] as List? ?? const [])
      (
        id: (p['id'] as num).toInt(),
        name: '${p['point_name']}',
        address: '${p['address_text'] ?? ''}',
        hours: '${p['opening_hours'] ?? ''}',
        map: '${p['map_url'] ?? ''}',
      ),
  ];
}
