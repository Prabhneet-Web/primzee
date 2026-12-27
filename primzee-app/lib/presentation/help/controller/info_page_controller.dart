import 'package:get/get.dart';

import 'package:primzee/presentation/help/controller/help_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';

/// One published page: its title and sections, in the shopper's language.
class InfoPageController extends GetxController {
  InfoPageController(this.slug);

  final String slug;
  final page = Rxn<Map<String, dynamic>>();
  final failed = false.obs;

  /// Known before the page is here when it was opened from the list of pages.
  String get title =>
      page.value?['title'] as String? ??
      (Get.isRegistered<HelpController>()
              ? Get.find<HelpController>().items.where((p) => p['slug'] == slug).firstOrNull
              : null)?['title']
          as String? ??
      '';

  @override
  void onInit() {
    super.onInit();
    ever(WordsService.to.locale, (_) => load());
    load();
  }

  Future<void> load() async {
    try {
      page.value = Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/pages/$slug') as Map);
      failed.value = false;
    } catch (_) {
      failed.value = page.value == null;
    }
  }
}
