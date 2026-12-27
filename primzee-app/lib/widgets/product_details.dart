import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/model/sku.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/delivery.dart';
import 'package:primzee/widgets/fold.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/product_facts.dart';
import 'package:primzee/widgets/section_head.dart';

/// "Details", open: the product's facts two by two. Then what is read when it's needed: a long list's rest with every
/// size of a frame, care, delivery and returns, reviews, questions and answers. Glasses, lashes and the rest have their
/// category's return condition (web p/[slug]/page.tsx).
class ProductDetails extends StatelessWidget {
  const ProductDetails({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, c = context.colors, config = ConfigService.to.config;
    final words = context.text.bodyMedium.copyWith(fontSize: context.text.titleMedium.fontSize, height: 1.7);
    final muted = context.text.bodyMedium.copyWith(color: c.muted);
    final lens = p.isLenses, facts = ProductFacts.of(p), glance = facts.length > 10 ? 8 : facts.length;
    final sizes = p.kind == 'glasses' ? controller.variant.skus : const <Sku>[];
    final measured = p.itemDetails.where((d) => sizes.any((s) => s.specs[d.code] != null)).toList();
    final care = const {'lenses': 'pdp.careText', 'glasses': 'pdp.careGlasses', 'lashes': 'pdp.careLashes'}[p.kind];
    String counted(String title, int n) => n > 0 ? '${t(title)} ($n)' : t(title);
    return Padding(
      padding: const EdgeInsets.fromLTRB(AppSpace.screen, 40, AppSpace.screen, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHead(title: t('pdp.details')),
          const SizedBox(height: 16),
          ProductFacts(facts.sublist(0, glance)),
          const SizedBox(height: 24),
          const Divider(),
          if (facts.length > glance || sizes.length > 1)
            Fold(
              t('pdp.specs'),
              children: [
                if (facts.length > glance) ProductFacts(facts.sublist(glance)),
                if (sizes.length > 1 && measured.isNotEmpty)
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: DataTable(
                      headingRowHeight: 44,
                      dataRowMinHeight: 44,
                      dataRowMaxHeight: 56,
                      horizontalMargin: 0,
                      columnSpacing: 24,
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
                              DataCell(Text(m.name, style: muted)),
                              for (final s in sizes)
                                DataCell(
                                  Text(
                                    m.values.where((v) => v.value == s.specs[m.code]).firstOrNull?.label ?? '–',
                                    textDirection: TextDirection.ltr,
                                    style: context.text.bodyMedium,
                                  ),
                                ),
                            ],
                          ),
                      ],
                    ),
                  ),
              ],
            ),
          if (care != null)
            Fold(t(p.kind == 'lashes' ? 'pdp.careLashesTitle' : 'pdp.care'), children: [Text(t(care), style: words)]),
          Fold(
            t('pdp.delivery'),
            open: p.kind == 'glasses',
            children: [
              for (final o in config['delivery_options'] as List? ?? const [])
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 10,
                  children: [
                    ExcludeSemantics(child: Text('•', style: words)),
                    Expanded(child: Text(optionLine(o as Map<String, dynamic>), style: words)),
                  ],
                ),
              Text(
                lens
                    ? t('pdp.returnsText', {'days': '${config['return_window_days'] ?? ''}'})
                    : '${t('pdp.returnsDays', {'days': '${config['return_window_days'] ?? ''}'})} '
                          '${p.category?.returnCondition ?? ''}',
                style: words,
              ),
            ],
          ),
          Fold(
            counted('pdp.reviews', p.ratingCount),
            children: [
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
                    Text('${r['review_body'] ?? ''}', style: words),
                    Text(
                      '${r['reviewer_name'] ?? ''}${r['verified_purchase'] == true ? ' · ${t('pdp.verified')}' : ''}',
                      style: muted,
                    ),
                  ],
                ),
            ],
          ),
          Fold(
            counted('pdp.questions', controller.questions.length),
            below: false,
            children: [
              if (controller.questions.isEmpty) Text(t('pdp.noQuestions'), style: muted),
              for (final q in controller.questions)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${q['question_text']}', style: context.text.titleSmall),
                    Text('${q['answer_text'] ?? ''}', style: words),
                    Text(
                      '${'${q['asker_name'] ?? ''}'.isEmpty ? '' : '${t('pdp.askedBy', {'name': '${q['asker_name']}'})} · '}${t('pdp.answeredBy')}',
                      style: muted,
                    ),
                  ],
                ),
              if (!AuthService.to.signedIn)
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(onPressed: () => Get.toNamed(AppRoutes.signIn), child: Text(t('pdp.askSignIn'))),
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
                    child: Text(t('pdp.askSend')),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  });
}
