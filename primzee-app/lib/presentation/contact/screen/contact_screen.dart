import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/contact/controller/contact_controller.dart';
import 'package:primzee/presentation/help/controller/help_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/menu_panel.dart';
import 'package:primzee/widgets/menu_row.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/utils/latin_digits.dart';

/// Contact us, as the website's: the form on one panel (each field's problem under it) with Send, then the other
/// ways to reach PRIMZEE and the pages that often answer first.
class ContactScreen extends GetView<ContactController> {
  const ContactScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final topics = ConfigService.to.config['contact_topics'] as List? ?? const [];
    final lang = WordsService.to.locale.value.languageCode;
    Widget field(
      TextEditingController input,
      String name,
      String label, {
      TextInputType? keyboard,
      Iterable<String>? autofill,
      String? hint,
      String? help,
      int lines = 1,
      bool required = false,
    }) => LabeledField(
      label: label,
      required: required,
      help: help,
      error: controller.errors[name],
      child: TextField(
        controller: input,
        keyboardType: keyboard,
        inputFormatters: const [LatinDigits()],
        textDirection: keyboard == TextInputType.phone ? TextDirection.ltr : null,
        autofillHints: autofill,
        maxLines: lines,
        decoration: InputDecoration(
          hintText: hint,
          hintTextDirection: keyboard == TextInputType.phone ? TextDirection.ltr : null,
          enabledBorder: problemBorder(context, controller.errors[name]),
        ),
      ),
    );
    final email = '${ConfigService.to.config['support_email'] ?? ''}';
    final whatsapp = '${ConfigService.to.config['support_whatsapp'] ?? ''}'.replaceAll(RegExp(r'\D'), '');
    return PageScaffold(
      title: t('info.contactTitle'),
      intro: t('info.contactLede'),
      body: () => [
        SectionCard(
          children: [
            field(
              controller.name,
              'name',
              t('info.name'),
              keyboard: TextInputType.name,
              autofill: [AutofillHints.name],
              required: true,
            ),
            field(
              controller.email,
              'email',
              t('info.email'),
              keyboard: TextInputType.emailAddress,
              autofill: [AutofillHints.email],
              hint: 'name@example.com',
              help: t('info.emailOrPhone'),
            ),
            field(
              controller.phone,
              'phone_number',
              t('info.phone'),
              keyboard: TextInputType.phone,
              autofill: [AutofillHints.telephoneNumber],
              hint: '+974 5555 1234',
            ),
            field(controller.order, 'order_number', t('info.orderNumber'), hint: 'PRZ-26-XXXXXX'),
            if (topics.isNotEmpty)
              LabeledField(
                label: t('info.topic'),
                required: true,
                error: controller.errors['topic'],
                child: DropdownButtonFormField<String>(
                  initialValue: controller.topic.value,
                  isExpanded: true,
                  icon: const Icon(AppIcons.caretDown, size: 18),
                  decoration: InputDecoration(enabledBorder: problemBorder(context, controller.errors['topic'])),
                  items: [
                    for (final x in topics)
                      DropdownMenuItem(value: '${x['value']}', child: Text('${x[lang] ?? x['en']}')),
                  ],
                  onChanged: (v) => controller.topic.value = v,
                ),
              ),
            field(controller.message, 'message', t('info.message'), lines: 5, required: true),
            const SizedBox(height: 2),
            FilledButton(onPressed: controller.busy.value ? null : controller.send, child: Text(t('info.send'))),
          ],
        ),
        const SizedBox(height: 12),
        MenuPanel(
          title: t('info.otherWays'),
          children: [
            if (email.isNotEmpty)
              MenuRow(
                icon: AppIcons.envelope,
                title: email,
                subtitle: t('info.emailText'),
                onTap: () => launchUrl(Uri.parse('mailto:$email')),
              ),
            if (whatsapp.isNotEmpty)
              MenuRow(
                icon: AppIcons.chat,
                title: t('info.whatsapp'),
                subtitle: t('info.whatsappText'),
                onTap: () => launchUrl(Uri.parse('https://wa.me/$whatsapp'), mode: LaunchMode.externalApplication),
              ),
          ],
        ),
        const SizedBox(height: 24),
        MenuPanel(
          title: t('info.quickAnswers'),
          children: [
            MenuRow(icon: AppIcons.truck, title: t('nav.track'), onTap: () => Get.toNamed(AppRoutes.track)),
            for (final (icon, page) in Get.find<HelpController>().answers)
              MenuRow(
                icon: icon,
                title: '${page['title']}',
                onTap: () => Get.toNamed(AppRoutes.page, arguments: '${page['slug']}'),
              ),
          ],
        ),
      ],
    );
  }
}
