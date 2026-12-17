import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/order_tokens.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/load_failed.dart';

/// The payment partner's secure page (card, Apple Pay, Google Pay) inside the app. When it sends the shopper back to
/// the website's order page, the app closes it and shows its own confirmation, which waits for the payment to land.
class PaymentScreen extends StatelessWidget {
  const PaymentScreen({super.key, required this.web, required this.loading, required this.failed, required this.url});

  /// The page, made once when the payment starts (a rebuild must not load it again).
  final WebViewController web;

  /// Until the partner's page has drawn: a thin bar under the title, so a slow page never looks like a blank one.
  final RxBool loading;

  /// The page couldn't load (no signal, the gateway down): our own words and Try again, never the web view's error
  /// page with the gateway's address (R4-A-18).
  final RxBool failed;
  final String url;

  /// The website's address, per build: `--dart-define=SITE_URL=https://primzee.com`.
  static const site = String.fromEnvironment('SITE_URL', defaultValue: 'http://localhost:3000');

  /// Starts the payment and shows the page; returns null once the shopper is back (paid, failed or closed). When the
  /// page can't open (the gateway down, no signal), the reason ("" if none came) for the order page's "Pay now".
  static Future<String?> pay(String number, String method) async {
    final back = '$site/${WordsService.to.locale.value.languageCode}/order/$number';
    try {
      final session = await ApiService.to.post(
        '/api/v1/store/orders/$number/payments',
        {'payment_method': method, 'return_url': back},
        {'X-Order-Token': ?orderToken(number)},
      );
      await open('${(session as Map)['redirect_url']}', back);
      return null;
    } on ApiError catch (e) {
      return e.message;
    } catch (_) {
      return '';
    }
  }

  /// Whether the payment page has sent the shopper back to [back]. Compared as addresses, not text: the web view
  /// writes the host in lower case ("prabhneets-mac-mini.local"), so a text match missed it and the website opened
  /// inside the app.
  static bool isBack(String url, String back) {
    final to = Uri.tryParse(url), want = Uri.parse(back);
    return to != null &&
        to.scheme == want.scheme &&
        to.host.toLowerCase() == want.host.toLowerCase() &&
        to.port == want.port &&
        to.path.startsWith(want.path);
  }

  /// Shows the payment page at [url] until it sends the shopper to [back] (or they close it). Gift cards use it too.
  static Future<void> open(String url, String back) async {
    final loading = true.obs, failed = false.obs;
    var closed = false;
    // Closed once: a page that sends the shopper back twice must not close the order page under it too.
    void close() {
      if (closed) return;
      closed = true;
      Get.back();
    }

    final web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageFinished: (_) => loading.value = false,
          onWebResourceError: (error) {
            if (error.isForMainFrame ?? true) {
              failed.value = true;
              loading.value = false;
            }
          },
          onNavigationRequest: (request) {
            if (!isBack(request.url, back)) return NavigationDecision.navigate;
            close();
            return NavigationDecision.prevent;
          },
          // A redirect the step above didn't see (the gateway's 302 after Pay): close as soon as the address is ours.
          onUrlChange: (change) {
            if (change.url != null && isBack(change.url!, back)) close();
          },
        ),
      )
      ..loadRequest(Uri.parse(url));
    await Get.to(() => PaymentScreen(web: web, loading: loading, failed: failed, url: url));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: Text(caps(t('checkout.secure')), style: context.text.labelMedium),
        actions: [IconButton(onPressed: Get.back, icon: const Icon(AppIcons.x), tooltip: t('common.close'))],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(2),
          child: Obx(() => loading.value ? const LinearProgressIndicator(minHeight: 2) : const SizedBox(height: 2)),
        ),
      ),
      body: Obx(
        () => failed.value
            ? LoadFailed(
                onRetry: () {
                  failed.value = false;
                  loading.value = true;
                  web.loadRequest(Uri.parse(url));
                },
              )
            : WebViewWidget(controller: web),
      ),
    );
  }
}
