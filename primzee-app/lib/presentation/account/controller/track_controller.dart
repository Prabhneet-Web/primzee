import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/order_tokens.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/phone.dart';

/// Track an order without an account: its number and the mobile number used, then the order page.
class TrackController extends GetxController {
  final number = TextEditingController();
  final phone = TextEditingController();
  final error = ''.obs;
  final busy = false.obs;

  Future<void> find() async {
    busy.value = true;
    error.value = '';
    try {
      final order = await ApiService.to.post('/api/v1/store/order-lookup', {
        'order_number': number.text.trim().toUpperCase(),
        'phone_number': e164(phone.text),
      }) as Map;
      keepOrderToken('${order['order_number']}', '${order['order_token']}');
      Get.toNamed(AppRoutes.order, arguments: (number: '${order['order_number']}', fresh: false, unpaid: false));
    } catch (_) {
      error.value = t('track.notFound');
    } finally {
      busy.value = false;
    }
  }

  @override
  void onClose() {
    number.dispose();
    phone.dispose();
    super.onClose();
  }
}
