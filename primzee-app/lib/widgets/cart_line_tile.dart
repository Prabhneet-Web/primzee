import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/item_photo.dart';
import 'package:primzee/widgets/pick_sheet.dart';
import 'package:primzee/widgets/power_change_sheet.dart';
import 'package:primzee/widgets/price_text.dart';
import 'package:primzee/widgets/qty_stepper.dart';
import 'package:primzee/widgets/select_field.dart';

/// A line in the bag, a hairline under it: its picture; the brand, the name in Playfair and the price beside it; the box
/// and, for several, the price of each. A lens's shade and power change in place, in a sheet (glasses and lashes: their
/// colour and item in words, another is picked on their page); glasses' prescription lenses; the reorder reminder; then
/// how many, and Remove. As the website's LineItem (commerce.tsx).
class CartLineTile extends StatelessWidget {
  const CartLineTile(this.line, {super.key});

  final CartLine line;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, cart = CartService.to, lenses = line.lenses, isLens = line.kind == 'lenses';
    final quiet = context.text.bodyMedium.copyWith(color: c.muted);
    // The lenses can't be made as chosen any more, or it sold out: said on the line, as the website.
    Widget problem(String words) => Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Semantics(
        liveRegion: true,
        child: Text(
          words,
          style: quiet.copyWith(color: c.error, fontWeight: FontWeight.w500),
        ),
      ),
    );
    final meta = [
      if (line.pack.isNotEmpty)
        t('bag.lensesPerBox', {'n': line.pack})
      else if (!isLens)
        '${line.shade} · ${itemText(line.label, line.power)}',
      if (line.quantity > 1) t('bag.each', {'price': money(line.unitPrice)}), // one: the price beside the name
    ].join(' · ');
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 20),
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: c.line)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 16,
        children: [
          InkWell(
            onTap: () => AppRoutes.openProduct(line.slug, shade: line.variantCode),
            borderRadius: BorderRadius.circular(AppRadius.md),
            child: ItemPhoto(kind: line.kind, hex: line.hex, image: line.image, label: '${line.name}, ${line.shade}'),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  spacing: 12,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        spacing: 4,
                        children: [
                          if (line.brand.isNotEmpty) Eyebrow(line.brand, color: c.muted),
                          Text(line.name, style: context.text.headlineSmall.copyWith(fontSize: 20.sp, height: 1.1)),
                        ],
                      ),
                    ),
                    // A very big price with large text shrinks: the name keeps its room.
                    ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .3),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: PriceText('${line.price}', style: context.text.titleLarge.copyWith(fontSize: 16.sp)),
                      ),
                    ),
                  ],
                ),
                if (meta.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(meta, style: quiet),
                  ),
                if (lenses != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      t('bag.withLenses', {
                            'lenses': [
                              lenses['package_name'],
                              lenses['lens_index'],
                              ...lenses['extras'] as List? ?? const [],
                            ].where((s) => '${s ?? ''}'.isNotEmpty).join(' · '),
                          }) +
                          ('${lenses['prescription_name'] ?? ''}'.isEmpty
                              ? ''
                              : ' · ${t('bag.lensesFor', {'name': '\u2068${lenses['prescription_name']}\u2069'})}'),
                      style: quiet,
                    ),
                  ),
                if ('${lenses?['problem'] ?? ''}' case final words when words.isNotEmpty) problem(words),
                if (line.available == 0) problem(t('bag.unavailable')),
                if (isLens) ...[
                  const SizedBox(height: 12),
                  SelectField(
                    label: t('bag.shade'),
                    value: line.shade,
                    onTap: () => PowerChangeSheet.open(line, shades: true),
                  ),
                  const SizedBox(height: 12),
                  SelectField(
                    label: t('bag.power'),
                    value: line.power == '0' ? t('bag.noPower') : power(line.power),
                    onTap: () => PowerChangeSheet.open(line),
                  ),
                ],
                // A reminder is a message: offered once one can be sent, for what can be subscribed to.
                if (ConfigService.to.channels.isNotEmpty && line.canReorder || line.reorderDays != null) ...[
                  const SizedBox(height: 12),
                  SelectField(label: t('bag.reorderLabel'), value: _reminder(line.reorderDays), onTap: _pickReminder),
                ],
                const SizedBox(height: 14),
                // Under each other when the text is very large.
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  runSpacing: 4,
                  children: [
                    Obx(
                      () => QtyStepper(
                        value: cart.quantityOf(line),
                        max: line.available.clamp(1, 20),
                        onChanged: (n) => cart.setQuantity(line, n),
                      ),
                    ),
                    TextButton.icon(
                      onPressed: _remove,
                      style: TextButton.styleFrom(
                        foregroundColor: c.muted,
                        padding: EdgeInsets.zero, // in line with the price
                        textStyle: context.text.bodyMedium.copyWith(fontWeight: FontWeight.w500),
                      ),
                      icon: const Icon(AppIcons.x, size: 16),
                      label: Text(t('bag.remove'), semanticsLabel: '${t('bag.remove')}, ${line.name}'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  static String _reminder(int? days) => days == null ? t('bag.oneTime') : t('bag.reorderEvery', {'n': days});

  void _pickReminder() {
    final offered = [...ConfigService.to.config['reorder_intervals'] as List? ?? const []].cast<int>();
    openSheet(
      PickSheet(
        title: t('bag.reorderLabel'),
        about: line.name,
        picks: [
          for (final days in <int?>{null, ...offered, line.reorderDays})
            (
              picture: null,
              name: _reminder(days),
              note: '',
              chosen: days == line.reorderDays,
              onTap: () async {
                if (days == line.reorderDays || await CartService.to.remind(line, days)) Get.back();
              },
            ),
        ],
      ),
    );
  }

  /// Removed at once, with Undo on the toast (the same items back, glasses with their lenses), as on the website.
  Future<void> _remove() async {
    final cart = CartService.to, lenses = line.lenses;
    if (!await cart.remove(line)) return;
    showToast(
      t('bag.removed', {'name': line.name}),
      actionLabel: t('bag.undo'),
      onAction: () => cart.add([
        {
          'sku_code': line.sku,
          'quantity': line.quantity,
          if (lenses?['prescription_id'] != null)
            'lenses': {
              'use': lenses!['use'],
              'package_id': lenses['package_id'],
              'extra_ids': lenses['extra_ids'] ?? const [],
              'prescription_id': lenses['prescription_id'],
            },
        },
      ], reorderDays: line.reorderDays),
    );
  }
}
