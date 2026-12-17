import 'package:get_storage/get_storage.dart';

/// A guest's orders are opened with the private token the API gave at placing (the website keeps the same per
/// browser). Kept on the phone so the confirmation and order pages work without an account.
void keepOrderToken(String number, String token) {
  final box = GetStorage();
  box.write('order_tokens', {...Map<String, dynamic>.from(box.read<Map>('order_tokens') ?? const {}), number: token});
}

String? orderToken(String number) => (GetStorage().read<Map>('order_tokens') ?? const {})[number] as String?;
