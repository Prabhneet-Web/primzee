import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/item_photo.dart';

/// One piece of an order in a picture: in a circle on an order's card, square with round corners on its page; [badge]
/// sits on its corner ("2" of it, "+2" more).
class OrderPic extends StatelessWidget {
  const OrderPic(this.item, {super.key, required this.size, this.round = false, this.badge = ''});

  /// The order's line as the API sends it.
  final Map item;
  final double size;
  final bool round;
  final String badge;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox.square(
      dimension: size,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            child: ItemPhoto(
              kind: '${item['product_kind'] ?? 'lenses'}',
              hex: '${item['color_hex']}',
              image: '${item['image_url'] ?? ''}',
              size: size,
              round: round,
            ),
          ),
          if (badge.isNotEmpty)
            PositionedDirectional(
              top: round ? null : -7,
              bottom: round ? -2 : null,
              end: round ? -4 : -7,
              child: Container(
                constraints: const BoxConstraints(minWidth: 24, minHeight: 24),
                padding: const EdgeInsets.symmetric(horizontal: 6),
                alignment: Alignment.center,
                decoration: ShapeDecoration(
                  color: c.accent,
                  shape: StadiumBorder(
                    side: BorderSide(color: c.background, width: round ? 2 : 0),
                  ),
                ),
                child: Text(
                  badge,
                  textDirection: TextDirection.ltr,
                  textScaler: TextScaler.noScaling, // it sits on a picture
                  style: context.text.labelSmall.copyWith(color: c.onCta, fontWeight: FontWeight.w600, height: 1),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
