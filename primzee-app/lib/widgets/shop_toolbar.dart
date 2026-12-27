import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/widgets/eye_clipper.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/widgets/ink_tabs.dart';
import 'package:primzee/widgets/option_pic.dart';
import 'package:primzee/widgets/shop_filters_sheet.dart';
import 'package:primzee/widgets/sort_sheet.dart';

/// The one slim row that stays in reach over a shop list: how many, what the photos show, Filters and Sort. Once the
/// band has gone up, its chosen picture opens where the count was, and goes back to the others.
class ShopToolbar extends StatelessWidget {
  const ShopToolbar(this.shop, {super.key, required this.tag});

  final ShopController shop;
  final String tag;

  @override
  Widget build(BuildContext context) => Obx(() {
    final c = context.colors, words = shop.faces, lead = shop.lead, on = shop.applied.length;
    final folded = shop.folded.value && lead != null;
    final still = AppMotion.of(context, const Duration(milliseconds: 340));
    final count = plural('common.styles', shop.count.value);
    final sign = IconButton.styleFrom(
      minimumSize: const Size.square(44),
      padding: EdgeInsets.zero,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
    );
    final row = SizedBox(
      height: 44,
      child: Padding(
        padding: const EdgeInsetsDirectional.only(start: AppSpace.screen, end: AppSpace.xs),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Flexible(
              child: Stack(
                alignment: AlignmentDirectional.centerStart,
                children: [
                  ExcludeSemantics(
                    excluding: folded,
                    child: AnimatedOpacity(
                      opacity: folded || (shop.loading.value && shop.results.isEmpty) ? 0 : 1,
                      duration: AppMotion.of(context, const Duration(milliseconds: 200)),
                      child: Semantics(
                        liveRegion: true,
                        // The number turns over when it changes.
                        child: ClipRect(
                          child: AnimatedSwitcher(
                            duration: still,
                            reverseDuration: Duration.zero,
                            switchInCurve: AppMotion.open,
                            layoutBuilder: (now, before) =>
                                Stack(alignment: AlignmentDirectional.centerStart, children: [...before, ?now]),
                            transitionBuilder: (words, turn) => SlideTransition(
                              position: turn.drive(Tween(begin: const Offset(0, .6), end: Offset.zero)),
                              child: words,
                            ),
                            child: Text(
                              count,
                              key: ValueKey(count),
                              maxLines: 1,
                              overflow: TextOverflow.clip, // with no room for more, the number alone
                              style: context.text.labelMedium.copyWith(
                                color: c.textSecondary,
                                fontFeatures: const [FontFeature.tabularFigures()],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  if (lead != null)
                    IgnorePointer(
                      ignoring: !folded,
                      child: ExcludeSemantics(
                        excluding: !folded,
                        child: TweenAnimationBuilder<double>(
                          tween: Tween(end: folded ? 1 : 0),
                          duration: AppMotion.of(context, folded ? AppMotion.openTime : AppMotion.closeTime),
                          curve: folded ? AppMotion.open : AppMotion.close,
                          builder: (_, open, picture) => ClipPath(
                            clipper: EyeClipper.circle(
                              open,
                              at: Offset(Directionality.of(context) == TextDirection.rtl ? 26 / 44 : 18 / 44, .5),
                              to: 24 / 44,
                            ),
                            child: picture,
                          ),
                          child: IconButton(
                            style: sign,
                            alignment: AlignmentDirectional.centerStart, // in line with the count and the cards
                            onPressed: shop.toTop,
                            tooltip: t('shop.filterBy', {'name': lead.name}),
                            icon: Container(
                              width: 36,
                              height: 36,
                              alignment: Alignment.center,
                              clipBehavior: Clip.antiAlias,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: c.isDay ? c.band : c.onBand.withValues(alpha: .1), // the bar is black by night
                              ),
                              child: shop.look == null
                                  ? Icon(AppIcons.squaresFour, size: 18, color: c.onBand)
                                  : OptionPic(lead.code, shop.look!, size: 36, color: c.onBand),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            if (words.isNotEmpty)
              ConstrainedBox(
                // Large words scroll in what's left beside the picture and the two signs.
                constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width - 148),
                child: InkTabs.toggle(
                  words,
                  selected: shop.turned ? 1 : 0,
                  onPick: (i) => shop.turn(i == 1),
                  label: t('shop.showLabel'),
                ),
              ),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                IconButton(
                  style: sign,
                  onPressed: () => openSheet(ShopFiltersSheet(tag: tag)),
                  tooltip: on > 0 ? t('shop.filtersCount', {'n': on}) : t('shop.filters'),
                  icon: Badge(
                    isLabelVisible: on > 0,
                    largeSize: 18,
                    offset: Offset(Directionality.of(context) == TextDirection.rtl ? -8 : 8, -8), // off its sign
                    backgroundColor: c.plum,
                    textColor: c.onBand,
                    label: Text('$on'),
                    child: const Icon(AppIcons.slidersHorizontal, size: 20),
                  ),
                ),
                IconButton(
                  style: sign,
                  onPressed: () => openSheet(SortSheet(shop.sort)),
                  tooltip: '${t('shop.sortBy')}: ${t('shop.sort.${shop.sort.value}')}',
                  icon: const Icon(AppIcons.arrowsDownUp, size: 20),
                ),
              ],
            ),
          ],
        ),
      ),
    );
    // Frosted once the list scrolls under it.
    final edge = Border(bottom: BorderSide(color: c.line));
    return shop.folded.value
        ? Glass(shape: edge, tint: c.background.withValues(alpha: .94), child: row)
        : DecoratedBox(
            decoration: BoxDecoration(color: c.background, border: edge),
            child: Material(type: MaterialType.transparency, child: row),
          );
  });
}
