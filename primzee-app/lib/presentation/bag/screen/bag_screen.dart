import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/cart_line_tile.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/free_delivery_bar.dart';
import 'package:primzee/widgets/grid_skeleton.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/summary_row.dart';
import 'package:primzee/widgets/logo.dart';

/// The Bag tab: how many pieces, free delivery progress, each line on its own card, the summary, and Secure
/// checkout pinned at the bottom.
class BagScreen extends StatelessWidget {
  const BagScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final service = CartService.to, c = context.colors;
    return PageScaffold(
      barTitle: const Logo(),
      title: t('bag.heading'),
      note: () {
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
                        style: context.text.headlineMedium.copyWith(
                          height: 1.15,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              Expanded(
                child: FilledButton(
                  onPressed: service.busy.value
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
                        child: FittedBox(fit: BoxFit.scaleDown, child: Text(caps(t('bag.checkout')))),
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
          return [
            service.failed.value ? LoadFailed(onRetry: service.load) : GridSkeleton(label: t('shop.loading'), count: 2),
          ];
        }
        if (cart.lines.isEmpty) {
          return [
            EmptyState(
              title: plain(t('bag.empty')),
              text: t('bag.emptyText'),
              action: OutlinedButton(
                onPressed: () => MainNavigationController.to.tab.value = MainNavigationController.shop,
                child: Text(caps(t('bag.explore'))),
              ),
            ),
          ];
        }
        return [
          if (cart.freeShippingFrom case final from?) ...[
            // Earned by what the goods cost after the code, as checkout counts it (points don't lose it).
            FreeDeliveryBar(subtotal: '${(num.tryParse(cart.subtotal) ?? 0) - cart.couponDiscount}', freeFrom: from),
            const SizedBox(height: 18),
          ],
          Column(spacing: 12, children: [for (final line in cart.lines) CartLineTile(line, key: ValueKey(line.sku))]),
          const SizedBox(height: 24),
          SectionCard(
            title: t('bag.summary'),
            children: [
              Column(
                children: [
                  SummaryRow(t('bag.subtotal'), money(cart.subtotal)),
                  if ((num.tryParse(cart.discount) ?? 0) > 0)
                    SummaryRow(t('checkout.discount'), '−${money(cart.discount)}', accent: true),
                  SummaryRow(t('checkout.shipping'), t('bag.deliveryAtCheckout')),
                  const Divider(height: 24),
                  SummaryRow(t('bag.estimated'), money(cart.total), total: true),
                ],
              ),
              Text(t('bag.note'), style: context.text.bodySmall.copyWith(color: c.muted)),
            ],
          ),
          // Signed in with credit: checkout uses the wallet by itself, so say so before they get there.
          if (Get.find<AccountController>().wallet.value case final w?
              when (num.tryParse('${w['balance']}') ?? 0) > 0 && w['enabled'] != false) ...[
            const SizedBox(height: 16),
            NoticeBox(
              [
                (num.tryParse('${w['balance']}') ?? 0) < (num.tryParse('${w['min_use']}') ?? 0)
                    ? t('bag.walletBelowMin', {'amount': money(w['balance']), 'least': money(w['min_use'])})
                    : t('bag.walletApplied', {'amount': money(w['balance'])}),
                if ((num.tryParse('${w['expiring_amount']}') ?? 0) > 0 && w['expiring_on'] != null)
                  t('bag.walletExpiring', {'amount': money(w['expiring_amount']), 'date': day('${w['expiring_on']}')}),
              ].join(' '),
              icon: AppIcons.wallet,
            ),
          ],
        ];
      },
    );
  }
}
