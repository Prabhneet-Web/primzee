import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:webview_flutter_wkwebview/webview_flutter_wkwebview.dart';

import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/events.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/feedback.dart';

/// The camera try-on (PRIMZEE's own, hosted) full screen in a WebView. It talks over the `VTO` channel:
/// `vto:ready` (counted as a try-on opened), `vto:addToCart` {sku, lens} (in the bag when there's nothing to choose,
/// else its page at the choice, as the website does) and `vto:close`. Only the try-on's own address may load, and only
/// it may use the camera.
class TryOnController extends GetxController {
  TryOnController(this.sku);

  /// The shade to start on; the first lens bestseller the try-on has when none, as the website's Try on link.
  final String? sku;

  /// Per build: `--dart-define=VTO_URL=https://tryon.primzee.com`.
  static const base = String.fromEnvironment('VTO_URL', defaultValue: 'http://localhost:5180');

  late final WebViewController web;
  final cameraRefused = false.obs;

  /// While the try-on opens (a loader on black, never a blank white page), and when it couldn't (Try again).
  final loading = true.obs, failed = false.obs;

  String get _sku {
    if (sku != null) return sku!;
    for (final p in ShopService.to.lenses) {
      for (final v in p.variants) {
        if (v.tryOn) return v.code;
      }
    }
    return '';
  }

  Uri get address {
    final client = (ConfigService.to.config['vto'] as Map?)?['client_code'] ?? 'primzee';
    // The try-on's start screen in the app's language: PRIMZEE's Arabic one is at /c/<client>/ar/.
    final lang = WordsService.to.isArabic ? 'ar/' : '';
    return Uri.parse('$base/c/$client/$lang').replace(queryParameters: {if (_sku.isNotEmpty) 'sku': _sku});
  }

  @override
  void onInit() {
    super.onInit();
    final params = WebViewPlatform.instance is WebKitWebViewPlatform
        ? WebKitWebViewControllerCreationParams(
            allowsInlineMediaPlayback: true, // otherwise iOS opens the camera full screen
            mediaTypesRequiringUserAction: const <PlaybackMediaTypes>{},
          )
        : const PlatformWebViewControllerCreationParams();
    final host = address.host;
    web =
        WebViewController.fromPlatformCreationParams(
            params,
            onPermissionRequest: (r) => r.types.contains(WebViewPermissionResourceType.camera) ? r.grant() : r.deny(),
          )
          ..setJavaScriptMode(JavaScriptMode.unrestricted)
          ..setBackgroundColor(const Color(0xFF000000))
          ..addJavaScriptChannel('VTO', onMessageReceived: (m) => _message(jsonDecode(m.message) as Map))
          ..setNavigationDelegate(
            NavigationDelegate(
              onNavigationRequest: (r) =>
                  Uri.parse(r.url).host == host ? NavigationDecision.navigate : NavigationDecision.prevent,
              onPageFinished: (_) => loading.value = false,
              onWebResourceError: (e) {
                if (e.isForMainFrame ?? true) {
                  loading.value = false;
                  failed.value = true;
                }
              },
            ),
          );
    if (web.platform case final AndroidWebViewController android) android.setMediaPlaybackRequiresUserGesture(false);
    _open();
  }

  /// Android: the app must hold the camera permission before its WebView can pass it on (asked only here).
  Future<void> _open() async {
    if (Platform.isAndroid) {
      final granted = await const MethodChannel('primzee/camera').invokeMethod<bool>('ask') ?? false;
      cameraRefused.value = !granted;
    }
    await web.loadRequest(address);
  }

  Future<void> retry() async {
    failed.value = false;
    loading.value = true;
    await web.loadRequest(address);
  }

  bool _added = false;

  Future<void> _message(Map m) async {
    switch (m['type']) {
      case 'vto:ready':
        count('tryon_open');
      case 'vto:addToCart':
        if (_added) return;
        _added = true;
        // A double tap's second tap must fall on the try-on: while it slides away it takes none, and that tap went to
        // the product page's Add to bag, in the same place.
        await Future<void>.delayed(const Duration(milliseconds: 350));
        final code = '${m['sku']}', lens = m['lens'];
        final product = ShopService.to.products.where((p) => p.variants.any((v) => v.code == code)).firstOrNull;
        if (Get.currentRoute == AppRoutes.tryOn) Get.back(); // not closed meanwhile (its X, the phone's Back)
        if (product == null) return showToast(t('tryOn.unavailable'), error: true);
        // The try-on shows optical frames with tinted lenses too; the shop sells them as they come.
        final tinted = lens != null && lens != 'clear' && product.attr('glasses_type')?.value == 'optical';
        CartService.to.addOne(product, code, fromTryOn: true, tinted: tinted);
      case 'vto:close':
        if (Get.currentRoute == AppRoutes.tryOn) Get.back();
      case 'vto:privacy': // the start screen's privacy policy link: the app's own page, over the try-on
        Get.toNamed(AppRoutes.page, arguments: 'privacy');
    }
  }
}
