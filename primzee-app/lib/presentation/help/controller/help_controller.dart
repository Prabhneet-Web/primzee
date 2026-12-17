import 'package:primzee/presentation/account/controller/list_controller.dart';

/// The help and legal pages staff publish in Admin (delivery, returns, lens care, terms, privacy…).
class HelpController extends ListController {
  @override
  String get path => '/api/v1/store/pages';
}
