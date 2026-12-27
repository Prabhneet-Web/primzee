import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/help/controller/help_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/menu_panel.dart';
import 'package:primzee/widgets/menu_row.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/skeleton_rows.dart';

/// Help: the ways to reach PRIMZEE (WhatsApp, contact, track an order), then every help and legal page staff
/// publish in Admin. Gift cards and About sit in Account, as the website's footer keeps them under PRIMZEE.
class HelpScreen extends GetView<HelpController> {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final whatsapp = '${ConfigService.to.config['support_whatsapp'] ?? ''}'.replaceAll(RegExp(r'\D'), '');
    return PageScaffold(
      title: t('nav.help'),
      onRefresh: controller.load,
      body: () => [
        MenuPanel(
          children: [
            if (whatsapp.isNotEmpty)
              MenuRow(
                icon: AppIcons.chat,
                title: t('nav.whatsapp'),
                onTap: () => launchUrl(Uri.parse('https://wa.me/$whatsapp'), mode: LaunchMode.externalApplication),
              ),
            MenuRow(icon: AppIcons.envelope, title: t('footer.contact'), onTap: () => Get.toNamed(AppRoutes.contact)),
            MenuRow(icon: AppIcons.truck, title: t('nav.track'), onTap: () => Get.toNamed(AppRoutes.track)),
          ],
        ),
        const SizedBox(height: 24),
        if (controller.loading.value)
          const SkeletonRows(thumb: false)
        else if (controller.failed.value)
          LoadFailed(onRetry: controller.load)
        else
          // The pages staff publish, grouped as the website's footer groups them: help, then legal.
          for (final (title, pages) in [
            (t('info.quickAnswers'), controller.answers),
            (
              t('footer.legal'),
              [
                for (final page in controller.items)
                  if (page['footer_group'] == 'legal') (AppIcons.sealCheck, page),
              ],
            ),
          ])
            if (pages.isNotEmpty) ...[
              MenuPanel(
                title: title,
                children: [
                  for (final (icon, page) in pages)
                    MenuRow(
                      icon: icon,
                      title: '${page['title']}',
                      onTap: () => Get.toNamed(AppRoutes.page, arguments: '${page['slug']}'),
                    ),
                ],
              ),
              const SizedBox(height: 24),
            ],
        // Qatar's e-commerce rules: the seller and its licence, shown wherever it sells (the website's footer).
        if (_seller() case final seller when seller.isNotEmpty)
          Text(
            seller,
            textAlign: TextAlign.center,
            style: context.text.bodySmall.copyWith(color: context.colors.muted),
          ),
        Text(
          t('footer.medical'),
          textAlign: TextAlign.center,
          style: context.text.bodySmall.copyWith(color: context.colors.muted),
        ),
      ],
    );
  }

  /// The company's name, CR, address and phone, then the licence: whichever staff have filled in.
  String _seller() {
    final config = ConfigService.to.config, company = config['company'] as Map? ?? const {};
    String of(String key) => '${company[key] ?? ''}';
    final licence = '${config['licence_number'] ?? ''}';
    return [
      of('name'),
      if (of('cr').isNotEmpty) t('footer.cr', {'n': of('cr')}),
      of('address'),
      // Kept left to right inside Arabic, so "+974" never jumps to the end.
      if (of('phone').isNotEmpty) '\u2066${of('phone')}\u2069',
      if (licence.isNotEmpty) t('footer.licence', {'n': licence}),
    ].where((part) => part.isNotEmpty).join(' · ');
  }
}
