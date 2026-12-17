import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/sheet.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/form_sheet.dart';

/// Save or edit a prescription: a name, each eye's power (from the powers the shop sells, or "not on my
/// prescription"), who prescribed it and until when.
class PrescriptionSheet extends StatelessWidget {
  const PrescriptionSheet({super.key, required this.controller, required this.editing});

  final PrescriptionsController controller;
  final bool editing;

  static void open(PrescriptionsController controller, {required bool editing}) =>
      openSheet(PrescriptionSheet(controller: controller, editing: editing));

  @override
  Widget build(BuildContext context) {
    final powers = ShopService.to.options('lens_power').map((o) => o.value).toList()
      ..sort((a, b) => (num.tryParse(b) ?? 0).compareTo(num.tryParse(a) ?? 0));
    Widget eye(String label, RxnString value) => LabeledField(
      label: label,
      child: DropdownButtonFormField<String?>(
        // By number: the API sends "-1.00" for the shop's "-1".
        initialValue: powers.where((p) => num.tryParse(p) == num.tryParse(value.value ?? '')).firstOrNull,
        isExpanded: true, // the largest text sizes wrap inside the field instead of overflowing it
        icon: const Icon(AppIcons.caretDown, size: 18),
        decoration: InputDecoration(),
        items: [
          DropdownMenuItem(child: Text(t('account.rxNone'), overflow: TextOverflow.ellipsis)),
          for (final p in powers)
            DropdownMenuItem(
              value: p,
              child: Text(p == '0' ? t('pdp.noPower') : power(p), overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (v) => value.value = v,
      ),
    );
    return Obx(
      () => FormSheet(
        title: editing ? t('account.rxEdit') : t('account.rxAdd'),
        children: [
          LabeledField(
            label: t('account.rxName'),
            help: t('account.rxNameHelp'),
            child: TextField(controller: controller.name, decoration: InputDecoration()),
          ),
          eye(t('pdp.rightEye'), controller.right),
          eye(t('pdp.leftEye'), controller.left),
          LabeledField(
            label: t('account.rxPrescriber'),
            child: TextField(controller: controller.prescriber, decoration: InputDecoration()),
          ),
          OutlinedButton(
            onPressed: () async {
              final now = DateTime.now();
              final last = now.add(const Duration(days: 365 * 5));
              final saved = DateTime.tryParse(controller.expires.value ?? '');
              final picked = await showDatePicker(
                context: context,
                firstDate: now,
                lastDate: last,
                // An expired date (or one past the picker's end) opens on the usual year ahead: the picker throws otherwise.
                initialDate: saved == null || saved.isBefore(now) || saved.isAfter(last)
                    ? now.add(const Duration(days: 365))
                    : saved,
              );
              if (picked != null) controller.expires.value = picked.toIso8601String().substring(0, 10);
            },
            child: Text(
              controller.expires.value == null
                  ? caps(t('account.rxExpiry'))
                  : t('account.rxExpires', {'date': day(controller.expires.value)}),
            ),
          ),
          // Health data (PDPPL): what it's kept for, before it's saved.
          Text(t('account.rxConsent'), style: context.text.bodySmall.copyWith(color: context.colors.muted)),
          FilledButton(
            onPressed: controller.busy.value ? null : controller.save,
            child: Text(caps(t('account.rxSave'))),
          ),
        ],
      ),
    );
  }
}
