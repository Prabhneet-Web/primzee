import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/presentation/shop/model/shop_category.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/gaze.dart';
import 'package:primzee/widgets/search_field.dart';

/// The Shop tab once the shop sells several categories, as the website's phone menu: search, one gaze a row that opens
/// that category's list, then the menu's other links as plain words. The rows share the height that's there, and scroll
/// where they need more.
class ShopGazes extends StatelessWidget {
  const ShopGazes(this.tab, {super.key, required this.room});

  final ShopController tab;

  /// The height from under the bar to the screen's foot, the tab bar's part included.
  final double room;

  static const _gap = 8.0, _link = 44.0;

  @override
  Widget build(BuildContext context) => Obx(() {
    final shop = ShopService.to, shelves = shop.categories, links = _links();
    // The tabs are all built at once: the eyes wait for her first look, then stay open.
    if (MainNavigationController.to.tab.value == MainNavigationController.shop) tab.looked = true;
    final link = MediaQuery.textScalerOf(context).scale(_link).clamp(_link, 80.0);
    final foot = (links.length / 2).ceil() * link;
    final left = room - MediaQuery.paddingOf(context).bottom - (AppSpace.sm + 48 + AppSpace.md) - (foot + _gap * 2);
    final row = (left / shelves.length - _gap).clamp(97.0, 200.0);
    return SliverList.list(
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.sm, AppSpace.screen, AppSpace.md),
          child: SearchField(null),
        ),
        Semantics(
          label: t('nav.byCategory'),
          container: true,
          explicitChildNodes: true,
          child: Column(
            spacing: _gap,
            children: [
              for (final (i, s) in shelves.indexed)
                Gaze(
                  name: s.name,
                  note: '${_count(s)} ${t('home.heroCount.${s.kind}')}',
                  photo: _photo(s),
                  kind: s.kind,
                  height: row,
                  open: tab.looked,
                  wait: Duration(milliseconds: 60 + 70 * i),
                  onTap: () => AppRoutes.openShop(s.slug),
                ),
            ],
          ),
        ),
        const SizedBox(height: _gap),
        for (var i = 0; i < links.length; i += 2)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
            child: Row(
              spacing: _gap,
              children: [
                for (final at in [i, i + 1])
                  Expanded(
                    child: at >= links.length
                        ? const SizedBox.shrink()
                        : Semantics(
                            button: true,
                            child: InkWell(
                              onTap: () => AppRoutes.openLink(links[at].$2),
                              child: Container(
                                constraints: BoxConstraints(minHeight: link),
                                alignment: AlignmentDirectional.centerStart,
                                child: Text(
                                  links[at].$1,
                                  style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w500, height: 1.3),
                                ),
                              ),
                            ),
                          ),
                  ),
              ],
            ),
          ),
      ],
    );
  });

  /// A lens is counted by its shades, as the website counts them.
  int _count(ShopCategory s) => s.kind == 'lenses' && s.slug == ShopService.category
      ? ShopService.to.lenses.fold(0, (n, p) => n + p.variants.length)
      : s.productCount;

  /// The lenses' own: a real iris up close, violet if there is one. Another category: as Admin shows it, else
  /// somebody wearing one.
  String _photo(ShopCategory s) {
    final shop = ShopService.to;
    if (s.kind == 'lenses') {
      final eyes = shop.options('color_family').where((o) => o.image.isNotEmpty);
      final eye = eyes.where((o) => o.value == 'violet').firstOrNull ?? eyes.firstOrNull;
      if (eye != null) return eye.image;
    }
    return s.image.isNotEmpty ? s.image : shop.worn(shop.products.where((p) => p.kind == s.kind)) ?? '';
  }

  /// The menu as staff set it in Admin, less what the rows above already open.
  List<(String, String)> _links() {
    final config = ConfigService.to.config, ar = WordsService.to.isArabic;
    final rows = {'/shop', for (final s in ShopService.to.categories) '/shop/${s.slug}'};
    return [
      for (final list in ['header_links', 'header_links_end'])
        for (final link in (config[list] as List? ?? const []).whereType<Map>())
          if (!rows.contains(link['href']))
            // Without its Arabic words: the English ones, as the website.
            ('${(ar && '${link['ar'] ?? ''}'.isNotEmpty ? link['ar'] : link['en']) ?? ''}', '${link['href'] ?? '/'}'),
    ];
  }
}
