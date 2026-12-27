import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// Steps on a thin line, as the website's "What happens next": those reached in plum with when, the ones to come
/// hollow. An order's own four ([OrderSteps.of]), or what the courier reported.
class OrderSteps extends StatelessWidget {
  const OrderSteps(this.steps, {super.key});

  final List<({String title, String date, bool done})> steps;

  static const _order = ['processing', 'packed', 'shipped', 'delivered'];

  /// The four steps every order takes, whatever has happened yet; a pickup is collected, not delivered.
  factory OrderSteps.of(Map order) {
    final history = order['history'] as List? ?? const [];
    final reached = switch ('${order['order_status']}') {
      'returned' || 'partially_returned' => _order.length - 1, // it had arrived
      final status => _order.indexOf(status),
    };
    return OrderSteps([
      for (final (n, step) in _order.indexed)
        (
          title: switch (step) {
            'shipped' when order['pickup_point'] != null => t('order.readyToCollect'),
            'delivered' when order['pickup_point'] != null => t('order.collected'),
            _ => t('order.status.$step'),
          },
          date: when(history.where((h) => h['status'] == step).firstOrNull?['at'] as String?),
          done: n <= reached,
        ),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      children: [
        for (final (n, step) in steps.indexed)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 16,
              children: [
                SizedBox(
                  width: 13,
                  child: Column(
                    children: [
                      Container(
                        width: 13,
                        height: 13,
                        margin: const EdgeInsets.only(top: 4),
                        decoration: BoxDecoration(
                          color: step.done ? c.accent : null,
                          border: Border.all(color: step.done ? c.accent : c.line2),
                          shape: BoxShape.circle,
                        ),
                      ),
                      if (n < steps.length - 1)
                        Expanded(child: Container(width: 1, color: step.done ? c.accent : c.line2)),
                    ],
                  ),
                ),
                Expanded(
                  child: Padding(
                    padding: EdgeInsets.only(bottom: n < steps.length - 1 ? 18 : 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(step.title, style: context.text.bodyMedium.copyWith(fontWeight: FontWeight.w500)),
                        if (step.date.isNotEmpty)
                          Text(step.date, style: context.text.bodySmall.copyWith(color: c.muted)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
