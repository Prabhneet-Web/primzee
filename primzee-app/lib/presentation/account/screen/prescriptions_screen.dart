import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_actions.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/number_plate.dart';
import 'package:primzee/widgets/section_card.dart';

/// Saved prescriptions, each on its card: each eye's power and until when, whether our optician checked it and the paper
/// one is attached, with Edit and Remove.
class PrescriptionsScreen extends GetView<PrescriptionsController> {
  const PrescriptionsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    String eye(Object? p) => p == null ? '—' : ('$p' == '0' || num.tryParse('$p') == 0 ? '0.00' : power('$p'));
    return AccountPage(
      title: t('account.prescriptions'),
      list: controller,
      emptyIcon: AppIcons.eye,
      emptyTitle: t('account.rxEmpty'),
      emptyText: t('account.rxEmptyText'),
      action: FilledButton(onPressed: controller.edit, child: Text(t('account.rxAdd'))),
      intro: t('account.rxEmptyText'),
      row: (rx) => SectionCard(
        endsInLink: true,
        children: [
          CardHeader(
            '${rx['profile_name']}',
            tag: rx['verification_status'] == 'verified' ? t('account.rxChecked') : null,
          ),
          NumberPlate([(t('pdp.rightEye'), eye(rx['right_sphere'])), (t('pdp.leftEye'), eye(rx['left_sphere']))]),
          if ([
                if (rx['file_id'] != null) t('account.rxFileAttached'),
                if (rx['expires_on'] != null) t('account.rxExpires', {'date': day('${rx['expires_on']}')}),
              ]
              case final notes when notes.isNotEmpty)
            Text(notes.join('\n'), style: context.text.bodyMedium.copyWith(color: context.colors.muted, height: 1.7)),
          CardActions(
            [(t('account.rxEdit'), () => controller.edit(rx))],
            last: (t('account.removeAddress'), () => controller.remove(rx)),
          ),
        ],
      ),
    );
  }
}
