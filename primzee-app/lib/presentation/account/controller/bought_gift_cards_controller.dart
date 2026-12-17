import 'package:primzee/presentation/account/controller/list_controller.dart';

/// The gift cards this shopper bought, each with its code to pass on.
class BoughtGiftCardsController extends ListController {
  @override
  String get path => '/api/v1/store/me/gift-cards';
}
