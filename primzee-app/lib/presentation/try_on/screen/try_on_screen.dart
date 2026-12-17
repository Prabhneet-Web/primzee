import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'package:primzee/presentation/try_on/controller/try_on_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/rich_words.dart';

/// The try-on, full screen on black. Once open it shows its own close button (it sends `vto:close`), so the app adds
/// one only while it opens (a loader) or when it couldn't (Try again), plus a line when the camera was refused.
class TryOnScreen extends GetView<TryOnController> {
  const TryOnScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Obx(
          () => Stack(
            fit: StackFit.expand,
            children: [
              WebViewWidget(controller: controller.web),
              if (controller.loading.value)
                const ColoredBox(
                  color: Colors.black,
                  child: Center(child: CircularProgressIndicator(strokeWidth: 1.5, color: Colors.white)),
                ),
              if (controller.failed.value)
                ColoredBox(
                  color: Colors.black,
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(AppSpace.screen),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        spacing: 14,
                        children: [
                          RichWords(
                            t('error.title'),
                            dark: true,
                            textAlign: TextAlign.center,
                            style: context.text.headlineMedium.copyWith(color: c.onBand),
                          ),
                          Text(
                            t('error.text'),
                            textAlign: TextAlign.center,
                            style: context.text.bodyMedium.copyWith(color: c.bandText),
                          ),
                          OutlinedButton(
                            onPressed: controller.retry,
                            style: OutlinedButton.styleFrom(
                              foregroundColor: c.onBand,
                              side: BorderSide(color: c.bandLine),
                            ),
                            child: Text(caps(t('error.retry'))),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              // The try-on's own close button takes over once it's open; this matches it (same corner, same glass).
              if (controller.loading.value || controller.failed.value)
                PositionedDirectional(
                  top: 12,
                  end: 12,
                  child: IconButton(
                    onPressed: Get.back,
                    tooltip: t('common.close'),
                    style: IconButton.styleFrom(
                      backgroundColor: const Color(0xFF141414),
                      foregroundColor: Colors.white,
                      fixedSize: const Size(48, 48),
                      side: BorderSide(color: c.bandLine),
                    ),
                    icon: const Icon(AppIcons.x, size: 22),
                  ),
                ),
              if (controller.cameraRefused.value)
                PositionedDirectional(
                  start: AppSpace.screen,
                  end: AppSpace.screen,
                  bottom: AppSpace.screen,
                  child: NoticeBox(t('app.cameraRefused')),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
