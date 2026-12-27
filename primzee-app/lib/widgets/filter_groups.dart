import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/shop/controller/filter_draft.dart';
import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/labeled_field.dart';

/// Filters as groups of words to tap (tap again to clear); the lens power as a list to choose from. A yes/no one joins
/// the group before it ("Suits dark eyes" under Effect), and one with a single answer tells nobody anything.
class FilterGroups extends StatelessWidget {
  const FilterGroups(this.filters, this.draft, {super.key});

  final List<Filter> filters;
  final FilterDraft draft;

  @override
  Widget build(BuildContext context) => Obx(() {
    final groups = <List<Filter>>[], picks = {...draft.picks};
    for (final f in filters) {
      if (!f.yesNo && f.options.length < 2 && picks[f.code] == null) continue;
      f.yesNo && groups.isNotEmpty && groups.last.first.dataType != 'number' ? groups.last.add(f) : groups.add([f]);
    }
    Widget chip(String label, bool on, VoidCallback pick) =>
        ChoiceChip(label: Text(label), selected: on, onSelected: (_) => pick());
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpace.lg,
      children: [
        for (final group in groups)
          if (group.first case final f)
            if (f.dataType == 'number')
              LabeledField(
                label: f.name,
                help: t('shop.powerHelp'),
                child: DropdownButtonFormField<String?>(
                  key: ValueKey(picks[f.code]), // Clear all empties it too
                  initialValue: picks[f.code],
                  isExpanded: true,
                  icon: const Icon(AppIcons.caretDown, size: 18),
                  decoration: const InputDecoration(),
                  items: [
                    DropdownMenuItem(child: Text(t('shop.anyPower'))),
                    for (final o in [
                      ...f.options,
                    ]..sort((a, b) => (num.tryParse(b.value) ?? 0).compareTo(num.tryParse(a.value) ?? 0)))
                      DropdownMenuItem(
                        value: o.value,
                        child: Text(o.value == '0' ? t('pdp.noPower') : f.labelOf(o.value)),
                      ),
                  ],
                  onChanged: (value) => value == null ? draft.picks.remove(f.code) : draft.picks[f.code] = value,
                ),
              )
            else
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: AppSpace.xs,
                children: [
                  if (!f.yesNo) Text(f.name, style: context.text.titleSmall),
                  // As much shows between its lines: a chip's place for a finger is higher than the chip.
                  Wrap(
                    spacing: AppSpace.sm,
                    children: [
                      if (f.code == 'replacement_schedule')
                        chip(t('shop.anyWear'), picks[f.code] == null, () => draft.pick(f.code, null)),
                      for (final g in group)
                        for (final value in g.yesNo ? const ['true'] : [for (final o in g.options) o.value])
                          chip(g.labelOf(value), picks[g.code] == value, () => draft.pick(g.code, value)),
                    ],
                  ),
                ],
              ),
      ],
    );
  });
}
