import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';

/// One tab of the bestsellers: its four products, the words of the link under them and where it goes.
typedef BestTab = ({String name, List<Product> four, String more, void Function() open});

/// The website's tabs: everything, then each category in Admin's order; while the shop sells only Lenses, each wear.
List<BestTab> bestTabs(ShopService shop) {
  String lower(String s) => WordsService.to.isArabic ? s : s.toLowerCase();
  final wears = shop.options('replacement_schedule');
  if (!shop.several) {
    return [
      (
        name: t('home.tabAll'),
        // Lenses only, even if the list of categories didn't answer and others are on sale.
        four: bestFour([shop.lenses.toList()]),
        more: t('home.bestCtaAll'),
        open: () => MainNavigationController.to.tab.value = MainNavigationController.shop,
      ),
      for (final w in wears)
        (
          name: w.label,
          four: bestFour([shop.lenses.where((p) => p.attr('replacement_schedule')?.value == w.value).toList()]),
          more: t('home.bestCtaWear', {'wear': lower(w.label)}),
          open: () => AppRoutes.openShop(w.value),
        ),
    ];
  }
  // ponytail: a category's products by their kind; two categories of one kind would share them.
  final each = [for (final c in shop.categories) shop.products.where((p) => p.kind == c.kind).toList()];
  return [
    (
      name: t('home.tabAll'),
      four: bestFour(each),
      more: t('home.bestCtaAny'),
      open: () => AppRoutes.openShop('bestsellers'),
    ),
    for (final (i, c) in shop.categories.indexed)
      (
        name: c.name,
        four: bestFour([each[i]]),
        more: t('home.bestCtaCategory', {'category': lower(c.name)}),
        open: () => AppRoutes.openShop('bestsellers/${c.slug}'),
      ),
  ];
}

/// The best of each category in turn (a lens, a frame, a lash…), so "All" shows everything the shop sells; of those four
/// the ones with shades come first: two cards side by side are then as tall.
List<Product> bestFour(List<List<Product>> each) {
  final four = [
    for (var i = 0; i < 4; i++)
      for (final list in each)
        if (i < list.length) list[i],
  ].take(4);
  bool several(Product p) => p.variants.length > 1;
  return [...four.where(several), ...four.where((p) => !several(p))];
}
