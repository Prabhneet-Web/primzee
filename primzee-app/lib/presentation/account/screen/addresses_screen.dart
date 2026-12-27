import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/phone.dart';
import 'package:primzee/presentation/account/controller/addresses_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_actions.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/number_plate.dart';
import 'package:primzee/widgets/section_card.dart';

/// Saved addresses, each on its card: label and Default, the numbers as on the plate by the door, then Edit, Make
/// default and Remove.
class AddressesScreen extends GetView<AddressesController> {
  const AddressesScreen({super.key});

  @override
  Widget build(BuildContext context) => AccountPage(
    title: t('account.addresses'),
    list: controller,
    emptyIcon: AppIcons.mapPin,
    emptyTitle: t('app.addressesEmpty'),
    emptyText: t('app.addressesEmptyText'),
    action: FilledButton(onPressed: controller.edit, child: Text(t('account.addAddress'))),
    intro: t('account.addressesText'),
    row: (a) => SectionCard(
      endsInLink: true,
      children: [
        CardHeader(
          '${a['address_label'] ?? ''}'.isEmpty ? '${a['recipient_name']}' : '${a['address_label']}',
          tag: a['is_default_shipping'] == true ? t('account.default') : null,
        ),
        // The numbers on the plate by the door (only those she gave).
        if ([
              for (final (key, word) in [
                ('zone_number', 'checkout.zone'),
                ('street_number', 'checkout.street'),
                ('building_number', 'checkout.building'),
                ('unit_number', 'checkout.unit'),
              ])
                if ('${a[key] ?? ''}'.isNotEmpty) (t(word), '\u2066${a[key]}\u2069'),
            ]
            case final cells when cells.isNotEmpty)
          NumberPlate(cells),
        Text(
          [
            // The name only when the card's title is the address's own label (else it's the title already).
            if ('${a['address_label'] ?? ''}'.isNotEmpty) '${a['recipient_name']}',
            [a['address_line'], a['city']].where((x) => '${x ?? ''}'.isNotEmpty).join(comma),
            ltrNumber('${a['phone_number'] ?? ''}'),
          ].where((x) => x.isNotEmpty).join('\n'),
          style: context.text.bodyMedium.copyWith(color: context.colors.muted, height: 1.7),
        ),
        CardActions(
          [
            (t('account.editAddress'), () => controller.edit(a)),
            if (a['is_default_shipping'] != true) (t('account.makeDefault'), () => controller.makeDefault(a)),
          ],
          last: (t('account.removeAddress'), () => controller.remove(a)),
        ),
      ],
    ),
  );
}
