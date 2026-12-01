import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/help/controller/info_page_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';

/// A help or legal page: the title, the "draft" note while legal review is pending, then its sections.
class InfoPageScreen extends GetView<InfoPageController> {
  const InfoPageScreen({super.key});

  @override
  Widget build(BuildContext context) => Obx(() {
    final page = controller.page.value, c = context.colors;
    return PageScaffold(
      eyebrow: t('footer.help'),
      title: page == null ? '' : '${page['title']}',
      onRefresh: controller.load,
      body: () => [
        if (page == null)
          controller.failed.value
              ? LoadFailed(onRetry: controller.load)
              : const Padding(
                  padding: EdgeInsets.all(40),
                  child: Center(child: CircularProgressIndicator(strokeWidth: 1.5)),
                )
        else ...[
          if (page['show_draft_notice'] == true) ...[NoticeBox(t('info.draft')), const SizedBox(height: 14)],
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 26,
            children: [
              for (final s in page['sections'] as List? ?? const [])
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 8,
                  children: [
                    if ('${s['heading'] ?? ''}'.isNotEmpty) Text('${s['heading']}', style: context.text.headlineMedium),
                    // ponytail: plain paragraphs; the website's light Markdown (links, bold) shows as text until needed.
                    SelectableText(
                      '${s['body'] ?? ''}',
                      style: context.text.bodyLarge.copyWith(color: c.textSecondary),
                    ),
                  ],
                ),
            ],
          ),
          if (page['updated_at'] != null)
            Padding(
              padding: const EdgeInsets.only(top: 28),
              child: Text(day('${page['updated_at']}'), style: context.text.bodySmall.copyWith(color: c.muted)),
            ),
        ],
      ],
    );
  });
}
