import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:integration_test/integration_test.dart';

import 'package:primzee/main.dart';
import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/presentation/account/controller/wallet_controller.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/presentation/shop/screen/shop_screen.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:primzee/widgets/looks_row.dart';
import 'package:primzee/widgets/menu_row.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/select_field.dart';

/// Every screen, used as a shopper uses it (2026-11-30): taps, typing, wrong input on purpose, sheets and back, on
/// the Simulator against the test API (`make flows SHOT_ACCESS=… SHOT_REFRESH=…`, a `dev_shopper` session). Each step
/// is checked; a failing step is photographed and the run carries on, then fails listing every failed step. Uses the
/// test stack only: it places and cancels a cash-on-delivery order and adds then removes an address.
const _access = String.fromEnvironment('SHOT_ACCESS'), _refresh = String.fromEnvironment('SHOT_REFRESH');

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('every screen, used', (tester) async {
    final failed = <String>[];
    var n = 0;
    Future<void> settle([int seconds = 2]) async {
      for (var i = 0; i < seconds * 4; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
    }

    Future<void> step(String name, Future<void> Function() body) async {
      n++;
      try {
        await body();
        debugPrint('FLOW PASS $n $name');
      } catch (e) {
        failed.add('$n $name: ${'$e'.split('\n').take(6).join(' ')}');
        debugPrint('FLOW FAIL $n $name: $e');
        try {
          await binding.takeScreenshot('fail-${n.toString().padLeft(2, '0')}');
        } catch (_) {}
      }
    }

    // Scrolled to the middle of the screen first: clear of the see-through top bar and the frosted tab bar, which
    // the pages run under (at the very top, a tap lands on the bar instead).
    Future<void> show(Finder f) async {
      await Scrollable.ensureVisible(tester.element(f.first), alignment: .5);
      await settle(1);
    }

    Future<void> tap(Finder f) async {
      await show(f);
      await tester.tap(f.first, warnIfMissed: false);
      await settle();
    }

    Future<void> type(Finder field, String text) async {
      await show(field);
      await tester.enterText(field.first, text);
      await settle(1);
    }

    // A photo of a screen that passed, for looking at afterwards (build/shots/r2-*.png).
    Future<void> shot(String name) async {
      try {
        await binding.takeScreenshot(name);
      } catch (_) {}
    }

    Finder text(String s) => find.textContaining(s, findRichText: true);
    void see(String s) => expect(text(s), findsWidgets, reason: 'expected to see "$s"');
    Future<void> back() async {
      Get.back();
      await settle();
    }

    await start();
    if (AuthService.to.signedIn) await AuthService.to.signOut();
    runApp(const PrimzeeApp());
    await settle(6);
    final nav = MainNavigationController.to, shop = Get.find<ShopController>(tag: ShopController.tabTag);

    // ---- Home and Shop (signed out) ----
    await step('Home: the hero offers Shop all lenses, which opens the Shop tab', () async {
      await tap(text('Shop all lenses'));
      expect(nav.tab.value, MainNavigationController.shop);
    });
    final all = shop.results.length;
    await step('Shop: lists the catalogue', () async => expect(all, greaterThan(0)));
    await step('Shop: a search with no match says so; clearing it brings every shade back', () async {
      await tap(find.byTooltip('Search').hitTestable().first);
      final search = Get.find<ShopController>(tag: tester.widget<ShopScreen>(find.byType(ShopScreen).last).tag);
      await type(find.byType(TextField), 'zzqqxx');
      await settle(3);
      expect(search.results, isEmpty);
      await type(find.byType(TextField), '');
      await settle(3);
      expect(search.results.length, greaterThanOrEqualTo(all));
      await back();
    });
    await step('Shop: a colour narrows to that family; All clears it', () async {
      final colours = find.descendant(of: find.byType(LooksRow), matching: find.byType(InkWell));
      await tap(colours.at(1));
      await settle(2);
      expect(shop.look, isNotNull);
      expect(shop.results.length, lessThanOrEqualTo(all));
      await tap(colours.first);
      await settle(2);
      expect(shop.look, isNull);
    });
    await step('Shop: Filters opens its sheet; Show results closes it', () async {
      await tap(find.byTooltip('Filters'));
      see('Show results');
      await tap(text('Show results'));
      expect(text('Show results'), findsNothing);
    });
    await step('Shop: Sort "Price: low to high" puts the cheapest first', () async {
      await tap(find.byTooltip(RegExp('^Sort by')));
      await tap(text('Price: low to high'));
      await settle(3);
      final prices = [for (final p in shop.results) num.tryParse(p.priceFrom) ?? 0];
      expect(prices, orderedEquals([...prices]..sort()));
    });
    await step('Shop: comparing two shades shows the tray; Compare opens the side-by-side', () async {
      ShopService.to.toggleCompare(shop.results.first.slug); // comparing starts on the product page
      await settle(1);
      await tap(find.byIcon(AppIcons.scales)); // then any other card can join
      expect(ShopService.to.compare.length, 2);
      await tap(find.widgetWithText(FilledButton, 'Compare'));
      expect(Get.currentRoute, AppRoutes.compare);
      await back();
      ShopService.to.compare.clear();
      await settle(1);
    });

    // ---- Product ----
    final first = shop.results.first;
    await step('Product: a card opens its page, asking for a power first', () async {
      await tap(text(first.name));
      expect(Get.currentRoute, AppRoutes.product);
      see('Choose your power');
    });
    ProductController product() => Get.find<ProductController>(
      tag: (Get.arguments as ({String slug, String? shade, String tag, bool pickPower})).tag,
    );
    await step('Product: "Different per eye" shows both eyes; back to the same power', () async {
      await tap(text('Different per eye'));
      see('Right eye');
      await tap(text('Same for both eyes'));
      expect(product().eachEye.value, isFalse);
    });
    final before = CartService.to.count;
    await step('Product: with a power chosen, Add to bag adds it (the bag count goes up)', () async {
      final sku = product().variant.skus.firstWhere((s) => s.available > 0);
      product().right.value = sku.power;
      await settle(1);
      await tap(text('Add to bag'));
      await settle(3);
      expect(CartService.to.count, before + 1);
    });
    await back();

    // ---- Bag ----
    nav.tab.value = MainNavigationController.bag;
    await settle(3);
    await step('Bag: + raises the boxes; − brings them back', () async {
      final q = CartService.to.cart.value!.lines.first.quantity;
      await tap(find.byIcon(AppIcons.plus));
      await settle(2);
      expect(CartService.to.cart.value!.lines.first.quantity, q + 1);
      await tap(find.byIcon(AppIcons.minus));
      await settle(2);
      expect(CartService.to.cart.value!.lines.first.quantity, q);
    });
    await step('Bag: the Power field opens Change power', () async {
      await tap(find.byType(SelectField).at(1)); // after Shade
      try {
        see('Change power');
      } finally {
        await back(); // closed whatever happens, so the next step's taps never land on the sheet
      }
    });
    await step('Bag: Secure checkout opens checkout', () async {
      await tap(text('Secure checkout'));
      expect(Get.currentRoute, AppRoutes.checkout);
    });

    // ---- Checkout (guest) ----
    final checkout = Get.find<CheckoutController>();
    await step('Checkout: Place order with nothing filled names each missing field', () async {
      await tap(text('Place order'));
      see('Please fill in');
      expect(checkout.errors.containsKey('phone_number'), isTrue);
    });
    await step('Checkout: a 4-digit mobile is refused', () async {
      checkout.fields['phone_number']!.text = '1234';
      await tap(text('Place order'));
      expect(checkout.errors['phone_number'], isNotNull);
    });
    await step('Checkout: Arabic-Indic digits typed become 5555 1234', () async {
      await type(find.byType(TextField).first, '٥٥٥٥١٢٣٤');
      expect(checkout.fields['phone_number']!.text, '55551234');
    });
    await step('Checkout: with the WhatsApp check on, Place order opens the code screen (no order sent)', () async {
      checkout.fields['recipient_name']!.text = 'Flow Test';
      checkout.fields['city']!.text = 'Doha';
      checkout.terms.value = true;
      checkout.powersConfirmed.value = true;
      await settle(1);
      await tap(text('Place order'));
      expect(Get.currentRoute, AppRoutes.signIn);
      see('Send code by WhatsApp');
    });
    await step('Code screen: a wrong code is refused with a message', () async {
      await tap(text('Send code by WhatsApp'));
      await settle(2);
      await type(find.byType(TextField).last, '000000');
      await tap(text('Verify'));
      await settle(2);
      expect(Get.currentRoute, AppRoutes.signIn);
      expect(AuthService.to.signedIn, isFalse);
    });
    await back();
    await back();

    // ---- Track, contact, gift cards (signed out) ----
    await step('Track: a wrong number and mobile says it found nothing', () async {
      Get.toNamed(AppRoutes.track);
      await settle();
      await type(find.byType(TextField).at(0), 'PRZ-26-NOPE00');
      await type(find.byType(TextField).at(1), '5555 1234');
      await tap(text('Find my order'));
      await settle(2);
      see("couldn't find");
      await back();
    });
    await step('Contact: Send with nothing filled names the fields', () async {
      Get.toNamed(AppRoutes.contact);
      await settle();
      await tap(text('Send message'));
      see('Please fill in your name');
    });
    await step('Contact: a real message is sent and thanked', () async {
      await type(find.byType(TextField).at(0), 'Flow Test');
      await type(find.byType(TextField).at(1), 'flow@example.com');
      await type(find.byType(TextField).last, 'Testing the contact form from the app.');
      await tap(text('Send message'));
      await settle(2);
      expect(Get.currentRoute, isNot(AppRoutes.contact));
    });
    await step('Gift cards: Check balance asks for a code, then refuses a junk one', () async {
      Get.toNamed(AppRoutes.giftCards);
      await settle();
      await tap(text('Check a balance')); // opens its own sheet
      await tap(text('Check balance'));
      see('Enter the code');
      await type(find.byType(TextField).last, 'abc');
      await tap(text('Check balance'));
      await settle(2);
      see("isn't valid");
      await back(); // the sheet
      await back();
    });

    // ---- Round 2, signed out: wishlist, offers, bestsellers, help, about, try-on ----
    await step('Wishlist: the heart saves a shade; Wishlist lists it; its heart there takes it off', () async {
      nav.tab.value = MainNavigationController.shop;
      await settle(2);
      final name = shop.results.first.name;
      await tap(find.byTooltip('Save $name to wishlist'));
      Get.toNamed(AppRoutes.wishlist);
      await settle(2);
      see(name);
      await shot('r2-wishlist');
      await tap(find.byTooltip('Remove $name from wishlist'));
      await settle(1);
      see('Keep what you');
      await back();
    });
    await step('Offers and Bestsellers open as shop pages', () async {
      for (final facet in ['offers', 'bestsellers']) {
        AppRoutes.openShop(facet);
        await settle(3);
        expect(Get.currentRoute, AppRoutes.shop);
        await shot('r2-$facet');
        await back();
      }
    });
    await step('Help: lists its pages; one opens with its words', () async {
      Get.toNamed(AppRoutes.help);
      await settle(3);
      await shot('r2-help');
      final rows = find.byType(MenuRow);
      expect(rows.evaluate().length, greaterThan(3), reason: 'WhatsApp, contact, track, then the pages');
      await tap(rows.at(3));
      await settle(2);
      expect(Get.currentRoute, AppRoutes.page);
      await shot('r2-page');
      await back();
      await back();
    });
    await step('About opens', () async {
      Get.toNamed(AppRoutes.about);
      await settle(2);
      await shot('r2-about');
      await back();
    });
    await step(
      'Try on: Open the camera opens the try-on (here with the try-on server off); Close comes back',
      () async {
        nav.tab.value = MainNavigationController.tryOn;
        await settle(2);
        await tap(text('Open the camera'));
        await settle(5);
        expect(Get.currentRoute, AppRoutes.tryOn);
        await shot('r2-tryon');
        await tap(find.byTooltip('Close'));
        expect(Get.currentRoute, isNot(AppRoutes.tryOn));
      },
    );

    // ---- Signed in (a test-stack shopper with a verified mobile) ----
    if (_access.isNotEmpty) {
      const vault = FlutterSecureStorage();
      await vault.write(key: 'access', value: _access);
      await vault.write(key: 'refresh', value: _refresh);
      await AuthService.to.init();
      await AuthService.to.loadMe();
      nav.tab.value = MainNavigationController.account;
      await settle(3);
      await step('Account: welcomes the shopper by name', () async => see('Welcome back'));
      await step('Addresses: an empty save says what is missing; a full one is saved, then removed', () async {
        Get.toNamed(AppRoutes.addresses);
        await settle(3);
        await tap(text('Add address'));
        await tap(text('Save address'));
        see('Please fill in');
        await type(find.byType(TextField).at(0), 'Flow Address');
        await type(find.byType(TextField).at(1), '5555 1234');
        await type(find.byType(TextField).at(2), 'Doha');
        // As a person would: close the keyboard, then scroll the sheet down to Save.
        FocusManager.instance.primaryFocus?.unfocus();
        await settle(1);
        await tester.scrollUntilVisible(
          text('Save address'),
          200,
          scrollable: find.descendant(of: find.byType(BottomSheet), matching: find.byType(Scrollable)).first,
        );
        await tap(text('Save address'));
        await settle(3);
        see('Flow Address');
        await tap(text('Remove').last);
        await settle(1);
        if (find.byType(Dialog).evaluate().isNotEmpty) {
          await tap(find.descendant(of: find.byType(Dialog), matching: find.byType(FilledButton)).last);
        }
        await settle(3);
        expect(text('Flow Address'), findsNothing);
        await back();
      });
      await step('Wallet: a filter chip filters; Add to wallet with no code asks for one', () async {
        Get.toNamed(AppRoutes.wallet);
        await settle(3);
        await tap(find.widgetWithText(ChoiceChip, 'Spent'));
        expect(Get.find<WalletController>().kind.value, 'spent');
        await tap(text('Add to wallet'));
        see('Enter the code');
        await back();
      });
      await step('Checkout (verified): cash on delivery places the order; cancelling it works', () async {
        final detail = await ApiService.to.get('/api/v1/store/products/${ShopService.to.products.first.slug}') as Map;
        final sku = ((detail['variants'] as List).first['skus'] as List).firstWhere(
          (s) => (s['quantity_available'] as num) > 0,
        );
        await CartService.to.add([
          {'sku_code': '${sku['sku_code']}', 'quantity': 1},
        ]);
        Get.toNamed(AppRoutes.checkout);
        await settle(4);
        final c = Get.find<CheckoutController>();
        c.fields['recipient_name']!.text = 'Flow Test';
        c.fields['city']!.text = 'Doha';
        c.terms.value = true;
        c.powersConfirmed.value = true;
        c.payment.value = 'cash_on_delivery';
        await settle(3);
        await tap(text('Place order'));
        await settle(4);
        expect(Get.currentRoute, AppRoutes.order);
        see('on delivery');
        await tap(text('Cancel order'));
        await tap(find.descendant(of: find.byType(Dialog), matching: text('Cancel order')));
        await settle(3);
        see('Cancelled');
        await back();
      });
      await step('Profile: switching to Arabic turns the app right to left; back to English', () async {
        Get.toNamed(AppRoutes.profile);
        await settle(2);
        await tap(text('العربية'));
        await settle(3);
        expect(Directionality.of(tester.element(find.byType(Scaffold).last)), TextDirection.rtl);
        await tap(text('English'));
        await settle(3);
        await back();
      });
      // ---- Round 2, signed in ----
      Finder inCard(String title, String label) => find.descendant(
        of: find.ancestor(of: text(title), matching: find.byType(SectionCard)).first,
        matching: text(label),
      );
      Finder inSheet(Type type) => find.descendant(of: find.byType(BottomSheet), matching: find.byType(type));
      await step('Reminders: Save with no name says what is missing; a named one is saved, paused, removed', () async {
        Get.toNamed(AppRoutes.reminders);
        await settle(3);
        await tap(text('Add a reminder'));
        await tap(text('Save reminder'));
        expect(text('Name the lenses').hitTestable(), findsOneWidget, reason: 'the message shows above the sheet');
        await shot('r2-reminder-empty');
        await type(inSheet(TextField), 'Flow lenses');
        FocusManager.instance.primaryFocus?.unfocus();
        await settle(1);
        await tap(text('Save reminder'));
        await settle(3);
        see('Flow lenses');
        await tap(inCard('Flow lenses', 'Pause'));
        await settle(2);
        expect(inCard('Flow lenses', 'Paused'), findsWidgets);
        await shot('r2-reminders');
        await tap(inCard('Flow lenses', 'Remove'));
        await settle(3);
        expect(text('Flow lenses'), findsNothing);
        await back();
      });
      await step('Prescriptions: an empty one is refused; a named one saved; Remove asks, Close keeps it', () async {
        Get.toNamed(AppRoutes.prescriptions);
        await settle(3);
        await tap(text('Save a prescription'));
        await tap(text('Save prescription'));
        // Checked at once: a message lasts four seconds.
        see('Please fill in name');
        expect(find.byType(BottomSheet), findsOneWidget, reason: 'a prescription with no name is not saved');
        await shot('r2-rx-empty');
        await type(inSheet(TextField), 'Flow Rx');
        // A power for at least one eye, as the API asks.
        Get.find<PrescriptionsController>().picked['right_sphere'] = '0.00';
        FocusManager.instance.primaryFocus?.unfocus();
        await settle(1);
        await tester.scrollUntilVisible(text('Save prescription'), 200, scrollable: inSheet(Scrollable).first);
        await tap(text('Save prescription'));
        await settle(3);
        see('Flow Rx');
        await tap(inCard('Flow Rx', 'Remove'));
        see('Remove the prescription Flow Rx?');
        await shot('r2-rx-confirm');
        await tap(find.descendant(of: find.byType(Dialog), matching: text('Close')));
        see('Flow Rx');
        await tap(inCard('Flow Rx', 'Remove'));
        await tap(find.descendant(of: find.byType(Dialog), matching: text('Remove')));
        await settle(3);
        expect(text('Flow Rx'), findsNothing);
        await back();
      });
      await step('Profile: a changed first name is saved; then put back', () async {
        Get.toNamed(AppRoutes.profile);
        await settle(2);
        final was = '${AuthService.to.me.value?['first_name'] ?? ''}';
        await type(find.byType(TextField).first, 'Flowname');
        await tap(text('Save changes'));
        await settle(2);
        expect(AuthService.to.me.value?['first_name'], 'Flowname');
        await type(find.byType(TextField).first, was);
        await tap(text('Save changes'));
        await settle(2);
        expect(AuthService.to.me.value?['first_name'], was);
        await back();
      });
      // Delivered orders from the shopper's own list: one with a line not yet reviewed, one that can be returned.
      String? reviewable, returnable;
      final list = await ApiService.to.get('/api/v1/store/orders');
      for (final o in list is Map ? list['results'] as List : list as List) {
        if (o['order_status'] != 'delivered') continue;
        final detail = await ApiService.to.get('/api/v1/store/orders/${o['order_number']}') as Map;
        if ((detail['items'] as List).any((i) => i['reviewed'] != true)) reviewable ??= '${o['order_number']}';
        if (detail['can_return'] == true) returnable ??= '${o['order_number']}';
      }
      await step('Delivered order: a review with no stars asks for a rating; 5 stars is thanked', () async {
        expect(reviewable, isNotNull, reason: 'the test shopper needs a delivered order not yet reviewed');
        Get.toNamed(AppRoutes.order, arguments: (number: reviewable!, fresh: false, unpaid: false));
        await settle(3);
        await tap(text('Write a review'));
        await tap(text('Send review'));
        expect(text('Choose a rating').hitTestable(), findsOneWidget, reason: 'the message shows above the sheet');
        await shot('r2-review-empty');
        await tap(find.byTooltip('5 out of 5'));
        await tap(text('Send review'));
        see('Thank you');
        await back();
      });
      await step(
        'Delivered order: a return needs the unopened tick, boxes and a reason; once sent, it is gone',
        () async {
          expect(returnable, isNotNull, reason: 'the test shopper needs a delivered order that can be returned');
          Get.toNamed(AppRoutes.order, arguments: (number: returnable!, fresh: false, unpaid: false));
          await settle(3);
          await tap(text('Request a return'));
          final send = find.widgetWithText(FilledButton, 'Send return request');
          await tester.scrollUntilVisible(send, 200, scrollable: inSheet(Scrollable).first);
          await settle(1);
          expect(
            tester.widget<FilledButton>(send).onPressed,
            isNull,
            reason: 'not until the boxes are ticked unopened',
          );
          await tap(find.byType(CheckboxListTile));
          await tap(send);
          see('Choose how many boxes');
          // The form is a list built as it scrolls: back up to the first line's +, then down again to Send.
          final more = find.byTooltip(t('pdp.increase'));
          await tester.scrollUntilVisible(more, -200, scrollable: inSheet(Scrollable).first);
          await tap(more);
          await tester.scrollUntilVisible(send, 200, scrollable: inSheet(Scrollable).first);
          await tap(send);
          see('Choose a reason');
          await tester.scrollUntilVisible(text('The colour isn'), -200, scrollable: inSheet(Scrollable).first);
          await tap(text('The colour isn'));
          await tester.scrollUntilVisible(send, 200, scrollable: inSheet(Scrollable).first);
          await shot('r2-return-filled');
          await tap(send);
          see('Return request');
          expect(text('Request a return'), findsNothing, reason: 'every box is on its way back');
          await shot('r2-return-sent');
          await back();
        },
      );
      await step(
        'Card: Place order opens the secure payment page; closing it leaves the order waiting; cancel',
        () async {
          final detail = await ApiService.to.get('/api/v1/store/products/${ShopService.to.products.first.slug}') as Map;
          final sku = ((detail['variants'] as List).first['skus'] as List).firstWhere(
            (s) => (s['quantity_available'] as num) > 0,
          );
          await CartService.to.add([
            {'sku_code': '${sku['sku_code']}', 'quantity': 1},
          ]);
          Get.toNamed(AppRoutes.checkout);
          await settle(4);
          final c = Get.find<CheckoutController>();
          c.fields['recipient_name']!.text = 'Flow Test';
          c.fields['city']!.text = 'Doha';
          c.terms.value = true;
          c.powersConfirmed.value = true;
          c.payment.value = 'card';
          await settle(3);
          await tap(text('Place order'));
          await settle(6);
          expect(find.byType(PaymentScreen), findsOneWidget);
          await shot('r2-card-page');
          await tap(find.byTooltip('Close'));
          await settle(3);
          expect(Get.currentRoute, AppRoutes.order);
          see('Waiting for payment');
          await shot('r2-card-waiting');
          await tap(text('Cancel order'));
          await tap(find.descendant(of: find.byType(Dialog), matching: text('Cancel order')));
          await settle(3);
          see('Cancelled');
          await back();
        },
      );
      await step('Account: Sign out turns Account back to Sign in', () async {
        Get.until((route) => route.isFirst);
        nav.tab.value = MainNavigationController.account;
        await settle(2);
        await tap(text('Sign out'));
        await settle(3);
        expect(AuthService.to.signedIn, isFalse);
        see('Sign in');
        await shot('r2-signed-out');
      });
      if (AuthService.to.signedIn) await AuthService.to.signOut();
      await settle(1);
    }

    debugPrint('FLOW RESULT ${n - failed.length}/$n passed');
    for (final f in failed) {
      debugPrint('FLOW FAILED $f');
    }
    expect(failed, isEmpty, reason: failed.join('\n'));
  });
}
