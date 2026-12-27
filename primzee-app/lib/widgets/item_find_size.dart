import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/widgets/labeled_field.dart';

/// "Find my size": the three numbers printed inside the shopper's own pair choose the nearest size here (web
/// ItemView's FindSize). The numbers stay left to right in Arabic too.
class ItemFindSize extends StatelessWidget {
  const ItemFindSize({super.key, required this.controller, required this.onFound});

  final ProductController controller;
  final ValueChanged<String> onFound;

  @override
  Widget build(BuildContext context) => Obx(() {
    final mine = controller.myPair,
        found = controller.nearestSize(mine),
        c = context.colors,
        names = controller.product.value!.itemDetails;
    return Theme(
      data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
      child: ExpansionTile(
        title: Text(
          t('pdp.findSize'),
          style: context.text.labelMedium.copyWith(
            color: c.textSecondary,
            decoration: TextDecoration.underline,
            decorationColor: c.muted,
          ),
        ),
        tilePadding: EdgeInsets.zero,
        minTileHeight: 44,
        shape: const Border(),
        collapsedShape: const Border(),
        childrenPadding: const EdgeInsets.only(bottom: 8),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(t('pdp.findSizeHelp'), style: context.text.bodyMedium.copyWith(color: c.muted)),
          const SizedBox(height: 12),
          Directionality(
            textDirection: TextDirection.ltr,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              spacing: 10,
              children: [
                for (final (code, _, example) in ProductController.measures)
                  Expanded(
                    child: LabeledField(
                      label: names.where((d) => d.code == code).firstOrNull?.name ?? code,
                      child: TextField(
                        keyboardType: TextInputType.number,
                        inputFormatters: const [LatinDigits()],
                        decoration: InputDecoration(hintText: example),
                        onChanged: (text) {
                          mine[code] = text;
                          if (controller.nearestSize(mine) case final size?) onFound(size.code);
                        },
                      ),
                    ),
                  ),
              ],
            ),
          ),
          Semantics(
            liveRegion: true,
            child: Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Text(
                found == null ? '' : t('pdp.findSizeFound', {'size': found.label}),
                style: context.text.bodyMedium.copyWith(color: c.textSecondary),
              ),
            ),
          ),
        ],
      ),
    );
  });
}
