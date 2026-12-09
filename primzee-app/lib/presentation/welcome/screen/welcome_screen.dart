import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/presentation/welcome/controller/welcome_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/wordmark.dart';

/// The first time the app opens: full-screen slides as the home hero (photo, dark fade, headline), swiped or tapped
/// through with Next, Skip at the top. Dark in both appearances, as the hero band.
class WelcomeScreen extends GetView<WelcomeController> {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, still = MediaQuery.disableAnimationsOf(context);
    final arabic = WordsService.to.isArabic, slides = controller.slides;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: c.band,
        body: Stack(
          fit: StackFit.expand,
          children: [
            PageView.builder(
              controller: controller.pages,
              itemCount: slides.length,
              onPageChanged: (i) => controller.index.value = i,
              itemBuilder: (context, i) => _slide(context, slides[i]),
            ),
            SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(AppSpace.screen, 8, 8, 20),
                child: Obx(
                  () => Column(
                    children: [
                      Row(
                        children: [
                          // The logo gives way to Skip with the biggest text sizes.
                          Expanded(
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: AlignmentDirectional.centerStart,
                              child: Wordmark(color: c.onBand),
                            ),
                          ),
                          // On the last slide Start shopping says the same.
                          if (!controller.last)
                            TextButton(
                              onPressed: controller.done,
                              style: TextButton.styleFrom(foregroundColor: c.onBand, minimumSize: const Size(64, 48)),
                              child: Text(caps(t('app.welcome.skip'))),
                            ),
                        ],
                      ),
                      const Spacer(),
                      Padding(
                        padding: const EdgeInsetsDirectional.only(end: AppSpace.screen - 8),
                        child: Row(
                          children: [
                            Semantics(
                              label: t('app.welcome.position', {
                                'n': controller.index.value + 1,
                                'total': slides.length,
                              }),
                              excludeSemantics: true,
                              child: Row(
                                spacing: 6,
                                children: [
                                  for (var i = 0; i < slides.length; i++)
                                    AnimatedContainer(
                                      duration: still ? Duration.zero : const Duration(milliseconds: 220),
                                      width: i == controller.index.value ? 22 : 8,
                                      height: 8,
                                      decoration: BoxDecoration(
                                        color: c.onBand.withValues(alpha: i == controller.index.value ? 1 : .4),
                                        borderRadius: BorderRadius.circular(AppRadius.pill),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            const Spacer(),
                            FilledButton(
                              onPressed: () => controller.next(still: still),
                              style: FilledButton.styleFrom(
                                backgroundColor: c.onBand,
                                foregroundColor: c.band,
                                minimumSize: const Size(132, 54),
                                padding: const EdgeInsets.symmetric(horizontal: 26),
                              ),
                              child: Text(
                                caps(t(controller.last ? 'app.welcome.start' : 'app.welcome.next')),
                                style: TextStyle(letterSpacing: arabic ? 0 : 1.6),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _slide(BuildContext context, ShopBanner slide) {
    final c = context.colors, bottom = MediaQuery.paddingOf(context).bottom;
    return Stack(
      fit: StackFit.expand,
      children: [
        // The headline says what the picture is for; the picture itself only decorates.
        NetImage(slide.phoneImage, alignment: const Alignment(0, -.3)),
        DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                Colors.black.withValues(alpha: .42),
                Colors.transparent,
                Colors.transparent,
                c.band.withValues(alpha: .84),
                c.band,
              ],
              stops: const [0, .18, .46, .76, 1],
            ),
          ),
        ),
        Positioned(
          left: AppSpace.screen,
          right: AppSpace.screen,
          bottom: bottom + 104, // above the dots and Next
          child: MediaQuery.withClampedTextScaling(
            maxScaleFactor: 1.3,
            child: Semantics(
              header: true,
              child: Text(
                slide.title,
                maxLines: 5, // the longest headline Admin allows still clears the logo on a small phone
                overflow: TextOverflow.ellipsis,
                style: context.text.displayLarge.copyWith(color: c.onBand, fontSize: 38),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
