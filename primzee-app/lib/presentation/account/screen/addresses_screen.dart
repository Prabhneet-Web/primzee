import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/phone.dart';
import 'package:primzee/presentation/account/controller/addresses_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/section_card.dart';

/// Saved addresses as white cards: label and Default, the address, then Edit, Make default and Remove.
class AddressesScreen extends GetView<AddressesController> {
  const AddressesScreen({super.key});

  @override
  Widget build(BuildContext context) => AccountPage(
    title: t('account.addresses'),
    eyebrow: t('account.eyebrow'),
    list: controller,
    emptyTitle: t('app.addressesEmpty'),
    emptyText: t('app.addressesEmptyText'),
    action: FilledButton(onPressed: controller.edit, child: Text(caps(t('account.addAddress')))),
    row: (a) => SectionCard(
      children: [
        CardHeader(
          icon: AppIcons.mapPin,
          title: '${a['address_label'] ?? ''}'.isEmpty ? '${a['recipient_name']}' : '${a['address_label']}',
          tag: a['is_default_shipping'] == true ? t('account.default') : null,
        ),
        Text(
          [
            // The name only when the card's title is the address's own label (else it's the title already).
            if ('${a['address_label'] ?? ''}'.isNotEmpty) a['recipient_name'],
            [
              a['building_number'],
              a['street_number'],
              a['zone_number'],
            ].where((x) => '${x ?? ''}'.isNotEmpty).join(', '),
            a['address_line'],
            a['city'],
            ltrNumber('${a['phone_number'] ?? ''}'),
          ].where((x) => '${x ?? ''}'.isNotEmpty).join('\n'),
          style: context.text.bodyMedium.copyWith(color: context.colors.textSecondary),
        ),
        Wrap(
          children: [
            TextButton(onPressed: () => controller.edit(a), child: Text(caps(t('account.editAddress')))),
            if (a['is_default_shipping'] != true)
              TextButton(onPressed: () => controller.makeDefault(a), child: Text(caps(t('account.makeDefault')))),
            TextButton(
              onPressed: () => controller.remove(a),
              style: TextButton.styleFrom(foregroundColor: context.colors.error),
              child: Text(caps(t('account.removeAddress'))),
            ),
          ],
        ),
      ],
    ),
  );
}
