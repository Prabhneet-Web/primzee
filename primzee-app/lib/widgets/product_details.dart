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
/// questions and answers.
class ProductDetails extends StatelessWidget {
  const ProductDetails({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, c = context.colors, config = ConfigService.to.config;
    final muted = context.text.bodySmall.copyWith(color: c.muted);
    final first = p.variants.firstOrNull;
    final powers = [for (final s in first?.skus ?? const []) ?num.tryParse(s.power)];
    final specs = <(String, String)>[
      for (final a in p.attributes)
        if (a.code != 'merch_badge') (a.name, a.label),
      if (powers.isNotEmpty)
        (
          t('pdp.power'),
          '${power('${powers.reduce((a, b) => a > b ? a : b)}')} … ${power('${powers.reduce((a, b) => a < b ? a : b)}')}',
        ),
      for (final e in first?.skus.firstOrNull?.specs.entries ?? const <MapEntry<String, String>>[])
        if (e.key != 'lens_power')
          ({'base_curve': 'BC', 'lens_diameter': 'DIA', 'pack_quantity': t('pdp.boxes')}[e.key] ?? e.key, e.value),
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
            Text(t('pdp.medical'), style: muted),
          ], open: true),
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
          section(t('pdp.care'), [Text(t('pdp.careText'))]),
          section(t('pdp.delivery'), [
            for (final o in config['delivery_options'] as List? ?? const [])
              Text('• ${optionLine(o as Map<String, dynamic>)}'),
            Text(t('pdp.returnsText', {'days': '${config['return_window_days'] ?? ''}'})),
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
