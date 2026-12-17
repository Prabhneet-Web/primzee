import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/delivery.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/labeled_field.dart';

/// The website's accordions: details with the medical note, specifications, care, delivery and returns, reviews,
/// questions and answers. Glasses add their measurements per size and lashes their length map; their safety note,
/// care and return condition are their category's (web p/[slug]/page.tsx).
class ProductDetails extends StatelessWidget {
  const ProductDetails({super.key, required this.controller});

  final ProductController controller;

  /// The letters on a frame's measurement drawing, as the website's.
  static const _letters = {
    'frame_lens_width': 'A',
    'frame_bridge': 'B',
    'frame_temple': 'C',
    'frame_lens_height': 'D',
    'frame_total_width': 'E',
  };
  static const _lashMap = ['lash_inner_length', 'lash_center_length', 'lash_outer_length'];

  /// "10 mm, 12 mm": each value kept whole and in order inside Arabic (web listOf).
  static String _listOf(Iterable<String> values) => values
      .map((v) => '\u2068${v.replaceAllMapped(RegExp(r'(\d) '), (m) => '${m[1]}\u00a0')}\u2069')
      .join(WordsService.to.isArabic ? '، ' : ', ');

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, c = context.colors, config = ConfigService.to.config;
    final muted = context.text.bodySmall.copyWith(color: c.muted);
    final first = p.variants.firstOrNull, lens = p.isLenses;
    final powers = [for (final s in first?.skus ?? const []) ?num.tryParse(s.power)];
    final lengths = [for (final code in _lashMap) ?p.attr(code)];
    final lengthMap = lengths.length == _lashMap.length;
    // One row per detail; one that can hold several answers (occasions, what's in the box) lists them.
    final facts = <String, List<String>>{};
    for (final a in p.attributes) {
      if (a.code != 'merch_badge' && !(lengthMap && _lashMap.contains(a.code))) (facts[a.name] ??= []).add(a.label);
    }
    final sizes = p.kind == 'glasses' ? first?.skus ?? const [] : const [];
    final measured = p.itemDetails.where((d) => sizes.any((s) => s.specs[d.code] != null)).toList();
    final itemSpecs = <(String, String)>[
      for (final MapEntry(key: name, value: values) in facts.entries) (name, _listOf(values)),
      if (p.kind != 'glasses') // a frame's sizes are in the measurements
        for (final d in p.itemDetails) (d.name, _listOf(d.values.map((v) => detailLabel(d.code, v)))),
      if (p.variants.length > 1)
        (p.kind == 'glasses' ? t('pdp.frameColour') : t('pdp.version'), _listOf(p.variants.map((v) => v.name))),
    ];
    final care = const {'lenses': 'pdp.careText', 'glasses': 'pdp.careGlasses', 'lashes': 'pdp.careLashes'}[p.kind];
    final specs = !lens
        ? itemSpecs
        : <(String, String)>[
            for (final a in p.attributes)
              if (a.code != 'merch_badge') (a.name, a.label),
            if (powers.isNotEmpty)
              (
                t('pdp.power'),
                '${power('${powers.reduce((a, b) => a > b ? a : b)}')} … ${power('${powers.reduce((a, b) => a < b ? a : b)}')}',
              ),
            for (final e in first?.skus.firstOrNull?.specs.entries ?? const <MapEntry<String, String>>[])
              if (e.key != 'lens_power')
                (
                  {'base_curve': 'BC', 'lens_diameter': 'DIA', 'pack_quantity': t('pdp.boxes')}[e.key] ?? e.key,
                  e.value,
                ),
            (t('pdp.shade'), p.variants.map((v) => v.name).join(', ')),
          ];
    Widget section(String title, List<Widget> body, {bool open = false}) => ExpansionTile(
      title: Text(title, style: context.text.headlineSmall.copyWith(fontSize: 17)),
      initiallyExpanded: open,
      tilePadding: scale.getPadding(horizontal: AppSpace.screen, vertical: 6),
      childrenPadding: scale.getPadding(horizontal: AppSpace.screen, bottom: AppSpace.lg),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      children: [Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: AppSpace.sm, children: body)],
    );
    return Padding(
      padding: scale.getPadding(top: AppSpace.lg),
      child: Column(
        children: [
          section(t('pdp.details'), [
            Text(p.longDescription.isNotEmpty ? p.longDescription : p.shortDescription),
            if (lens)
              Text(t('pdp.medical'), style: muted)
            else if (p.category?.safetyNote case final note? when note.isNotEmpty)
              Text(note, style: muted),
          ], open: true),
          if (sizes.isNotEmpty && measured.isNotEmpty)
            section(t('pdp.measures'), [
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: DataTable(
                  headingRowHeight: 40,
                  dataRowMinHeight: 36,
                  dataRowMaxHeight: 48,
                  horizontalMargin: 0,
                  columnSpacing: 20,
                  columns: [
                    DataColumn(label: Text(t('pdp.size'), style: muted)),
                    for (final s in sizes)
                      DataColumn(
                        label: Text(s.label, textDirection: TextDirection.ltr, style: context.text.titleSmall),
                      ),
                  ],
                  rows: [
                    for (final m in measured)
                      DataRow(
                        cells: [
                          DataCell(Text('${_letters[m.code] == null ? '' : '${_letters[m.code]} '}${m.name}')),
                          for (final s in sizes)
                            DataCell(
                              Text(
                                m.values.where((v) => v.value == s.specs[m.code]).firstOrNull?.label ?? '–',
                                textDirection: TextDirection.ltr,
                              ),
                            ),
                        ],
                      ),
                  ],
                ),
              ),
            ]),
          if (lengthMap)
            section(t('pdp.lengthMap'), [
              for (final l in lengths)
                Row(
                  children: [
                    Expanded(child: Text(l.name, style: muted)),
                    Text(l.label, textDirection: TextDirection.ltr, style: context.text.bodySmall),
                  ],
                ),
            ]),
          section(t('pdp.specs'), [
            for (final (k, v) in specs)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: Text(k, style: muted)),
                  Expanded(flex: 2, child: Text(v, style: context.text.bodySmall)),
                ],
              ),
          ]),
          if (care != null) section(t(p.kind == 'lashes' ? 'pdp.careLashesTitle' : 'pdp.care'), [Text(t(care))]),
          section(t('pdp.delivery'), [
            for (final o in config['delivery_options'] as List? ?? const [])
              Text('• ${optionLine(o as Map<String, dynamic>)}'),
            Text(
              lens
                  ? t('pdp.returnsText', {'days': '${config['return_window_days'] ?? ''}'})
                  : '${t('pdp.returnsDays', {'days': '${config['return_window_days'] ?? ''}'})} '
                        '${p.category?.returnCondition ?? ''}',
            ),
          ]),
          section('${t('pdp.reviews')} (${p.ratingCount})', [
            if (controller.reviews.isEmpty) Text(t('pdp.noReviews'), style: muted),
            for (final r in controller.reviews)
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    label: '${r['rating']} / 5',
                    excludeSemantics: true,
                    child: Text(
                      '★' * (r['rating'] as int) + '☆' * (5 - (r['rating'] as int)),
                      style: TextStyle(color: c.accent),
                    ),
                  ),
                  if ('${r['review_title'] ?? ''}'.isNotEmpty)
                    Text('${r['review_title']}', style: context.text.titleSmall),
                  Text('${r['review_body'] ?? ''}'),
                  Text(
                    '${r['reviewer_name'] ?? ''}${r['verified_purchase'] == true ? ' · ${t('pdp.verified')}' : ''}',
                    style: muted,
                  ),
                ],
              ),
          ]),
          section('${t('pdp.questions')} (${controller.questions.length})', [
            if (controller.questions.isEmpty) Text(t('pdp.noQuestions'), style: muted),
            for (final q in controller.questions)
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${q['question_text']}', style: context.text.titleSmall),
                  Text('${q['answer_text'] ?? ''}'),
                  Text(
                    '${'${q['asker_name'] ?? ''}'.isEmpty ? '' : '${t('pdp.askedBy', {'name': '${q['asker_name']}'})} · '}${t('pdp.answeredBy')}',
                    style: muted,
                  ),
                ],
              ),
            const SizedBox(height: 4),
            if (!AuthService.to.signedIn)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: () => Get.toNamed(AppRoutes.signIn),
                  child: Text(caps(t('pdp.askSignIn'))),
                ),
              )
            else if (controller.asking.value == 'sent')
              Text(t('pdp.askThanks'), style: muted)
            else ...[
              LabeledField(
                label: t('pdp.askLabel'),
                error: controller.askError.value.isEmpty ? null : controller.askError.value,
                child: TextField(
                  controller: controller.question,
                  minLines: 3,
                  maxLines: 6,
                  maxLength: 500,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(),
                ),
              ),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: OutlinedButton(
                  onPressed: controller.asking.value == 'busy' ? null : controller.ask,
                  child: Text(caps(t('pdp.askSend'))),
                ),
              ),
            ],
          ]),
        ],
      ),
    );
  });
}
