import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/sheet.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/presentation/account/controller/addresses_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/form_sheet.dart';
import 'package:primzee/utils/latin_digits.dart';

/// Add or edit a Qatar address: a label, who receives it, the zone, street and building, and a landmark.
class AddressSheet extends StatelessWidget {
  const AddressSheet({super.key, required this.controller, required this.editing});

  final AddressesController controller;
  final bool editing;

  static void open(AddressesController controller, {required bool editing}) =>
      openSheet(AddressSheet(controller: controller, editing: editing));

  @override
  Widget build(BuildContext context) {
    Widget field(String name, String label, [TextInputType? keyboard, bool required = false]) => LabeledField(
      label: label,
      required: required,
      child: TextField(
        controller: controller.form[name],
        keyboardType: keyboard,
        inputFormatters: const [LatinDigits()],
        textDirection: keyboard == TextInputType.phone ? TextDirection.ltr : null,
        decoration: const InputDecoration(),
      ),
    );
    return Obx(
      () => FormSheet(
        title: editing ? t('account.editAddress') : t('account.addAddress'),
        children: [
          field('recipient_name', t('checkout.recipient'), null, true),
          field('phone_number', t('checkout.phone'), TextInputType.phone, true),
          field('city', t('checkout.city'), null, true),
          Row(
            spacing: 10,
            children: [
              Expanded(child: field('zone_number', t('checkout.zone'), TextInputType.number)),
              Expanded(child: field('street_number', t('checkout.street'), TextInputType.number)),
            ],
          ),
          Row(
            spacing: 10,
            children: [
              Expanded(child: field('building_number', t('checkout.building'), TextInputType.number)),
              Expanded(child: field('unit_number', t('checkout.unit'))),
            ],
          ),
          field('address_line', t('checkout.addressLine')),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(t('account.makeDefault')),
            value: controller.asDefault.value,
            onChanged: (on) => controller.asDefault.value = on,
          ),
          FilledButton(
            onPressed: controller.busy.value ? null : controller.save,
            child: Text(caps(t('account.saveAddress'))),
          ),
        ],
      ),
    );
  }
}
