import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/account/controller/track_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/menu_row.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/utils/whatsapp.dart';

/// Track your order without an account: the order number and the mobile number used, on one card, then where to
/// find the number.
class TrackScreen extends GetView<TrackController> {
  const TrackScreen({super.key});

  @override
  Widget build(BuildContext context) => PageScaffold(
    title: t('track.title'),
    intro: t('track.lede'),
    body: () => [
      SectionCard(
        children: [
          LabeledField(
            label: t('track.number'),
            required: true,
            child: TextField(
              controller: controller.number,
              textCapitalization: TextCapitalization.characters,
              textInputAction: TextInputAction.next,
              decoration: const InputDecoration(hintText: 'PRZ-26-XXXXXX'),
            ),
          ),
          LabeledField(
            label: t('track.phone'),
            required: true,
            error: controller.error.value.isEmpty ? null : controller.error.value,
            child: TextField(
              controller: controller.phone,
              keyboardType: TextInputType.phone,
              inputFormatters: const [LatinDigits()],
              textDirection: TextDirection.ltr,
              autofillHints: const [AutofillHints.telephoneNumber],
              onSubmitted: (_) => controller.find(),
              decoration: const InputDecoration(hintText: '+974 5555 1234'),
            ),
          ),
          FilledButton(onPressed: controller.busy.value ? null : controller.find, child: Text(caps(t('track.submit')))),
        ],
      ),
      NoticeBox('${t('track.whereTitle')} ${t('track.whereText')}', icon: AppIcons.question),
      const SizedBox(height: 16),
      MenuRow(
        icon: AppIcons.chat,
        title: t('track.helpTitle'),
        subtitle: t('track.helpText'),
        // WhatsApp once Settings has a number: where shoppers here ask "where's my order?".
        onTap: () => switch (whatsappChat(t('common.whatsappHello'))) {
          final chat? => launchUrl(chat, mode: LaunchMode.externalApplication),
          null => Get.toNamed(AppRoutes.contact),
        },
      ),
    ],
  );
}
