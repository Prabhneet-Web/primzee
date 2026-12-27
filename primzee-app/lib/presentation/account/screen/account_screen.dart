import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/appearance_sheet.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/logo.dart';
import 'package:primzee/widgets/menu_group.dart';
import 'package:primzee/widgets/menu_panel.dart';
import 'package:primzee/widgets/menu_row.dart';
import 'package:primzee/widgets/order_card.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/stat_card.dart';

/// The Account tab, as the website's account page. Signed out: Sign in on a panel, why sign in, and tracking an
/// order without an account. Signed in: the welcome, wallet and points at a glance, an order on its way, then every
/// account page in its group (the language and appearance are the app's own), and signing out.
class AccountScreen extends GetView<AccountController> {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, auth = AuthService.to, words = WordsService.to;
    return Obx(() {
      final me = auth.me.value, first = '${me?['first_name'] ?? ''}';
      return PageScaffold(
        barTitle: const Logo(),
        title: me == null
            ? t('account.title')
            : t('account.welcome', {'name': first.isEmpty ? '' : '${words.isArabic ? '،' : ','} $first'}),
        onRefresh: () => Future.wait([auth.loadMe(), controller.load()]),
        body: () {
          MenuRow link(IconData icon, String title, String route) =>
              MenuRow(grouped: true, icon: icon, title: title, onTap: () => Get.toNamed(route));
          final settings = [
            MenuRow(
              grouped: true,
              icon: AppIcons.globe,
              title: t('account.language'),
              trailing: Text(
                words.isArabic ? 'English' : 'العربية',
                style: context.text.labelMedium.copyWith(color: c.accent),
              ),
              onTap: () => words.use(words.isArabic ? 'en' : 'ar'),
            ),
            MenuRow(
              grouped: true,
              icon: AppIcons.circleHalf,
              title: t('app.appearance'),
              subtitle: t('app.appearances.${AppTheme.appearance.value}'), // under the title: wraps at any text size
              onTap: AppearanceSheet.open,
            ),
          ];
          // The website's footer: what the shop itself is about.
          final primzee = MenuGroup(
            title: t('footer.primzee'),
            rows: [
              link(AppIcons.gift, t('gift.metaTitle'), AppRoutes.giftCards),
              link(AppIcons.storefront, t('about.eyebrow'), AppRoutes.about),
              link(AppIcons.question, t('nav.help'), AppRoutes.help),
            ],
          );
          if (me == null && auth.waiting) return [LoadFailed(onRetry: auth.loadMe)];
          if (me == null) {
            return [
              SectionCard(
                title: t('account.signInTitle'),
                children: [
                  Text(
                    t('account.signInLede', {'ways': t('account.signInPhone')}),
                    style: context.text.bodyMedium.copyWith(color: c.textSecondary),
                  ),
                  FilledButton(onPressed: () => Get.toNamed(AppRoutes.signIn), child: Text(t('account.signInTitle'))),
                ],
              ),
              const SizedBox(height: 8),
              MenuPanel(
                title: t('account.whyTitle'),
                children: [
                  for (final (icon, title, text) in [
                    (AppIcons.truck, t('account.whyOrders'), t('account.whyOrdersText')),
                    (AppIcons.handbag, t('account.whyReorder'), t('account.whyReorderText')),
                    (AppIcons.mapPin, t('account.whySaved'), t('account.whySavedText')),
                  ])
                    MenuRow(icon: icon, title: title, subtitle: text),
                  MenuRow(
                    icon: AppIcons.eye,
                    title: t('account.whyTrack'),
                    subtitle: t('account.whyTrackText'),
                    onTap: () => Get.toNamed(AppRoutes.track),
                  ),
                ],
              ),
              const SizedBox(height: 28),
              MenuGroup(
                title: t('account.navShopping'),
                rows: [link(AppIcons.heart, t('account.wishlist'), AppRoutes.wishlist)],
              ),
              MenuGroup(title: t('account.navSettings'), rows: settings),
              primzee,
            ];
          }
          final wallet = controller.wallet.value, rewards = controller.rewards.value;
          final soon = wallet != null && (num.tryParse('${wallet['expiring_amount']}') ?? 0) > 0;
          return [
            // Both figures the same height, whatever their notes; there from the start, their amounts a moment later.
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 10,
                children: [
                  if (wallet == null ? controller.loading.value : wallet['enabled'] != false)
                    Expanded(
                      child: StatCard(
                        icon: AppIcons.wallet,
                        label: t('account.wallet'),
                        value: wallet == null ? '\u00a0' : money(wallet['balance']),
                        note: wallet != null && (num.tryParse('${wallet['balance']}') ?? 0) == 0
                            ? t('account.walletCodeHelp')
                            : null,
                        warning: soon && wallet['expiring_on'] != null
                            ? t('account.walletSoon', {
                                'amount': money(wallet['expiring_amount']),
                                'date': dayAs('${wallet['expiring_on']}', 'd MMM'),
                              })
                            : null,
                        onTap: () => Get.toNamed(AppRoutes.wallet),
                      ),
                    ),
                  if (rewards == null ? controller.loading.value : rewards['enabled'] != false)
                    Expanded(
                      child: StatCard(
                        icon: AppIcons.star,
                        label: t('account.rewards'),
                        value: rewards == null ? '\u00a0' : count(rewards['balance']),
                        note: rewards == null
                            ? '\u00a0'
                            : t('account.pointsWorthShort', {'value': money(rewards['balance_value'])}),
                        // Only worth a warning in the last 30 days, as the website.
                        warning: switch (DateTime.tryParse('${rewards?['expires_on']}')) {
                          final on? when on.difference(DateTime.now()).inDays < 30 => t('account.pointsSoon', {
                            'date': dayAs('${rewards?['expires_on']}', 'd MMM'),
                          }),
                          _ => null,
                        },
                        onTap: () => Get.toNamed(AppRoutes.rewards),
                      ),
                    ),
                ],
              ),
            ),
            if (controller.coming.value case final order?) ...[const SizedBox(height: 14), OrderCard(order)],
            const SizedBox(height: 24),
            MenuGroup(
              title: t('account.navShopping'),
              rows: [
                link(AppIcons.box, t('account.orders'), AppRoutes.orders),
                link(AppIcons.repeat, t('account.reorders'), AppRoutes.reorders),
                link(AppIcons.bell, t('account.reminders'), AppRoutes.reminders),
                link(AppIcons.eye, t('account.prescriptions'), AppRoutes.prescriptions),
                link(AppIcons.mapPin, t('account.addresses'), AppRoutes.addresses),
                link(AppIcons.heart, t('account.wishlist'), AppRoutes.wishlist),
              ],
            ),
            MenuGroup(
              title: t('account.navMoney'),
              rows: [
                link(AppIcons.wallet, t('account.wallet'), AppRoutes.wallet),
                link(AppIcons.star, t('account.rewards'), AppRoutes.rewards),
                link(AppIcons.gift, t('app.giftCardsBought'), AppRoutes.boughtGiftCards),
              ],
            ),
            MenuGroup(
              title: t('account.navSettings'),
              rows: [
                link(AppIcons.user, t('account.profile'), AppRoutes.profile),
                link(AppIcons.shieldCheck, t('account.privacy'), AppRoutes.privacy),
                ...settings,
              ],
            ),
            primzee,
            MenuGroup(
              rows: [
                MenuRow(
                  grouped: true,
                  opens: false,
                  icon: AppIcons.signOut,
                  title: t('account.signOut'),
                  onTap: auth.signOut,
                ),
              ],
            ),
          ];
        },
      );
    });
  }
}
