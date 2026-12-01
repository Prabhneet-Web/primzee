import 'package:primzee/presentation/account/controller/list_controller.dart';

/// The shopper's orders, newest first.
class OrdersController extends ListController {
  @override
  String get path => '/api/v1/store/orders';
}
