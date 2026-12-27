import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/choice_tile.dart';
import 'package:primzee/widgets/option_block.dart';

/// A frame on its own, or made up with the shopper's prescription: what for, whose prescription, which lenses,
/// extras (web Lenses.tsx LensPicker). Shown only when staff offer lenses for this frame. A new prescription is
/// added in Account › Prescriptions, then chosen here.
class LensPicker extends StatelessWidget {
  const LensPicker({super.key, required this.controller});

  final ProductController controller;

  /// "62", "62.5": a PD as written on a prescription.
  static String _plain(Object? v) {
    final n = num.tryParse('$v');
    return n == null ? '' : (n == n.roundToDouble() ? '${n.round()}' : '$n');
  }

  @override
  Widget build(BuildContext context) => Obx(() {
    if (!controller.offered) return const SizedBox.shrink();
    final c = context.colors, on = controller.lensOn.value, pack = controller.pack;
    final muted = context.text.bodyMedium.copyWith(color: c.muted, height: 1.5);
    Widget step(String title, List<Widget> body, {double gap = 10}) => Padding(
      padding: const EdgeInsets.only(top: 32),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: gap,
        children: [
          Text(title, style: context.text.labelMedium),
          ...body,
        ],
      ),
    );
    final tints = controller.extras.any((e) => e['extra_group'] == 'tint');
    return OptionBlock(
      key: controller.lensKey,
      label: t('glasses.title'),
      value: controller.lensPrice > 0
          ? Text(
              '+${money(controller.lensPrice)}',
              textAlign: TextAlign.end,
              style: context.text.labelLarge.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
            )
          : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SegmentedButton<bool>(
            segments: [
              ButtonSegment(
                value: false,
                label: FittedBox(fit: BoxFit.scaleDown, child: Text(t('glasses.frameOnly'))),
              ),
              ButtonSegment(
                value: true,
                label: FittedBox(fit: BoxFit.scaleDown, child: Text(t('glasses.withRx'))),
              ),
            ],
            selected: {on},
            showSelectedIcon: false,
            onSelectionChanged: (s) => controller.lensOn.value = s.first,
          ),
          if (on) ...[
            step(t('glasses.useTitle'), [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final u in controller.lensOptions.value?['uses'] as List? ?? const [])
                    ChoiceChip(
                      selected: controller.use.value == '$u',
                      backgroundColor: Colors.transparent,
                      side: BorderSide(color: c.line), // drawn twice, as in ItemPicker
                      label: Text(t('glasses.uses.$u')),
                      onSelected: (_) => controller.pickUse('$u'),
                    ),
                ],
              ),
              Semantics(liveRegion: true, child: Text(t('glasses.useHelp.${controller.use.value}'), style: muted)),
            ]),
            step(t('glasses.rxTitle'), [
              if (!AuthService.to.signedIn) ...[
                Text(t('glasses.signIn'), style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: OutlinedButton(
                    onPressed: () => Get.toNamed(AppRoutes.signIn),
                    child: Text(t('glasses.signInButton')),
                  ),
                ),
              ] else ...[
                for (final rx in controller.saved)
                  Builder(
                    builder: (context) {
                      final eyes = [
                        if (rx['right_sphere'] != null) '${t('pdp.rightShort')} ${power('${rx['right_sphere']}')}',
                        if (rx['left_sphere'] != null) '${t('pdp.leftShort')} ${power('${rx['left_sphere']}')}',
                      ].join(' · ');
                      final pd = rx['pd'] != null
                          ? ' · PD ${_plain(rx['pd'])}'
                          : rx['right_pd'] != null
                          ? ' · PD ${_plain(rx['right_pd'])}/${_plain(rx['left_pd'])}'
                          : '';
                      final problem = '${rx['glasses_problem'] ?? ''}', chosen = controller.lensRx.value == rx['id'];
                      return ChoiceTile(
                        quiet: true,
                        selected: chosen,
                        title: '${rx['profile_name']}',
                        subtitle: [
                          '\u2066${eyes.isEmpty ? t('glasses.photoOnly') : eyes}$pd\u2069',
                          if (problem.isNotEmpty) problem,
                        ].join('\n'),
                        onTap: problem.isNotEmpty && !chosen ? null : () => controller.lensRx.value = rx['id'] as int?,
                      );
                    },
                  ),
                if (controller.rxProblem.isNotEmpty)
                  Semantics(
                    liveRegion: true,
                    child: Text(controller.rxProblem, style: context.text.bodyMedium.copyWith(color: c.error)),
                  ),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: OutlinedButton(onPressed: controller.addPrescription, child: Text(t('glasses.rxAdd'))),
                ),
              ],
            ]),
            step(t('glasses.lensTitle'), gap: 0, [
              for (final p in controller.packages)
                ChoiceTile(
                  quiet: true,
                  tag: p['suggested'] == true ? t('glasses.suggested') : null,
                  selected: controller.packageId.value == p['id'],
                  title: '${p['package_name']} · \u2066${p['lens_index']}\u2069',
                  subtitle: [
                    if ('${p['description'] ?? ''}'.isNotEmpty) '${p['description']}',
                    t('glasses.days', {'n': p['days_to_make']}),
                    if ((p['included'] as List? ?? const []).isNotEmpty)
                      t('glasses.included', {
                        'list': [for (final e in p['included'] as List) '${(e as Map)['extra_name']}'].join(comma),
                      }),
                    if ('${p['problem'] ?? ''}'.isNotEmpty) '${p['problem']}',
                  ].join('\n'),
                  trailing: '+${money(p['price'])}',
                  onTap: '${p['problem'] ?? ''}'.isNotEmpty ? null : () => controller.pickPackage(p['id'] as int),
                ),
            ]),
            if (pack != null && controller.extras.isNotEmpty)
              step(t('glasses.extrasTitle'), gap: 0, [
                if (tints) Text(t('glasses.oneTint'), style: muted),
                for (final e in controller.extras)
                  ChoiceTile(
                    quiet: true,
                    selected: controller.extraIds.contains(e['id']),
                    title: '${e['extra_name']}',
                    subtitle: '${e['description'] ?? ''}',
                    trailing: '+${money(e['price'])}',
                    onTap: () => controller.toggleExtra(e),
                  ),
              ]),
            Padding(
              padding: const EdgeInsets.only(top: 16),
              child: Text(t('glasses.promise'), style: muted),
            ),
          ],
        ],
      ),
    );
  });
}
