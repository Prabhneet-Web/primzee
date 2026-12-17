import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/appearance_sheet.dart';
import 'package:primzee/widgets/menu_panel.dart';
import 'package:primzee/widgets/menu_row.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/stat_card.dart';
import 'package:primzee/widgets/logo.dart';

/// The Account tab, as the website's account page. Signed out: Sign in on a panel, why sign in, and tracking an
/// order without an account. Signed in: the welcome, wallet and points at a glance, every account page, the
/// language, and signing out.
class AccountScreen extends GetView<AccountController> {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, auth = AuthService.to, words = WordsService.to;
    return PageScaffold(
      barTitle: const Logo(),
      eyebrow: t('account.eyebrow'),
      title: t('account.title'),
      note: () {
        final first = '${auth.me.value?['first_name'] ?? ''}';
        return auth.me.value == null ? '' : t('account.welcome', {'name': first.isEmpty ? '' : ', $first'});
      },
      onRefresh: () => Future.wait([auth.loadMe(), controller.load()]),
      body: () {
        final me = auth.me.value;
        final language = MenuRow(
          icon: AppIcons.globe,
          title: t('account.language'),
          trailing: Text(
            words.isArabic ? 'English' : 'العربية',
            style: context.text.bodyMedium.copyWith(color: c.accent, fontWeight: FontWeight.w600),
          ),
          onTap: () => words.use(words.isArabic ? 'en' : 'ar'),
        );
        final appearance = MenuRow(
          icon: AppIcons.circleHalf,
          title: t('app.appearance'),
          subtitle: t('app.appearances.${AppTheme.appearance.value}'), // under the title: wraps at any text size
          onTap: AppearanceSheet.open,
        );
        // The website's footer keeps these under PRIMZEE, not Help.
        final primzee = MenuPanel(
          title: t('footer.primzee'),
          children: [
            MenuRow(icon: AppIcons.gift, title: t('gift.metaTitle'), onTap: () => Get.toNamed(AppRoutes.giftCards)),
            MenuRow(icon: AppIcons.eye, title: t('about.eyebrow'), onTap: () => Get.toNamed(AppRoutes.about)),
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
                FilledButton(
                  onPressed: () => Get.toNamed(AppRoutes.signIn),
                  child: Text(caps(t('account.signInTitle'))),
                ),
              ],
            ),
            const SizedBox(height: 12),
            MenuPanel(
              title: t('account.whyTitle'),
              children: [
                for (final (icon, title, text) in [
                  (AppIcons.receipt, t('account.whyOrders'), t('account.whyOrdersText')),
                  (AppIcons.repeat, t('account.whyReorder'), t('account.whyReorderText')),
                  (AppIcons.heart, t('account.whySaved'), t('account.whySavedText')),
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
            const SizedBox(height: 24),
            MenuPanel(
              children: [
                MenuRow(
                  icon: AppIcons.heart,
                  title: t('account.wishlist'),
                  onTap: () => Get.toNamed(AppRoutes.wishlist),
                ),
                MenuRow(icon: AppIcons.question, title: t('nav.help'), onTap: () => Get.toNamed(AppRoutes.help)),
                language,
                appearance,
              ],
            ),
            const SizedBox(height: 24),
            primzee,
          ];
        }
        final wallet = controller.wallet.value, rewards = controller.rewards.value;
        // Signing out: small plain links, as on the website (not the spaced capitals of the other links).
        final quiet = TextButton.styleFrom(
          foregroundColor: c.textSecondary,
          textStyle: context.text.bodyMedium.copyWith(decoration: TextDecoration.underline, letterSpacing: 0),
        );
        final soon = wallet != null && (num.tryParse('${wallet['expiring_amount']}') ?? 0) > 0;
        return [
          // Both figures the same height, whatever their notes.
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 12,
              children: [
                if (wallet != null && wallet['enabled'] != false)
                  Expanded(
                    child: StatCard(
                      eyebrow: t('account.wallet'),
                      value: money(wallet['balance']),
                      warning: soon && wallet['expiring_on'] != null
                          ? t('account.walletSoon', {
                              'amount': money(wallet['expiring_amount']),
                              'date': day('${wallet['expiring_on']}'),
                            })
                          : null,
                      onTap: () => Get.toNamed(AppRoutes.wallet),
                    ),
                  ),
                if (rewards != null && rewards['enabled'] != false)
                  Expanded(
                    child: StatCard(
                      eyebrow: t('account.rewards'),
                      value: count(rewards['balance']),
                      note: t('account.pointsWorthShort', {'value': money(rewards['balance_value'])}),
                      // Only worth a warning in the last 30 days, as the website.
                      warning: switch (DateTime.tryParse('${rewards['expires_on']}')) {
                        final on? when on.difference(DateTime.now()).inDays < 30 => t('account.pointsSoon', {
                          'date': day('${rewards['expires_on']}'),
                        }),
                        _ => null,
                      },
                      onTap: () => Get.toNamed(AppRoutes.rewards),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          MenuPanel(
            children: [
              for (final (icon, title, route) in [
                (AppIcons.receipt, t('account.orders'), AppRoutes.orders),
                (AppIcons.heart, t('account.wishlist'), AppRoutes.wishlist),
                (AppIcons.wallet, t('account.wallet'), AppRoutes.wallet),
                (AppIcons.star, t('account.rewards'), AppRoutes.rewards),
                (AppIcons.gift, t('app.giftCardsBought'), AppRoutes.boughtGiftCards),
                (AppIcons.mapPin, t('account.addresses'), AppRoutes.addresses),
                (AppIcons.idCard, t('account.prescriptions'), AppRoutes.prescriptions),
                (AppIcons.repeat, t('account.reorders'), AppRoutes.reorders),
                (AppIcons.bell, t('account.reminders'), AppRoutes.reminders),
                (AppIcons.user, t('account.profile'), AppRoutes.profile),
                (AppIcons.question, t('nav.help'), AppRoutes.help),
              ])
                MenuRow(icon: icon, title: title, onTap: () => Get.toNamed(route)),
              language,
              appearance,
            ],
          ),
          const SizedBox(height: 24),
          primzee,
          const SizedBox(height: 20),
          // Signing out: quiet links apart from the rest, as on the website.
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(onPressed: auth.signOut, style: quiet, child: Text(t('account.signOut'))),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => auth.signOut(everywhere: true),
              style: quiet,
              child: Text(t('account.signOutAll')),
            ),
          ),
        ];
      },
    );
  }
}
