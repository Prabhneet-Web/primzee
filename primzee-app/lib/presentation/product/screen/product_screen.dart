import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/bag_button.dart';
import 'package:primzee/widgets/boxes_row.dart';
import 'package:primzee/widgets/buy_bar.dart';
import 'package:primzee/widgets/compare_tray.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/widgets/item_gallery.dart';
import 'package:primzee/widgets/item_picker.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/lens_picker.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/lone_choices.dart';
import 'package:primzee/widgets/measures.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/option_block.dart';
import 'package:primzee/widgets/power_picker.dart';
import 'package:primzee/widgets/product_details.dart';
import 'package:primzee/widgets/product_gallery.dart';
import 'package:primzee/widgets/product_grid.dart';
import 'package:primzee/widgets/product_head.dart';
import 'package:primzee/widgets/product_promises.dart';
import 'package:primzee/widgets/product_skeleton.dart';
import 'package:primzee/widgets/recently_viewed.dart';
import 'package:primzee/widgets/section_head.dart';
import 'package:primzee/widgets/shade_picker.dart';

/// The product page: its pictures, the name and price, the shades, the power, how many, what we promise, then what it
/// measures, its details, and more like it. Price and "Add to bag" stay at the bottom, always in reach. Glasses, lashes
/// and the rest pick an item instead of a power (web ItemView.tsx).
class ProductScreen extends GetView<ProductController> {
  const ProductScreen({super.key, required this._tag});

  final String _tag;

  @override
  String get tag => _tag;

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, c = context.colors;
    return Obx(() {
      final p = controller.product.value;
      if (p == null) {
        final loading = !controller.failed.value;
        return Scaffold(
          extendBodyBehindAppBar: loading,
          appBar: loading ? AppBar(backgroundColor: Colors.transparent, shape: const Border()) : AppBar(),
          body: loading
              ? const SingleChildScrollView(
                  physics: NeverScrollableScrollPhysics(),
                  child: ProductSkeleton(whole: true),
                )
              : controller.offMessage.value.isNotEmpty
              // Its category is switched off in Admin: says so, with what other shoppers love (web NotSold.tsx).
              ? ListView(
                  padding: const EdgeInsets.all(AppSpace.screen),
                  children: [
                    EmptyState(
                      eyebrow: t('notSold.eyebrow'),
                      title: controller.offMessage.value,
                      text: t('notSold.text'),
                      action: OutlinedButton(onPressed: () => AppRoutes.openShop(null), child: Text(t('notSold.cta'))),
                    ),
                    const SizedBox(height: AppSpace.xl),
                    ProductGrid(shop.products.take(4).toList()),
                  ],
                )
              : controller.gone.value
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(AppSpace.screen),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      spacing: AppSpace.md,
                      children: [
                        Text(t('pdp.notFound'), style: context.text.bodyLarge, textAlign: TextAlign.center),
                        OutlinedButton(onPressed: () => AppRoutes.openShop(null), child: Text(t('notFound.cta'))),
                      ],
                    ),
                  ),
                )
              : LoadFailed(onRetry: controller.load, alone: true),
        );
      }
      final v = controller.variant, config = ConfigService.to.config, lens = p.isLenses;
      final detailed = controller.detailed.value, solid = controller.solid.value;
      // The phone's clock over the pictures: light on somebody's photo, dark on a frame's or a lash's plate.
      final shots = lens ? null : p.stagePhotos(v.code);
      final worn = lens
          ? controller.shown == 'worn' || controller.shown == 'face'
          : shots!.elementAtOrNull(controller.shot.value)?.worn ?? false;
      final clock = solid || (lens && !worn)
          ? null
          : worn
          ? SystemUiOverlayStyle.light
          : SystemUiOverlayStyle.dark;
      final wished = shop.wished(v.code), comparing = shop.compare.contains(p.slug);
      return Scaffold(
        // The photo runs up under the bar, its buttons round glass; past the photo the bar turns to frosted glass.
        // The page scrolls on under the frosted buy bar too.
        extendBodyBehindAppBar: true,
        extendBody: true,
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          shape: const Border(), // no line over the photo
          systemOverlayStyle: clock,
          flexibleSpace: solid
              ? Glass(
                  shape: Border(bottom: BorderSide(color: c.line)),
                  child: const SizedBox.expand(),
                )
              : null,
          automaticallyImplyLeading: false,
          leading: Padding(
            padding: const EdgeInsetsDirectional.only(start: 8),
            child: Center(
              child: Glass(
                shape: const CircleBorder(),
                child: IconButton(
                  onPressed: Get.back,
                  icon: const Icon(AppIcons.back, size: 22),
                  tooltip: MaterialLocalizations.of(context).backButtonTooltip,
                ),
              ),
            ),
          ),
          actions: [
            Glass(
              shape: const CircleBorder(),
              child: IconButton(
                onPressed: () => shop.toggleWish(v.code),
                icon: Icon(wished ? AppIcons.heartFill : AppIcons.heart, size: 22, color: wished ? c.accent : c.text),
                tooltip: t(wished ? 'pdp.removeWish' : 'pdp.saveWish'),
              ),
            ),
            const SizedBox(width: 8),
            Glass(
              shape: const CircleBorder(),
              child: IconButton(
                onPressed: () => shop.toggleCompare(p.slug),
                icon: Icon(
                  comparing ? AppIcons.checkCircle : AppIcons.scales,
                  size: 22,
                  color: comparing ? c.accent : c.text,
                ),
                tooltip: t(comparing ? 'pdp.removeCompare' : 'pdp.addCompare'),
              ),
            ),
            const SizedBox(width: 8),
            const Glass(shape: CircleBorder(), child: BagButton(size: 22)),
            const SizedBox(width: 8),
          ],
        ),
        bottomNavigationBar: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CompareTray(),
            BuyBar(controller: controller),
          ],
        ),
        // One column, all built: "Choose your power" in the bottom bar must reach the picker from anywhere.
        body: SingleChildScrollView(
          controller: controller.scroll,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              lens ? ProductGallery(controller: controller) : ItemGallery(controller: controller),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SizedBox(height: 16),
                    ProductHead(controller: controller),
                    if (!lens && detailed) LoneChoices(controller: controller),
                    if (lens || p.variants.length > 1) ShadePicker(controller: controller),
                    if (lens && v.tryOn)
                      Padding(
                        padding: const EdgeInsets.only(top: 16),
                        child: OutlinedButton.icon(
                          onPressed: () => Get.toNamed(AppRoutes.tryOn, arguments: v.code),
                          icon: const Icon(AppIcons.camera, size: 20),
                          label: Text(t('pdp.tryOn'), textAlign: TextAlign.center),
                        ),
                      ),
                    if (!detailed)
                      const ProductSkeleton()
                    else ...[
                      if (controller.pickPower && (lens ? !controller.ready : controller.asked != null))
                        Padding(
                          padding: const EdgeInsets.only(top: 16),
                          child: NoticeBox(
                            lens
                                ? t('tryOn.choosePower', {'shade': v.name})
                                : t('tryOn.chooseOption', {'option': controller.asked!, 'name': p.name}),
                          ),
                        ),
                      if (lens && controller.saved.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 20),
                          child: LabeledField(
                            label: t('pdp.useRx'),
                            child: DropdownButtonFormField<int>(
                              key: ValueKey((controller.selected.value, controller.rx.value)),
                              initialValue: controller.rx.value,
                              isExpanded: true,
                              hint: Text(t('pdp.chooseRx')),
                              items: [
                                for (final p in controller.saved)
                                  DropdownMenuItem(
                                    value: p['id'] as int?,
                                    child: Text(
                                      [
                                        '${p['profile_name']}',
                                        if (p['right_sphere'] != null)
                                          '${t('pdp.rightShort')} ${power('${p['right_sphere']}')}',
                                        if (p['left_sphere'] != null)
                                          '${t('pdp.leftShort')} ${power('${p['left_sphere']}')}',
                                      ].join(' · '),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                              ],
                              onChanged: (id) => controller.useSaved(controller.saved.firstWhere((p) => p['id'] == id)),
                            ),
                          ),
                        ),
                      if (lens)
                        PowerPicker(key: controller.powerKey, controller: controller)
                      else ...[
                        ItemPicker(key: controller.powerKey, controller: controller),
                        LensPicker(controller: controller),
                      ],
                      // A reorder reminder is a message: offered only once one can be sent, and for what staff let
                      // shoppers subscribe to (Admin › Categories).
                      if ((config['reorder_intervals'] as List? ?? const []).isNotEmpty &&
                          ConfigService.to.channels.isNotEmpty &&
                          p.category?.canReorder != false)
                        OptionBlock(
                          label: t('pdp.purchase'),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            spacing: 12,
                            children: [
                              SegmentedButton<bool>(
                                segments: [
                                  ButtonSegment(value: false, label: Text(t('bag.oneTime'))),
                                  ButtonSegment(value: true, label: Text(t('pdp.subscribe'))),
                                ],
                                selected: {controller.reorder.value != null},
                                showSelectedIcon: false,
                                onSelectionChanged: (s) => controller.reorder.value = s.first
                                    ? (config['reorder_intervals'] as List).first as int
                                    : null,
                              ),
                              if (controller.reorder.value != null) ...[
                                LabeledField(
                                  label: t('bag.reorderLabel'),
                                  child: DropdownButtonFormField<int>(
                                    initialValue: controller.reorder.value,
                                    icon: const Icon(AppIcons.caretDown, size: 18),
                                    decoration: InputDecoration(),
                                    items: [
                                      for (final n in (config['reorder_intervals'] as List).cast<int>())
                                        DropdownMenuItem(value: n, child: Text(t('bag.reorderEvery', {'n': n}))),
                                    ],
                                    onChanged: (n) => controller.reorder.value = n,
                                  ),
                                ),
                                Text(
                                  AuthService.to.signedIn ? t('pdp.subscribeNote') : t('pdp.subscribeSignIn'),
                                  style: context.text.bodySmall.copyWith(color: c.muted),
                                ),
                              ],
                            ],
                          ),
                        ),
                      if (!controller.soldOut) BoxesRow(controller: controller),
                      const SizedBox(height: 24),
                      ProductPromises(p),
                    ],
                  ],
                ),
              ),
              if (detailed) ...[Measures(controller: controller), ProductDetails(controller: controller)],
              if (controller.related case final related when related.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(AppSpace.screen, 40, AppSpace.screen, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 20,
                    children: [
                      SectionHead(title: t(lens ? 'pdp.moreTitle' : 'pdp.moreLike')),
                      ProductGrid(related),
                    ],
                  ),
                ),
              RecentlyViewed(exclude: p.slug),
              // The page's end clear of the buy bar (read here, where the Scaffold has made room for it).
              Builder(builder: (context) => SizedBox(height: 28 + MediaQuery.paddingOf(context).bottom)),
            ],
          ),
        ),
      );
    });
  }
}
