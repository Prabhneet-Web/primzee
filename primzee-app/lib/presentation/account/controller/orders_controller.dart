import 'package:primzee/presentation/account/controller/list_controller.dart';

/// The shopper's orders, newest first.
class OrdersController extends ListController {
  @override
  String get path => '/api/v1/store/orders';

  /// On its way through: not arrived, not over, and nothing wrong with it (the website's TONE).
  static bool coming(Map order) => !const [
    'delivered',
    'cancelled',
    'returned',
    'partially_returned',
    'payment_failed',
    'pending_payment',
  ].contains(order['order_status']);
}
