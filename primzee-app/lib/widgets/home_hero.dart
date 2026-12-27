import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/home/model/hero_act.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/hero_buttons.dart';
import 'package:primzee/widgets/hero_dots.dart';
import 'package:primzee/widgets/hero_frame.dart';
import 'package:primzee/widgets/hero_item.dart';
import 'package:primzee/widgets/hero_shelf.dart';
import 'package:primzee/widgets/hero_stage.dart';
import 'package:primzee/widgets/hero_title.dart';
import 'package:primzee/widgets/rich_words.dart';

/// The home opening, as the website's: one large eye inside the sentence "Your eyes, in any shade.", somebody wearing it,
/// then what else the shop sells, over and over (OpeningController). Everything in it is on the phone's first screen.
class HomeHero extends StatelessWidget {
  const HomeHero({super.key});

  @override
  Widget build(BuildContext context) {
    final hero = OpeningController.to,
        shop = ShopService.to,
        home = Get.find<HomeController>(),
        size = HeroSize.of(context);
    final phone = MediaQuery.of(context);
    return Obx(() {
      final acts = heroActs(shop.products.toList(), shop.categories.toList(), home.linked);
      final read = plain(t('home.heroTitleAny', {'word': anyWord(shop.categories.toList())}));
      if (acts.isEmpty) {
        // Nobody is photographed yet: the page still says what the shop is.
        return ColoredBox(
          color: context.colors.band,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.xxl, AppSpace.screen, 40),
            child: Semantics(
              header: true,
              child: RichWords(
                t('home.heroTitleAny', {'word': anyWord(shop.categories.toList())}),
                dark: true,
                style: context.text.displayLarge.copyWith(color: context.colors.onBand),
              ),
            ),
          ),
        );
      }
      return GetBuilder<OpeningController>(
        initState: (_) => hero.feed(acts, phone, fresh: true),
        didUpdateWidget: (_, _) => hero.feed(acts, phone),
        dispose: (_) => hero.leave(),
        // A finger resting on what stands under the picture holds it; a choice stops it.
        builder: (_) => Listener(
          onPointerDown: (e) => e.localPosition.dy > size.tall ? hero.hold() : null,
          onPointerUp: (_) => hero.letGo(),
          onPointerCancel: (_) => hero.letGo(),
          child: HeroFrame(
            size: size,
            picture: ExcludeSemantics(child: HeroStage(size)),
            title: HeroTitle(size, read: read),
            item: HeroItem(hero),
            dots: HeroDots(hero),
            buttons: HeroButtons(hero),
            shelf: HeroShelf(hero),
          ),
        ),
      );
    });
  }
}
