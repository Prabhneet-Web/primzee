import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/net_image.dart';

/// The banner staff place over the shop (Admin › Banners › "Shop: header"): its phone picture, or its words on a
/// dark strip. Opens its link.
class ShopBannerStrip extends StatelessWidget {
  const ShopBannerStrip(this.banner, {super.key});

  final ShopBanner banner;

  @override
  Widget build(BuildContext context) {
    final image = banner.phoneImage.isNotEmpty ? banner.phoneImage : banner.image;
    return Material(
      color: context.colors.band,
      borderRadius: BorderRadius.circular(AppRadius.md),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: banner.link.isEmpty ? null : () => AppRoutes.openLink(banner.link),
        child: image.isNotEmpty
            ? AspectRatio(aspectRatio: 2.4, child: NetImage(image, label: banner.title))
            : Padding(
                padding: scale.getPadding(all: AppSpace.lg),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(banner.title, style: context.text.titleMedium.copyWith(color: Colors.white)),
                    ),
                    if (banner.link.isNotEmpty) const Icon(AppIcons.arrowForward, color: Colors.white),
                  ],
                ),
              ),
      ),
    );
  }
}
