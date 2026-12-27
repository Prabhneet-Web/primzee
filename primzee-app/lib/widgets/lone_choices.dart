import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/frame_measures.dart';

/// What there's no choice in, one quiet line under the price: "Size 52-18-145", "Curl C · Natural lift". A frame's
/// leads to the drawing that says what the numbers mean.
class LoneChoices extends StatelessWidget {
  const LoneChoices({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, c = context.colors, words = context.text.labelMedium;
    final lone = controller.axes.where((a) => a.options.length == 1).toList();
    if (lone.isEmpty) return const SizedBox.shrink();
    final drawn = p.kind == 'glasses' && FrameMeasures.sizesOf(p, controller.sized).isNotEmpty;
    final line = Container(
      constraints: const BoxConstraints(minHeight: 44),
      alignment: AlignmentDirectional.centerStart,
      child: Wrap(
        spacing: 12,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          for (final (i, a) in lone.indexed)
            Text.rich(
              TextSpan(
                text: '${a.name} ',
                style: words.copyWith(fontWeight: FontWeight.w500, color: c.textSecondary),
                children: [
                  TextSpan(
                    text: '\u2068${a.options.first.label}\u2069',
                    style: words.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
                  ),
                  if (a.options.first.hint.isNotEmpty)
                    TextSpan(
                      text: ' · ${a.options.first.hint}',
                      style: words.copyWith(fontWeight: FontWeight.w500, color: c.muted),
                    ),
                  if (drawn && i == lone.length - 1)
                    WidgetSpan(
                      alignment: PlaceholderAlignment.middle,
                      child: Padding(
                        padding: const EdgeInsetsDirectional.only(start: 8),
                        child: Icon(AppIcons.caretDown, size: 16, color: c.accent),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
    return drawn
        ? Semantics(
            button: true,
            child: InkWell(onTap: () => controller.show(controller.measuresKey, .1), child: line),
          )
        : line;
  });
}
