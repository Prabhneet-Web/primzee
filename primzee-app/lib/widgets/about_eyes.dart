import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/about/controller/about_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/eye_open.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// The eyes About ends on, as the website's: a real close-up in each colour, edge to edge, the next opening over the
/// last as time passes, or at a tap, with its shade's name. Only decoration: screen readers skip it.
class AboutEyes extends StatelessWidget {
  const AboutEyes(this.controller, {super.key});

  final AboutController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final eyes = AboutController.closeUps(ShopService.to);
    if (eyes.length < 2) return const SizedBox.shrink();
    final now = controller.eye.value;
    // The next one is fetched while this one shows.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (context.mounted) _eye(eyes[(now + 1) % eyes.length].url).ahead(context, MediaQuery.sizeOf(context).width);
    });
    return ExcludeSemantics(
      child: Padding(
        padding: const EdgeInsets.only(top: 40),
        child: GestureDetector(
          onTap: () => controller.eye.value++,
          child: AspectRatio(
            key: controller.eyes,
            aspectRatio: 1.15,
            child: Stack(
              fit: StackFit.expand,
              children: [
                // The last one stays under the one that opens.
                for (var n = now == 0 ? 0 : now - 1; n <= now; n++)
                  EyeOpen(
                    key: ValueKey(n),
                    at: const Offset(.5, .5),
                    time: const Duration(milliseconds: 900),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        _eye(eyes[n % eyes.length].url),
                        const DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [Color(0x00140812), Color(0xB3140812)],
                              stops: [.6, 1],
                            ),
                          ),
                        ),
                        Align(
                          alignment: Alignment.bottomCenter,
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                            child: Text(
                              eyes[n % eyes.length].name,
                              style: context.text.headlineSmall.copyWith(
                                fontStyle: context.italic,
                                fontWeight: FontWeight.w400,
                                color: context.colors.onBand,
                              ),
                            ),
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
    );
  });

  /// Its iris in the middle of the box.
  static PlacedPhoto _eye(String url) => PlacedPhoto(url, at: PhotoPoints.irisOf(url).at, width: 1);
}
