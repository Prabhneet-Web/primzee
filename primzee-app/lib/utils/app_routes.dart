import 'dart:async';

import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/account/controller/orders_controller.dart';
import 'package:primzee/presentation/account/screen/orders_screen.dart';
import 'package:primzee/presentation/account/controller/wallet_controller.dart';
import 'package:primzee/presentation/account/screen/wallet_screen.dart';
import 'package:primzee/presentation/account/controller/rewards_controller.dart';
import 'package:primzee/presentation/account/screen/rewards_screen.dart';
import 'package:primzee/presentation/account/controller/addresses_controller.dart';
import 'package:primzee/presentation/account/screen/addresses_screen.dart';
import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/presentation/account/screen/prescriptions_screen.dart';
import 'package:primzee/presentation/account/controller/bought_gift_cards_controller.dart';
import 'package:primzee/presentation/account/controller/reminders_controller.dart';
import 'package:primzee/presentation/account/screen/bought_gift_cards_screen.dart';
import 'package:primzee/presentation/account/screen/reminders_screen.dart';
import 'package:primzee/presentation/account/controller/reorders_controller.dart';
import 'package:primzee/presentation/account/screen/reorders_screen.dart';
import 'package:primzee/presentation/account/controller/profile_controller.dart';
import 'package:primzee/presentation/account/screen/privacy_screen.dart';
import 'package:primzee/presentation/account/screen/profile_screen.dart';
import 'package:primzee/presentation/account/controller/track_controller.dart';
import 'package:primzee/presentation/account/screen/track_screen.dart';
import 'package:primzee/presentation/help/controller/help_controller.dart';
import 'package:primzee/presentation/help/controller/info_page_controller.dart';
import 'package:primzee/presentation/help/screen/help_screen.dart';
import 'package:primzee/presentation/help/screen/info_page_screen.dart';
import 'package:primzee/presentation/contact/controller/contact_controller.dart';
import 'package:primzee/presentation/contact/screen/contact_screen.dart';
import 'package:primzee/presentation/about/controller/about_controller.dart';
import 'package:primzee/presentation/about/screen/about_screen.dart';
import 'package:primzee/presentation/gift_cards/controller/gift_cards_controller.dart';
import 'package:primzee/presentation/gift_cards/screen/gift_cards_screen.dart';
import 'package:primzee/presentation/try_on/controller/try_on_controller.dart';
import 'package:primzee/presentation/try_on/screen/try_on_screen.dart';

import 'package:primzee/presentation/compare/controller/compare_controller.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/checkout/screen/checkout_screen.dart';
import 'package:primzee/presentation/compare/screen/compare_screen.dart';
import 'package:primzee/presentation/main_navigation/binding/main_navigation_binding.dart';
import 'package:primzee/presentation/main_navigation/screen/main_navigation_screen.dart';
import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/presentation/order/screen/order_screen.dart';
import 'package:primzee/presentation/success/screen/success_screen.dart';
import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/screen/product_screen.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/presentation/shop/screen/shop_screen.dart';
import 'package:primzee/presentation/sign_in/controller/sign_in_controller.dart';
import 'package:primzee/presentation/sign_in/screen/sign_in_screen.dart';
import 'package:primzee/presentation/update/screen/update_screen.dart';
import 'package:primzee/presentation/welcome/controller/welcome_controller.dart';
import 'package:primzee/presentation/welcome/screen/welcome_screen.dart';
import 'package:primzee/presentation/wishlist/screen/wishlist_screen.dart';
import 'package:primzee/services/api_service.dart';

/// What a product or shop page opens with. Each opening gets its own controller (`tag`), so a product opened from
/// another product's "More shades" keeps both on the way back.
typedef ProductArgs = ({String slug, String? shade, String tag, bool pickPower});
typedef ShopArgs = ({String? facet, String tag, String? power});
typedef OrderArgs = ({String number, bool fresh, bool unpaid}); // unpaid: the payment page never opened

abstract final class AppRoutes {
  static const home = '/home';
  static const update = '/update';
  static const welcome = '/welcome';
  static const product = '/product';
  static const shop = '/shop';
  static const wishlist = '/wishlist';
  static const compare = '/compare';
  static const checkout = '/checkout';
  static const order = '/order';
  static const signIn = '/sign-in';
  static const orders = '/orders';
  static const wallet = '/wallet';
  static const rewards = '/rewards';
  static const addresses = '/addresses';
  static const prescriptions = '/prescriptions';
  static const reminders = '/reminders';
  static const reorders = '/reorders';
  static const profile = '/profile';
  static const track = '/track';
  static const help = '/help';
  static const contact = '/contact';
  static const about = '/about';
  static const giftCards = '/gift-cards';
  static const boughtGiftCards = '/my-gift-cards';
  static const success = '/success';
  static const tryOn = '/try-on';
  static const page = '/page';
  static const privacy = '/privacy';

  static var _opened = 0;

  /// [pickPower]: from the try-on's "Add to cart": the page opens at the choice left (a power, a size).
  static Future<void>? openProduct(String slug, {String? shade, bool pickPower = false}) => Get.toNamed(
    product,
    arguments: (slug: slug, shade: shade, tag: 'p${_opened++}', pickPower: pickPower),
    preventDuplicates: false,
  );

  /// A shop page for one facet: a colour family, a wear, "bestsellers" or "offers", another category and a choice
  /// in its first row ("glasses", "glasses/round", "bestsellers/glasses"), as the website's /shop/{facet}; no facet
  /// is every shade. `power`: only shades in stock in that power (the website's ?power=).
  static Future<void>? openShop(String? facet, {String? power}) =>
      Get.toNamed(shop, arguments: (facet: facet, tag: 's${_opened++}', power: power), preventDuplicates: false);

  /// A link staff set on a banner or menu, as the website reads it: "/p/{slug}", "/shop[/{facet}]", the pages the
  /// app has a screen for, and any other single word as a help page ("/returns"). "/en/…" and "/ar/…" too.
  static void openLink(String link) {
    final uri = Uri.parse(link);
    // Another site (Instagram, a partner): the phone's browser, never inside the app as if it were ours.
    if (uri.hasAuthority && uri.host.toLowerCase() != Uri.parse(ApiService.site).host.toLowerCase()) {
      unawaited(launchUrl(uri, mode: LaunchMode.externalApplication));
      return;
    }
    final parts = [...uri.pathSegments.where((p) => p.isNotEmpty)];
    if (parts.isNotEmpty && (parts.first == 'en' || parts.first == 'ar')) parts.removeAt(0);
    final power = uri.queryParameters['power'];
    switch (parts) {
      case ['p', final slug]:
        openProduct(slug);
      case ['shop', final facet]:
        openShop(facet, power: power);
      case ['shop', final facet, final choice]:
        openShop('$facet/$choice', power: power);
      case ['shop']:
        uri.queryParameters['sort'] == 'bestselling' ? openShop('bestsellers') : openShop(null, power: power);
      case [] when uri.fragment == 'offers':
        openShop('offers');
      case ['account', 'orders', final number]:
        Get.toNamed(order, arguments: (number: number, fresh: false));
      case [final one]:
        final screen = const {
          'gift-cards': giftCards,
          'about': about,
          'track': track,
          'contact': contact,
          'help': help,
          'wishlist': wishlist,
          'compare': compare,
        }[one];
        screen != null ? Get.toNamed(screen) : Get.toNamed(page, arguments: one);
    }
  }

  static final pages = [
    GetPage(name: home, page: () => const MainNavigationScreen(), binding: MainNavigationBinding()),
    GetPage(name: update, page: () => const UpdateScreen()),
    GetPage(name: welcome, page: () => const WelcomeScreen(), binding: BindingsBuilder.put(WelcomeController.new)),
    GetPage(
      name: product,
      page: () => ProductScreen(tag: (Get.arguments as ProductArgs).tag),
      binding: BindingsBuilder(() {
        final a = Get.arguments as ProductArgs;
        Get.put(ProductController(a.slug, a.shade, pickPower: a.pickPower), tag: a.tag);
      }),
    ),
    GetPage(
      name: shop,
      page: () => ShopScreen(tag: (Get.arguments as ShopArgs).tag),
      binding: BindingsBuilder(() {
        final a = Get.arguments as ShopArgs;
        Get.put(ShopController(a.facet, a.power), tag: a.tag);
      }),
    ),
    GetPage(name: wishlist, page: () => const WishlistScreen()),
    GetPage(name: success, page: () => const SuccessScreen()),
    GetPage(name: compare, page: () => const CompareScreen(), binding: BindingsBuilder.put(CompareController.new)),
    GetPage(name: checkout, page: () => const CheckoutScreen(), binding: BindingsBuilder.put(CheckoutController.new)),
    GetPage(
      name: order,
      page: () => OrderScreen(tag: (Get.arguments as OrderArgs).number),
      binding: BindingsBuilder(() {
        final a = Get.arguments as OrderArgs;
        Get.put(OrderController(a.number, fresh: a.fresh)..unpaid.value = a.unpaid, tag: a.number);
      }),
    ),
    // Arguments: a number to start from (checkout's), or none.
    GetPage(
      name: signIn,
      page: () => const SignInScreen(),
      binding: BindingsBuilder(() {
        Get.put(SignInController(Get.arguments as String? ?? ''));
      }),
    ),
    GetPage(name: orders, page: () => const OrdersScreen(), binding: BindingsBuilder.put(OrdersController.new)),
    GetPage(name: wallet, page: () => const WalletScreen(), binding: BindingsBuilder.put(WalletController.new)),
    GetPage(name: rewards, page: () => const RewardsScreen(), binding: BindingsBuilder.put(RewardsController.new)),
    GetPage(
      name: boughtGiftCards,
      page: () => const BoughtGiftCardsScreen(),
      binding: BindingsBuilder.put(BoughtGiftCardsController.new),
    ),
    GetPage(
      name: addresses,
      page: () => const AddressesScreen(),
      binding: BindingsBuilder.put(AddressesController.new),
    ),
    GetPage(
      name: prescriptions,
      page: () => const PrescriptionsScreen(),
      binding: BindingsBuilder.put(PrescriptionsController.new),
    ),
    GetPage(
      name: reminders,
      page: () => const RemindersScreen(),
      binding: BindingsBuilder.put(RemindersController.new),
    ),
    GetPage(name: reorders, page: () => const ReordersScreen(), binding: BindingsBuilder.put(ReordersController.new)),
    GetPage(name: profile, page: () => const ProfileScreen(), binding: BindingsBuilder.put(ProfileController.new)),
    GetPage(name: track, page: () => const TrackScreen(), binding: BindingsBuilder.put(TrackController.new)),
    GetPage(name: help, page: () => const HelpScreen(), binding: BindingsBuilder.put(HelpController.new)),
    GetPage(
      name: contact,
      page: () => const ContactScreen(),
      binding: BindingsBuilder(() {
        Get.put(ContactController());
        Get.put(HelpController()); // its quick answers
      }),
    ),
    GetPage(name: about, page: () => const AboutScreen(), binding: BindingsBuilder.put(AboutController.new)),
    GetPage(
      name: giftCards,
      page: () => const GiftCardsScreen(),
      binding: BindingsBuilder.put(GiftCardsController.new),
    ),
    // Arguments: the shade to start on, or none.
    GetPage(
      name: tryOn,
      page: () => const TryOnScreen(),
      binding: BindingsBuilder(() {
        Get.put(TryOnController(Get.arguments as String?));
      }),
      fullscreenDialog: true,
    ),
    GetPage(name: privacy, page: () => const PrivacyScreen(), binding: BindingsBuilder.put(ProfileController.new)),
    // Arguments: the page's slug.
    GetPage(
      name: page,
      page: () => const InfoPageScreen(),
      binding: BindingsBuilder(() {
        Get.put(InfoPageController(Get.arguments as String));
      }),
    ),
  ];
}
