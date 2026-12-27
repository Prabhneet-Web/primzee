import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/net_image.dart';

/// The banner staff place over the shop (Admin › Banners › "Shop: header"): its phone picture, or its words on a
/// plum strip. Opens its link.
class ShopBannerStrip extends StatelessWidget {
  const ShopBannerStrip(this.banner, {super.key});

  final ShopBanner banner;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, image = banner.phoneImage.isNotEmpty ? banner.phoneImage : banner.image;
    return Material(
      color: c.plum,
      borderRadius: BorderRadius.circular(AppRadius.panel),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: banner.link.isEmpty ? null : () => AppRoutes.openLink(banner.link),
        child: image.isNotEmpty
            ? AspectRatio(aspectRatio: 3, child: NetImage(image, label: banner.title))
            : Ink(
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                decoration: const BoxDecoration(
                  gradient: RadialGradient(
                    center: Alignment.topRight,
                    radius: 3.2,
                    colors: [Color(0xFF8C4C7C), Color(0xFF5A2D4E), Color(0xFF3A1C33)],
                    stops: [0, .55, 1],
                  ),
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 28),
                  child: Row(
                    spacing: 16,
                    children: [
                      Expanded(
                        child: Text(
                          banner.title,
                          style: context.text.titleMedium.copyWith(color: c.onBand, fontWeight: FontWeight.w600),
                        ),
                      ),
                      if (banner.link.isNotEmpty) Icon(AppIcons.arrowForward, size: 18, color: c.onBand),
                    ],
                  ),
                ),
              ),
      ),
    );
  }
}
