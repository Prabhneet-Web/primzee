import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/help/controller/info_page_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/fold.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/skeleton.dart';
import 'package:primzee/widgets/skeleton_box.dart';

/// A help or legal page: the title, the "draft" note while legal review is pending, then its sections with hairlines
/// between, or as questions that open (staff choose which); Contact at the end, as the website's.
class InfoPageScreen extends GetView<InfoPageController> {
  const InfoPageScreen({super.key});

  @override
  Widget build(BuildContext context) => Obx(() {
    final page = controller.page.value, c = context.colors;
    final sections = page?['sections'] as List? ?? const [], line = BorderSide(color: c.line);
    return PageScaffold(
      title: controller.title,
      onRefresh: controller.load,
      body: () => [
        if (page == null)
          controller.failed.value
              ? LoadFailed(onRetry: controller.load)
              : const Skeleton(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 14,
                    children: [
                      SkeletonBox(height: 16, share: .5),
                      SkeletonBox(height: 12),
                      SkeletonBox(height: 12),
                      SkeletonBox(height: 12, share: .7),
                      SizedBox(height: 14),
                      SkeletonBox(height: 16, share: .4),
                      SkeletonBox(height: 12),
                      SkeletonBox(height: 12, share: .8),
                    ],
                  ),
                )
        else ...[
          if (page['show_draft_notice'] == true) ...[NoticeBox(t('info.draft')), const SizedBox(height: 8)],
          for (final (n, s) in sections.indexed)
            if (page['layout'] == 'faq')
              Fold('${s['heading']}', children: [_words(context, s as Map)])
            else
              Container(
                padding: const EdgeInsets.symmetric(vertical: 22),
                decoration: BoxDecoration(border: Border(top: n == 0 ? BorderSide.none : line)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 6,
                  children: [
                    if ('${s['heading'] ?? ''}'.isNotEmpty)
                      Semantics(
                        header: true,
                        child: Text('${s['heading']}', style: context.text.titleLarge.copyWith(height: 1.35)),
                      ),
                    _words(context, s as Map),
                  ],
                ),
              ),
          const SizedBox(height: 20),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton.icon(
              onPressed: () => Get.toNamed(AppRoutes.contact),
              iconAlignment: IconAlignment.end,
              icon: const Icon(AppIcons.arrowForward, size: 18),
              label: Text(t('footer.contact')),
            ),
          ),
        ],
      ],
    );
  });

  /// Plain paragraphs, as the website shows them.
  static Widget _words(BuildContext context, Map section) => SelectableText(
    '${section['body'] ?? ''}',
    style: context.text.bodyLarge.copyWith(color: context.colors.textSecondary),
  );
}
