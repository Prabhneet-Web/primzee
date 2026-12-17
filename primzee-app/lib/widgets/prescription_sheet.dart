import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/sheet.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/widgets/form_sheet.dart';

/// Quarter steps, high to low as on lens boxes and prescriptions (the website's steps()).
List<String> _steps(num from, num to) => [
  for (var i = 0; i <= ((from - to) / .25).round(); i++) (from - i * .25).toStringAsFixed(2),
];
final _powers = _steps(20, -20), _cylinders = _steps(10, -10), _adds = _steps(4, .25);
final _prisms = _steps(10, .25).reversed.toList();
const _bases = ['in', 'out', 'up', 'down'];

/// Save or edit a prescription, as the website's RxForm: a name; each eye's SPH, CYL and AXIS as they're written
/// (ADD and prism folded away); the PD; who prescribed it, when, until when; a photo of it; consent for glasses.
class PrescriptionSheet extends StatelessWidget {
  const PrescriptionSheet({super.key, required this.controller, required this.editing});

  final PrescriptionsController controller;
  final bool editing;

  static Future<void> open(PrescriptionsController controller, {required bool editing}) =>
      openSheet(PrescriptionSheet(controller: controller, editing: editing));

  @override
  Widget build(BuildContext context) {
    final c = context.colors, picked = controller.picked, errors = controller.errors;
    final muted = context.text.bodySmall.copyWith(color: c.muted);
    String eyeName(String side) => t(side == 'right' ? 'pdp.rightEye' : 'pdp.leftEye');
    // One choice: empty when it's blank on the paper prescription.
    Widget pick(String key, String label, List<String> values, [String Function(String)? show]) => Semantics(
      label: label,
      child: DropdownButtonFormField<String?>(
        initialValue: values.contains(picked[key]) ? picked[key] : null,
        isExpanded: true,
        icon: const Icon(AppIcons.caretDown, size: 16),
        decoration: const InputDecoration(contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 12)),
        items: [
          const DropdownMenuItem<String?>(child: Text('')),
          for (final v in values)
            DropdownMenuItem(
              value: v,
              child: Text(
                show?.call(v) ?? (num.parse(v) == 0 ? t('pdp.noPower') : power(v)),
                overflow: TextOverflow.ellipsis,
              ),
            ),
        ],
        onChanged: (v) => picked[key] = v,
      ),
    );
    Widget number(String key, String label, {bool decimal = false}) => Semantics(
      label: label,
      child: TextField(
        controller: controller.typed[key],
        keyboardType: TextInputType.numberWithOptions(decimal: decimal),
        inputFormatters: const [LatinDigits()],
        textDirection: TextDirection.ltr,
        decoration: InputDecoration(hintText: label),
      ),
    );
    // A table as the paper is laid out: the columns' names, then OD and OS, each with its three boxes.
    Widget grid(List<String> heads, List<Widget> Function(String side) cells) => Column(
      spacing: 8,
      children: [
        for (final row in [null, ...PrescriptionsController.sides])
          Row(
            spacing: 8,
            children: [
              SizedBox(
                width: 30,
                child: row == null
                    ? null
                    : Text(
                        t(row == 'right' ? 'pdp.rightShort' : 'pdp.leftShort'),
                        semanticsLabel: eyeName(row),
                        style: context.text.titleSmall,
                      ),
              ),
              for (final (i, cell)
                  in (row == null ? [for (final h in heads) Text(h, style: muted)] : cells(row)).indexed)
                Expanded(flex: i < 2 ? 3 : 2, child: cell),
            ],
          ),
      ],
    );
    Widget problems(List<String> keys) {
      final said = [for (final k in keys) ?errors[k]].join(' ');
      return said.isEmpty
          ? const SizedBox.shrink()
          : Text(said, style: context.text.bodySmall.copyWith(color: c.error));
    }

    Widget date(String key, String empty, String Function(String) filled, DateTime first, DateTime last) =>
        OutlinedButton(
          onPressed: () async {
            final saved = DateTime.tryParse(picked[key] ?? '');
            final chosen = await showDatePicker(
              context: context,
              firstDate: first,
              lastDate: last,
              // A saved date outside the picker's range (an expired one) opens on a usual date: the picker throws
              // otherwise.
              initialDate: saved == null || saved.isBefore(first) || saved.isAfter(last)
                  ? (key == 'expires_on' ? first.add(const Duration(days: 365)) : last)
                  : saved,
            );
            if (chosen != null) picked[key] = chosen.toIso8601String().substring(0, 10);
          },
          child: Text(picked[key] == null ? caps(empty) : filled(picked[key]!)),
        );
    final now = DateTime.now();
    return Obx(
      () => FormSheet(
        title: editing ? t('account.rxEdit') : t('account.rxAdd'),
        children: [
          LabeledField(
            label: t('account.rxName'),
            help: t('account.rxNameHelp'),
            error: errors['profile_name'],
            required: true,
            child: TextField(controller: controller.name, decoration: const InputDecoration()),
          ),
          Text(t('account.rxCopy'), style: muted),
          grid(
            [t('account.rxSph'), t('account.rxCyl'), t('account.rxAxis')],
            (side) => [
              pick('${side}_sphere', '${eyeName(side)} ${t('account.rxSph')}', _powers),
              pick('${side}_cylinder', '${eyeName(side)} ${t('account.rxCyl')}', _cylinders),
              number('${side}_axis', '${eyeName(side)} ${t('account.rxAxis')}'),
            ],
          ),
          problems([
            for (final side in PrescriptionsController.sides)
              for (final k in const ['sphere', 'cylinder', 'axis']) '${side}_$k',
          ]),
          // Open already when the prescription has them.
          ExpansionTile(
            initiallyExpanded: [
              for (final side in PrescriptionsController.sides) ...[picked['${side}_add'], picked['${side}_prism']],
            ].nonNulls.isNotEmpty,
            tilePadding: EdgeInsets.zero,
            childrenPadding: const EdgeInsets.only(bottom: 8),
            shape: const Border(),
            collapsedShape: const Border(),
            title: Text(t('account.rxMore'), style: context.text.titleSmall),
            children: [
              grid(
                [t('account.rxAddPower'), t('account.rxPrism'), t('account.rxBase')],
                (side) => [
                  pick('${side}_add', '${eyeName(side)} ${t('account.rxAddPower')}', _adds),
                  pick('${side}_prism', '${eyeName(side)} ${t('account.rxPrism')}', _prisms, (v) => v),
                  pick(
                    '${side}_base',
                    '${eyeName(side)} ${t('account.rxBase')}',
                    _bases,
                    (b) => t('account.rxBases.$b'),
                  ),
                ],
              ),
              problems([
                for (final side in PrescriptionsController.sides)
                  for (final k in const ['add', 'prism', 'base']) '${side}_$k',
              ]),
            ],
          ),
          LabeledField(
            label: t('account.rxPd'),
            help: t('account.rxPdHelp'),
            error: errors['pd'] ?? errors['right_pd'] ?? errors['left_pd'],
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [
                SegmentedButton<bool>(
                  segments: [
                    ButtonSegment(value: false, label: Text(t('account.rxPdOne'))),
                    ButtonSegment(value: true, label: Text(t('account.rxPdEach'))),
                  ],
                  selected: {controller.eachEye.value},
                  showSelectedIcon: false,
                  onSelectionChanged: (s) => controller.eachEye.value = s.first,
                ),
                if (controller.eachEye.value)
                  Row(
                    spacing: 10,
                    children: [
                      for (final side in PrescriptionsController.sides)
                        Expanded(child: number('${side}_pd', '${eyeName(side)} PD', decimal: true)),
                    ],
                  )
                else
                  number('pd', 'PD', decimal: true),
              ],
            ),
          ),
          LabeledField(
            label: t('account.rxPrescriber'),
            error: errors['prescriber_name'],
            child: TextField(controller: controller.prescriber, decoration: const InputDecoration()),
          ),
          date(
            'issued_on',
            t('account.rxIssued'),
            (d) => '${t('account.rxIssued')}: ${day(d)}',
            now.subtract(const Duration(days: 365 * 10)),
            now,
          ),
          if (errors['issued_on'] case final e?) Text(e, style: context.text.bodySmall.copyWith(color: c.error)),
          date(
            'expires_on',
            t('account.rxExpiry'),
            (d) => t('account.rxExpires', {'date': day(d)}),
            now,
            now.add(const Duration(days: 365 * 5)),
          ),
          if (errors['expires_on'] case final e?) Text(e, style: context.text.bodySmall.copyWith(color: c.error)),
          LabeledField(
            label: t('account.rxFile'),
            help: t('account.rxFileHelp'),
            error: errors['file_id'],
            child: controller.fileId.value != null
                ? Row(
                    spacing: 8,
                    children: [
                      Icon(AppIcons.check, size: 16, color: c.accent),
                      Expanded(child: Text(t('account.rxFileAttached'))),
                      TextButton(
                        onPressed: () => controller.fileId.value = null,
                        child: Text(t('account.rxFileRemove')),
                      ),
                    ],
                  )
                : OutlinedButton.icon(
                    onPressed: controller.uploading.value ? null : controller.attach,
                    icon: const Icon(AppIcons.camera, size: 18),
                    label: Text(controller.uploading.value ? t('account.rxFileBusy') : caps(t('account.rxFileChoose'))),
                  ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              CheckboxListTile(
                value: controller.consent.value,
                onChanged: (on) => controller.consent.value = on ?? false,
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                activeColor: c.text,
                title: Text(t('account.rxConsentGlasses'), style: context.text.bodyMedium),
              ),
              if (errors['consent'] case final e?)
                Semantics(
                  liveRegion: true,
                  child: Text(e, style: context.text.bodySmall.copyWith(color: c.error)),
                ),
            ],
          ),
          Text(t('pdp.powerAdvice'), style: muted),
          // Health data (PDPPL): what it's kept for, before it's saved.
          Text(t('account.rxConsent'), style: muted),
          FilledButton(
            onPressed: controller.busy.value || controller.uploading.value ? null : controller.save,
            child: Text(caps(t('account.rxSave'))),
          ),
        ],
      ),
    );
  }
}
