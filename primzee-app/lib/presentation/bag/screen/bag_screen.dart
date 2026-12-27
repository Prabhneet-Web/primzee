import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/delivery.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/assure_line.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/cart_line_tile.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/free_delivery_bar.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/skeleton_rows.dart';
import 'package:primzee/widgets/summary_row.dart';
import 'package:primzee/widgets/logo.dart';

/// The Bag tab: how many pieces, its lines with a hairline between, the summary with free delivery's progress and what
/// to expect, and Secure checkout pinned at the bottom.
class BagScreen extends StatelessWidget {
  const BagScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final service = CartService.to, c = context.colors;
    return PageScaffold(
      barTitle: const Logo(),
      title: t('bag.heading'),
      count: () {
        final n = service.cart.value?.itemCount ?? 0;
        return n == 0 ? '' : (n == 1 ? t('bag.piece') : t('bag.pieces', {'n': n}));
      },
      onRefresh: service.load,
      bottom: Obx(() {
        final cart = service.cart.value;
        if (cart == null || cart.lines.isEmpty) return const SizedBox.shrink();
        // The total where the eye lands, the one action beside it.
        return BottomBar(
          child: Row(
            spacing: 16,
            children: [
              // Capped, so the button keeps its room; a big total shrinks to fit.
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .42),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerStart,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(t('bag.estimated'), style: context.text.bodySmall.copyWith(color: c.muted)),
                      Text(
                        money(cart.total),
                        style: context.text.titleLarge.copyWith(
                          fontSize: 19.sp,
                          fontWeight: FontWeight.w700,
                          height: 1.25,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              Expanded(
                child: FilledButton(
                  // Not with something sold out in it (its line says so): the order would only be refused at the end.
                  onPressed: service.busy.value || cart.lines.any((l) => l.available == 0)
                      ? null
                      : () async {
                          await service.settled(); // a + tapped just before still reaches the bag first
                          Get.toNamed(AppRoutes.checkout);
                        },
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 8,
                    children: [
                      const Icon(AppIcons.lock, size: 16),
                      // Shrinks rather than cut with the biggest text.
                      Flexible(
                        child: FittedBox(fit: BoxFit.scaleDown, child: Text(t('bag.checkout'))),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      }),
      body: () {
        final cart = service.cart.value;
        if (cart == null) {
          return [service.failed.value ? LoadFailed(onRetry: service.load) : const SkeletonRows()];
        }
        if (cart.lines.isEmpty) {
          return [
            EmptyState(
              icon: AppIcons.handbag,
              title: t('bag.empty'),
              text: t('bag.emptyText'),
              action: OutlinedButton(
                onPressed: () => MainNavigationController.to.tab.value = MainNavigationController.shop,
                child: Text(t('bag.explore')),
              ),
            ),
          ];
        }
        // As the website's: free delivery is earned by what the goods cost after the code (points don't lose it).
        final free = cart.freeShippingFrom, paid = (num.tryParse(cart.subtotal) ?? 0) - cart.couponDiscount;
        final delivery = deliveryLine(cart.json['shipping_options'] as List? ?? const [], free);
        final payments = paymentList([
          for (final m in cart.paymentMethods)
            if (m != 'cash_on_delivery' || cart.codAvailable) m,
        ]);
        final offer = '${(ConfigService.to.config['home_offer'] as Map?)?['code'] ?? ''}';
        return [
          Divider(color: c.line2),
          for (final line in cart.lines) CartLineTile(line, key: ValueKey(line.key)),
          const SizedBox(height: 32),
          Semantics(
            header: true,
            child: Text(t('bag.summary'), style: context.text.titleLarge.copyWith(fontSize: 20.sp)),
          ),
          const SizedBox(height: 8),
          if (free != null) FreeDeliveryBar(subtotal: '$paid', freeFrom: free),
          SummaryRow(t('bag.subtotal'), money(cart.subtotal)),
          if ((num.tryParse(cart.discount) ?? 0) > 0)
            SummaryRow(cart.coupon ?? t('checkout.discount'), signed('−', money(cart.discount))),
          SummaryRow(t('checkout.shipping'), t('bag.deliveryAtCheckout'), quiet: true),
          Divider(height: 28, color: c.line2),
          SummaryRow(t('bag.estimated'), money(cart.total), total: true),
          const SizedBox(height: 20),
          // Signed in with credit: checkout uses the wallet by itself, so say so before they get there.
          if (Get.find<AccountController>().wallet.value case final w?
              when (num.tryParse('${w['balance']}') ?? 0) > 0 && w['enabled'] != false) ...[
            NoticeBox(
              [
                (num.tryParse('${w['balance']}') ?? 0) < (num.tryParse('${w['min_use']}') ?? 0)
                    ? t('bag.walletBelowMin', {'amount': money(w['balance']), 'least': money(w['min_use'])})
                    : t('bag.walletApplied', {'amount': money(w['balance'])}),
                if ((num.tryParse('${w['expiring_amount']}') ?? 0) > 0 && w['expiring_on'] != null)
                  '<b>${t('bag.walletExpiring', {'amount': money(w['expiring_amount']), 'date': day('${w['expiring_on']}')})}</b>',
              ].join(' '),
              icon: AppIcons.wallet,
            ),
            const SizedBox(height: 20),
          ],
          Column(
            spacing: 12,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // The bar above has said it, and counts what is left after a code.
              if (delivery != null && free == null) AssureLine(AppIcons.truck, delivery),
              if (payments.isNotEmpty) AssureLine(AppIcons.shieldCheck, t('pdp.secure', {'methods': payments})),
              // No code used yet: the one that is running (Admin › Home).
              if ((cart.coupon ?? '').isEmpty && offer.isNotEmpty)
                Text(t('home.codeUse', {'code': offer}), style: context.text.bodyMedium.copyWith(color: c.muted)),
            ],
          ),
        ];
      },
    );
  }
}
