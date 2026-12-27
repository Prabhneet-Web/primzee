import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/delivery.dart';
import 'package:primzee/utils/whatsapp.dart';
import 'package:primzee/widgets/assure_line.dart';

/// Under the choices: when it comes, what delivery costs, how she pays and who to ask, then once what it is, with the
/// category's safety note from Admin.
class ProductPromises extends StatelessWidget {
  const ProductPromises(this.product, {super.key});

  final Product product;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = product, config = ConfigService.to.config, c = context.colors;
    final options = config['delivery_options'] as List? ?? const [];
    final chat = whatsappChat(t('common.whatsappAbout', {'about': p.name}));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (icon, text) in [
          if (hasSameDay(options))
            (
              AppIcons.truck,
              t('pdp.sameDay', {'time': '${config['same_day_cutoff']}', 'price': sameDayPrice(options)}),
            ),
          if (deliveryLine(options) case final line?) (AppIcons.truck, line),
          (
            AppIcons.shieldCheck,
            t('pdp.secure', {'methods': paymentList(config['payment_methods'] as List? ?? const [])}),
          ),
        ])
          Padding(padding: const EdgeInsets.only(bottom: 12), child: AssureLine(icon, text)),
        // "Which shade on dark brown eyes?": asked on WhatsApp, as shoppers here do (once a number is set).
        if (chat != null)
          Semantics(
            link: true,
            child: InkWell(
              onTap: () => launchUrl(chat, mode: LaunchMode.externalApplication),
              child: Container(
                constraints: const BoxConstraints(minHeight: 44),
                alignment: AlignmentDirectional.topStart,
                child: AssureLine(AppIcons.chat, t('info.whatsapp'), link: true),
              ),
            ),
          ),
        SizedBox(height: chat == null ? 12 : 4), // 24 under the last promise
        Text(
          p.longDescription.isEmpty ? p.shortDescription : p.longDescription,
          style: context.text.bodyLarge.copyWith(color: c.textSecondary, height: 1.6),
        ),
        for (final note in [p.category?.safetyNote ?? '', if (p.isLenses) t('pdp.renderNote')])
          if (note.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(note, style: context.text.bodyMedium.copyWith(color: c.muted, height: 1.5)),
            ),
      ],
    );
  });
}
