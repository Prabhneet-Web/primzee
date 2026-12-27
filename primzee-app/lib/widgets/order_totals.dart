import 'package:flutter/material.dart';

import 'package:primzee/presentation/bag/model/cart.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/summary_row.dart';

/// What an order being placed comes to, row by row, every amount the API's own (the quote's). The last, large row is what
/// is left to pay.
class OrderTotals extends StatelessWidget {
  const OrderTotals(this.q, {super.key});

  final Cart q;

  static num _n(String amount) => num.tryParse(amount) ?? 0;

  @override
  Widget build(BuildContext context) {
    // The cash-on-delivery fee has its own row; Delivery is what's left of `shipping`.
    final delivery = _n(q.shipping) - _n(q.codFee), stored = q.amountDue != q.total;
    final rule = Divider(height: 24, color: context.colors.line2);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SummaryRow(t('bag.subtotal'), money(q.subtotal)),
        if (q.couponDiscount > 0) SummaryRow(t('checkout.discount'), signed('−', money(q.couponDiscount))),
        if (q.pointsUsed > 0)
          SummaryRow(t('checkout.pointsRow', {'n': count(q.pointsUsed)}), signed('−', money(q.pointsDiscount))),
        SummaryRow(t('checkout.shipping'), delivery == 0 ? t('checkout.free') : money(delivery)),
        if (_n(q.codFee) > 0) SummaryRow(t('checkout.codFee'), money(q.codFee)),
        if (!stored) rule,
        SummaryRow(t('checkout.total'), money(q.total), total: !stored),
        if (_n(q.giftCardAmount) > 0) SummaryRow(t('checkout.giftCard'), signed('−', money(q.giftCardAmount))),
        if (_n(q.walletAmount) > 0) SummaryRow(t('checkout.walletRow'), signed('−', money(q.walletAmount))),
        if (stored) ...[rule, SummaryRow(t('checkout.toPay'), money(q.amountDue), total: true)],
      ],
    );
  }
}
