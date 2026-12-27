import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/logo.dart';

/// The gift card as it will arrive, and after paying as it was sent: the website's plum card with a band of light
/// across it, the value, who it's for, the first lines of the message and the day it goes. Hidden from screen
/// readers, as on the website: the form around it says the same in words.
class GiftCardPreview extends StatelessWidget {
  const GiftCardPreview({super.key, required this.amount, this.name = '', this.message = '', this.sendOn});

  final Object? amount;
  final String name, message;

  /// The day it's emailed (an ISO date), shown in the corner.
  final String? sendOn;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, soft = c.onBand.withValues(alpha: .8);
    final radius = BorderRadius.circular(AppRadius.panel);
    return ExcludeSemantics(
      child: LayoutBuilder(
        // A card's shape (1.6 : 1), growing taller only when large text needs the room.
        builder: (context, box) => Container(
          constraints: BoxConstraints(minHeight: box.maxWidth / 1.6),
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            borderRadius: radius,
            border: Border.all(color: c.glassEdge),
            gradient: const RadialGradient(
              center: AlignmentDirectional.topEnd,
              radius: 1.3,
              colors: AppColors.plumGlow,
              stops: [0, .46, 1],
            ),
            boxShadow: const [BoxShadow(color: Color(0x4D5A2D4E), blurRadius: 32, offset: Offset(0, 14))],
          ),
          // The light catching it, as on foil.
          foregroundDecoration: BoxDecoration(
            borderRadius: radius,
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0x00FFFFFF), Color(0x12FFFFFF), Color(0x00FFFFFF)],
              stops: [.3, .48, .62],
            ),
          ),
          child: IntrinsicHeight(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Logo(onBand: true),
                    const Spacer(),
                    Icon(AppIcons.gift, color: soft, size: 22),
                  ],
                ),
                const Spacer(),
                if (message.trim().isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text(
                    '“${message.trim()}”',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: context.text.titleMedium.copyWith(
                      fontFamily: 'PlayfairDisplay',
                      fontStyle: context.italic,
                      fontWeight: FontWeight.w400,
                      color: soft,
                    ),
                  ),
                  const SizedBox(height: 10),
                ],
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  spacing: 12,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // The value fades to the new one as it's chosen (at once with reduced motion).
                          AnimatedSwitcher(
                            duration: MediaQuery.disableAnimationsOf(context)
                                ? Duration.zero
                                : const Duration(milliseconds: 220),
                            child: FittedBox(
                              key: ValueKey(amount),
                              fit: BoxFit.scaleDown,
                              alignment: AlignmentDirectional.centerStart,
                              child: Text(
                                money(amount),
                                style: context.text.displaySmall.copyWith(
                                  color: c.onBand,
                                  fontFeatures: const [FontFeature.liningFigures(), FontFeature.tabularFigures()],
                                ),
                              ),
                            ),
                          ),
                          Text(
                            name.trim().isEmpty ? t('gift.previewAnyone') : t('gift.previewFor', {'name': name.trim()}),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.text.bodyMedium.copyWith(color: soft, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                    ),
                    if (sendOn != null)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        spacing: 6,
                        children: [
                          Icon(AppIcons.envelope, color: soft, size: 16),
                          Text(
                            day(sendOn),
                            style: context.text.bodySmall.copyWith(color: soft, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
