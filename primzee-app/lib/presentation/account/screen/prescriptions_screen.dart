import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/summary_row.dart';

/// Saved prescriptions as white cards: each eye's power and until when, whether our optician checked it and the paper
/// one is attached, with Edit and Remove.
class PrescriptionsScreen extends GetView<PrescriptionsController> {
  const PrescriptionsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    String eye(Object? p) => p == null ? '—' : ('$p' == '0' || num.tryParse('$p') == 0 ? '0.00' : power('$p'));
    return AccountPage(
      title: t('account.prescriptions'),
      eyebrow: t('account.eyebrow'),
      list: controller,
      emptyTitle: t('account.rxEmpty'),
      emptyText: t('account.rxEmptyText'),
      action: FilledButton(onPressed: controller.edit, child: Text(caps(t('account.rxAdd')))),
      row: (rx) => SectionCard(
        children: [
          CardHeader(
            icon: AppIcons.idCard,
            title: '${rx['profile_name']}',
            subtitle: rx['expires_on'] == null ? null : t('account.rxExpires', {'date': day('${rx['expires_on']}')}),
          ),
          Column(
            children: [
              SummaryRow(t('pdp.rightShort'), eye(rx['right_sphere'])),
              SummaryRow(t('pdp.leftShort'), eye(rx['left_sphere'])),
            ],
          ),
          // As the website's cards: checked by the optician, and whether the paper one is attached.
          if ([
                if (rx['verification_status'] == 'verified') t('account.rxChecked'),
                if (rx['file_id'] != null) t('account.rxFileAttached'),
              ].join(' · ')
              case final more when more.isNotEmpty)
            Text(more, style: context.text.bodySmall.copyWith(color: context.colors.muted)),
          Wrap(
            children: [
              TextButton(onPressed: () => controller.edit(rx), child: Text(caps(t('account.rxEdit')))),
              TextButton(
                onPressed: () => controller.remove(rx),
                style: TextButton.styleFrom(foregroundColor: context.colors.error),
                child: Text(caps(t('account.removeAddress'))),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
