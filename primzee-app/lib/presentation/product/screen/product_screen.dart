import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/utils/delivery.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/buy_bar.dart';
import 'package:primzee/widgets/compare_tray.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/widgets/item_density.dart';
import 'package:primzee/widgets/item_gallery.dart';
import 'package:primzee/widgets/item_picker.dart';
import 'package:primzee/widgets/lens_picker.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/option_block.dart';
import 'package:primzee/widgets/power_picker.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/price_text.dart';
import 'package:primzee/widgets/product_details.dart';
import 'package:primzee/widgets/product_gallery.dart';
import 'package:primzee/widgets/product_grid.dart';
import 'package:primzee/widgets/qty_stepper.dart';
import 'package:primzee/widgets/recently_viewed.dart';
import 'package:primzee/widgets/section_head.dart';
import 'package:primzee/widgets/swatches.dart';
import 'package:primzee/utils/whatsapp.dart';

/// The product page: the stage, brand and name, price, shade, power, boxes, the delivery and payment promises,
/// details, reviews and questions, more shades. Price and "Add to bag" stay at the bottom, always in reach. Glasses,
/// lashes and the rest show their photos and pick an item instead (web ItemView.tsx); lenses keep this page.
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
        return Scaffold(
          appBar: AppBar(),
          body: !controller.failed.value
              ? const Center(child: CircularProgressIndicator(strokeWidth: 1.5))
              : controller.offMessage.value.isNotEmpty
              // Its category is switched off in Admin: says so, with what other shoppers love (web NotSold.tsx).
              ? ListView(
                  padding: scale.getPadding(all: AppSpace.screen),
                  children: [
                    Center(child: Eyebrow(t('notSold.eyebrow'))),
                    EmptyState(
                      title: controller.offMessage.value,
                      text: t('notSold.text'),
                      action: OutlinedButton(
                        onPressed: () => AppRoutes.openShop(null),
                        child: Text(caps(t('notSold.cta'))),
                      ),
                    ),
                    const SizedBox(height: AppSpace.xl),
                    ProductGrid(shop.products.take(4).toList()),
                  ],
                )
              : controller.gone.value
              ? Center(
                  child: Padding(
                    padding: scale.getPadding(all: AppSpace.screen),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      spacing: AppSpace.md,
                      children: [
                        Text(t('pdp.notFound'), style: context.text.bodyLarge, textAlign: TextAlign.center),
                        OutlinedButton(onPressed: () => AppRoutes.openShop(null), child: Text(caps(t('notFound.cta')))),
                      ],
                    ),
                  ),
                )
              : LoadFailed(onRetry: controller.load),
        );
      }
      final v = controller.variant, config = ConfigService.to.config, lens = p.isLenses;
      final options = config['delivery_options'] as List? ?? const [];
      final badge = p.attr('merch_badge')?.label;
      final perBox = (controller.chosen.first ?? v.skus.firstOrNull)?.specs['pack_quantity'];
      final promises = [
        if (hasSameDay(options))
          (
            AppIcons.lightning,
            t('pdp.sameDay', {'time': '${config['same_day_cutoff']}', 'price': sameDayPrice(options)}),
          ),
        if (deliveryLine(options) case final line?) (AppIcons.truck, line),
        (
          AppIcons.shieldCheck,
          t('pdp.secure', {'methods': paymentList(config['payment_methods'] as List? ?? const [])}),
        ),
      ];
      final wished = shop.wished(v.code), comparing = shop.compare.contains(p.slug);
      return Scaffold(
        // The photo runs up under the bar, its buttons round glass; past the photo the bar turns to frosted glass.
        // The page scrolls on under the frosted buy bar too.
        extendBodyBehindAppBar: true,
        extendBody: true,
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          flexibleSpace: controller.solid.value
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
                  comparing ? AppIcons.checkCircle : AppIcons.arrowsLeftRight,
                  size: 22,
                  color: comparing ? c.accent : c.text,
                ),
                tooltip: t(comparing ? 'pdp.removeCompare' : 'pdp.addCompare'),
              ),
            ),
            const SizedBox(width: 12),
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
              // The details on the night, a sheet rising over the foot of the photo.
              Transform.translate(
                offset: const Offset(0, -28),
                child: Container(
                  decoration: BoxDecoration(
                    color: c.background,
                    borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
                  ),
                  padding: const EdgeInsets.fromLTRB(AppSpace.screen, 28, AppSpace.screen, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Eyebrow(
                        lens
                            ? t('pdp.eyebrow', {
                                    'family': v.attr('color_family')?.label ?? '',
                                    'wear': p.attr('replacement_schedule')?.label ?? '',
                                  }) +
                                  (badge == null ? '' : ' · $badge')
                            : p.highlightLabels.join(' · '),
                      ),
                      const SizedBox(height: 16),
                      Text(caps(p.brand), style: context.text.labelSmall.copyWith(color: c.muted)),
                      const SizedBox(height: 8),
                      Semantics(header: true, child: Text(p.name, style: context.text.displayMedium)),
                      const SizedBox(height: 20),
                      DecoratedBox(
                        decoration: BoxDecoration(
                          border: Border(bottom: BorderSide(color: c.line)),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.only(bottom: 22),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            spacing: 10,
                            children: [
                              Flexible(
                                child: PriceText(
                                  controller.priced?.price ?? p.priceFrom,
                                  // An item's own "was" once chosen (none if it isn't reduced), as the website.
                                  was: lens || controller.priced == null
                                      ? controller.priced?.compareAt ?? p.compareAtFrom
                                      : controller.priced!.compareAt,
                                  style: context.text.titleLarge.copyWith(fontSize: 19),
                                ),
                              ),
                              if (p.compareAtFrom != null)
                                DecoratedBox(
                                  decoration: BoxDecoration(
                                    color: c.sale,
                                    borderRadius: BorderRadius.circular(AppRadius.pill),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                    child: Text(
                                      caps(t('common.sale')),
                                      style: context.text.labelSmall.copyWith(color: c.onBand, height: 1),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                      if (p.ratingCount > 0) ...[
                        const SizedBox(height: 12),
                        Text(
                          t('pdp.rating', {'avg': (p.ratingAverage ?? 0).toStringAsFixed(1), 'count': p.ratingCount}),
                          style: context.text.bodySmall.copyWith(color: c.muted),
                        ),
                      ],
                      const SizedBox(height: 12),
                      Text(
                        p.shortDescription,
                        style: context.text.bodyLarge.copyWith(color: c.textSecondary, fontWeight: FontWeight.w300),
                      ),
                      // "Will it show on my brown eyes?": answered for this shade's effect, as the website.
                      if (p.attr('effect_intensity')?.value case final effect? when lens && effect.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(t('pdp.onDarkEyes.$effect'), style: context.text.bodyMedium.copyWith(color: c.muted)),
                      ],
                      if (p.attr('lash_density') case final density?
                          when !lens && ItemDensity.steps.contains(density.value)) ...[
                        const SizedBox(height: 12),
                        ItemDensity(density),
                      ],
                      const SizedBox(height: 6),
                      if (lens || p.variants.length > 1)
                        OptionBlock(
                          label: lens
                              ? t('pdp.shade')
                              : p.kind == 'glasses'
                              ? t('pdp.frameColour')
                              : t('pdp.version'),
                          value: v.name,
                          child: Swatches(
                            p.variants,
                            selected: controller.selected.value,
                            onSelect: controller.pickShade,
                            label: t('card.shadeGroup', {'name': p.name}),
                            large: true,
                            photo: lens ? null : (code) => p.photos(code).firstOrNull?.url,
                          ),
                        ),
                      if (v.tryOn)
                        // The try-on as a feature, not one more button: dark, with the plum eye of the Try on tab.
                        Padding(
                          padding: const EdgeInsets.only(top: 18),
                          child: Material(
                            color: c.band,
                            borderRadius: BorderRadius.circular(20),
                            clipBehavior: Clip.antiAlias,
                            child: InkWell(
                              onTap: () => Get.toNamed(AppRoutes.tryOn, arguments: v.code),
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Row(
                                  spacing: 14,
                                  children: [
                                    Container(
                                      width: 48,
                                      height: 48,
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        border: Border.all(color: c.glassEdge),
                                        gradient: const RadialGradient(
                                          center: Alignment(-.3, -.4),
                                          colors: [Color(0xFF8C4C7C), Color(0xFF5A2D4E), Color(0xFF2A1426)],
                                        ),
                                      ),
                                      child: Icon(AppIcons.eye, color: c.onBand, size: 24),
                                    ),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        spacing: 2,
                                        children: [
                                          Text(
                                            t('pdp.tryOn'),
                                            style: context.text.titleMedium.copyWith(color: c.onBand),
                                          ),
                                          Text(
                                            t('app.tryOnPrivate'),
                                            style: context.text.bodySmall.copyWith(color: c.bandMuted),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Icon(AppIcons.arrowForward, color: c.onBand, size: 18),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      if (lens)
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Text(t('pdp.renderNote'), style: context.text.bodySmall.copyWith(color: c.muted)),
                        ),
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
                      OptionBlock(
                        label: !lens
                            ? t('pdp.quantity')
                            : (controller.eachEye.value ? t('pdp.boxesPerEye') : t('pdp.boxes')) +
                                  (perBox == null
                                      ? ''
                                      // How many days a daily box lasts, for both eyes or for the one it's for, as the website.
                                      : p.attr('replacement_schedule')?.value == 'daily'
                                      ? controller.eachEye.value
                                            ? ' · ${t('pdp.lensesDailyEye', {'n': perBox})}'
                                            : ' · ${t('pdp.lensesDaily', {'n': perBox, 'days': (num.tryParse(perBox) ?? 0) ~/ 2})}'
                                      : ' · ${t('pdp.lensesPerBox', {'n': perBox})}'),
                        child: Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: QtyStepper(
                            value: controller.qty.value,
                            max: 10,
                            onChanged: (n) => controller.qty.value = n,
                          ),
                        ),
                      ),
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
                                  ButtonSegment(value: false, label: Text(caps(t('bag.oneTime')))),
                                  ButtonSegment(value: true, label: Text(caps(t('pdp.subscribe')))),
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
                      const SizedBox(height: 22),
                      for (final (icon, text) in promises)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            spacing: 12,
                            children: [
                              Icon(icon, size: 20, color: c.accent),
                              Expanded(
                                child: Text(text, style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
                              ),
                            ],
                          ),
                        ),
                      // "Which shade on dark brown eyes?": asked on WhatsApp, as shoppers here do (once a number is set).
                      if (whatsappChat(t('common.whatsappAbout', {'about': p.name})) case final chat?)
                        Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: TextButton.icon(
                            onPressed: () => launchUrl(chat, mode: LaunchMode.externalApplication),
                            icon: const Icon(AppIcons.chat, size: 18),
                            label: Text(t('info.whatsapp')),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              ProductDetails(controller: controller),
              if (controller.related case final related when related.isNotEmpty)
                ColoredBox(
                  color: c.surface,
                  child: Padding(
                    padding: sectionPadding,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: AppSpace.xxl,
                      children: [
                        SectionHead(title: t(lens ? 'pdp.moreTitle' : 'pdp.moreLike')),
                        ProductGrid(related),
                      ],
                    ),
                  ),
                ),
              RecentlyViewed(exclude: p.slug),
            ],
          ),
        ),
      );
    });
  }
}
