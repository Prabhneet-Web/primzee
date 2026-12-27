import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/about/controller/about_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/about_eyes.dart';
import 'package:primzee/widgets/about_numbers.dart';
import 'package:primzee/widgets/eye_open.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/rich_words.dart';

/// About PRIMZEE, as the website's: the photo staff chose from edge to edge, the title with the two ways on, the shop
/// in numbers, the philosophy and three principles; it ends on real eyes over plum, with the quote.
class AboutScreen extends GetView<AboutController> {
  const AboutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, image = t('media.aboutStory');
    final top = MediaQuery.paddingOf(context).top, reading = context.text.bodyLarge.copyWith(color: c.textSecondary);
    final explore = FilledButton.icon(
      onPressed: () => MainNavigationController.to.open(MainNavigationController.shop),
      iconAlignment: IconAlignment.end,
      icon: const Icon(AppIcons.arrowForward, size: 18),
      label: Text(t('about.explore')),
    );
    final back = IconButton(
      onPressed: Get.back,
      icon: const Icon(AppIcons.back, size: 22),
      tooltip: MaterialLocalizations.of(context).backButtonTooltip,
    );
    return Obx(() {
      final solid = controller.solid.value || image.isEmpty;
      return Scaffold(
        extendBodyBehindAppBar: true,
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          shape: const Border(),
          // White over the photo, by day too.
          systemOverlayStyle: solid && c.isDay ? SystemUiOverlayStyle.dark : SystemUiOverlayStyle.light,
          flexibleSpace: solid
              ? Glass(
                  shape: Border(bottom: BorderSide(color: c.line)),
                  child: const SizedBox.expand(),
                )
              : null,
          title: solid ? Text(t('about.eyebrow')) : null,
          leading: Padding(
            padding: const EdgeInsetsDirectional.only(start: 8),
            child: Center(
              // On its own glass only over the photo.
              child: solid ? back : Glass(shape: const CircleBorder(), child: back),
            ),
          ),
        ),
        body: SingleChildScrollView(
          controller: controller.scroll,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (image.isEmpty)
                SizedBox(height: top + kToolbarHeight)
              else
                EyeOpen(
                  time: const Duration(seconds: 1),
                  child: ClipRect(
                    child: SizedBox(
                      height: MediaQuery.sizeOf(context).width / 1.2 + top,
                      child: TweenAnimationBuilder<double>(
                        // It settles as it opens; never quite to 1, which would show a pale line on the photo's edge.
                        tween: Tween(begin: MediaQuery.disableAnimationsOf(context) ? 1.03 : 1.2, end: 1.03),
                        duration: AppMotion.of(context, const Duration(milliseconds: 1800)),
                        curve: AppMotion.open,
                        builder: (_, scale, photo) =>
                            Transform.scale(scale: scale, alignment: Alignment.centerLeft, child: photo),
                        child: NetImage(image, label: t('about.alt'), alignment: const Alignment(-.2, -.3)),
                      ),
                    ),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(AppSpace.screen, 28, AppSpace.screen, 40),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Eyebrow(t('about.eyebrow')),
                    const SizedBox(height: 10),
                    Semantics(header: true, child: RichWords(t('about.title'), style: context.text.displaySmall)),
                    const SizedBox(height: 12),
                    Text(t('about.lede'), style: reading),
                    const SizedBox(height: 20),
                    explore,
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: () => MainNavigationController.to.open(MainNavigationController.tryOn),
                      icon: const Icon(AppIcons.camera, size: 18),
                      label: Text(t('nav.tryOn')),
                    ),
                    const SizedBox(height: 24),
                    AboutNumbers(controller, key: controller.numbers),
                    const SizedBox(height: 32),
                    Eyebrow(t('about.philosophy')),
                    const SizedBox(height: 10),
                    Semantics(header: true, child: RichWords(t('about.heading'), style: context.text.headlineLarge)),
                    const SizedBox(height: 16),
                    Text(t('about.p1'), style: reading.copyWith(height: 1.75)),
                    const SizedBox(height: 16),
                    Text(t('about.p2'), style: reading.copyWith(height: 1.75)),
                    for (final (title, text, icon) in [
                      (t('about.craft1'), t('about.craft1Text'), AppIcons.camera),
                      (t('about.craft2'), t('about.craft2Text'), AppIcons.check),
                      (t('about.craft3'), t('about.craft3Text'), AppIcons.shieldCheck),
                    ])
                      Padding(
                        padding: const EdgeInsets.only(top: 32),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          spacing: 16,
                          children: [
                            Icon(icon, size: 24, color: c.accent),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                spacing: 4,
                                children: [
                                  Text(title, style: context.text.headlineSmall),
                                  Text(text, style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
              // The website's plum, by day and at night.
              Theme(
                data: AppTheme.night(arabic: WordsService.to.isArabic),
                child: Builder(
                  builder: (dark) => ColoredBox(
                    color: c.plum,
                    child: Column(
                      children: [
                        AboutEyes(controller),
                        Padding(
                          padding: EdgeInsets.fromLTRB(
                            AppSpace.screen,
                            32,
                            AppSpace.screen,
                            48 + MediaQuery.paddingOf(context).bottom,
                          ),
                          child: Column(
                            spacing: 18,
                            children: [
                              RichWords(
                                t('about.quote'),
                                dark: true,
                                textAlign: TextAlign.center,
                                style: dark.text.displayMedium,
                              ),
                              Eyebrow(t('about.signature')),
                              explore,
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
    });
  }
}
