import 'package:flutter/material.dart';

import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/notice_box.dart';

/// The prescription lenses in an order's glasses, as the website's GlassesLine (OrderView.tsx): the package, its
/// extras and who they're for, where the lab is with them, and the optician's question with the way to answer it.
class OrderLenses extends StatelessWidget {
  const OrderLenses(this.lenses, {super.key, required this.controller});

  final Map lenses;
  final OrderController controller;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, wearer = '${lenses['wearer_name'] ?? ''}', status = '${lenses['status']}';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        Text(
          t('bag.withLenses', {
                'lenses': [
                  lenses['package_name'],
                  lenses['lens_index'],
                  ...lenses['extras'] as List? ?? const [],
                ].where((s) => '${s ?? ''}'.isNotEmpty).join(' · '),
              }) +
              (wearer.isEmpty ? '' : ' · ${t('bag.lensesFor', {'name': '\u2068$wearer\u2069'})}'),
          style: context.text.bodySmall.copyWith(color: c.muted),
        ),
        DecoratedBox(
          decoration: BoxDecoration(color: c.hover, borderRadius: BorderRadius.circular(AppRadius.pill)),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            child: Text(t('order.lensStatus.$status'), style: context.text.labelSmall.copyWith(color: c.accent)),
          ),
        ),
        if (status == 'question') ...[
          NoticeBox(
            '${t('order.lensQuestion', {'question': '${lenses['question'] ?? ''}'})}\n${t('order.lensAnswer')}',
          ),
          OutlinedButton(
            onPressed: controller.busy.value ? null : () => controller.fixPrescription(lenses),
            child: Text(caps(t('account.rxEdit'))),
          ),
        ],
      ],
    );
  }
}
