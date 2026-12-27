import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/sign_in/controller/sign_in_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/phone.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/utils/latin_digits.dart';

/// Sign in (or verify a number) with a 6-digit WhatsApp code: the number, then the code, on one card. Closes with
/// `true` once done. Google and Apple show only when staff switched them on (Admin › Settings), as on the website.
class SignInScreen extends GetView<SignInController> {
  const SignInScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, ways = ConfigService.to.config['sign_in'] as Map? ?? const {};
    final link = TextStyle(color: c.text, decoration: TextDecoration.underline, decorationColor: c.muted);
    return PageScaffold(
      title: controller.verifyOnly ? t('account.verifyPhone') : t('account.title'),
      body: () => [
        SectionCard(
          title: controller.verifyOnly ? null : t('account.signInTitle'),
          children: [
            Text(
              controller.verifyOnly
                  ? (controller.forOrder && Get.parameters['cod'] != '1'
                        ? t('checkout.orderVerify') // a card order: nothing is paid on delivery
                        : t('checkout.codVerify'))
                  : t('account.signInLede', {'ways': t('account.signInPhone')}),
              style: context.text.bodyMedium.copyWith(color: c.textSecondary),
            ),
            LabeledField(
              label: t('account.phone'),
              required: true,
              help: controller.sent.value ? null : t('checkout.phoneHelp'),
              child: TextField(
                controller: controller.phone,
                focusNode: controller.phoneFocus,
                enabled: !controller.sent.value,
                keyboardType: TextInputType.phone,
                inputFormatters: const [LatinDigits()],
                textDirection: TextDirection.ltr,
                autofillHints: const [AutofillHints.telephoneNumber],
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => controller.send(),
                decoration: const InputDecoration(hintText: '+974 5555 1234', hintTextDirection: TextDirection.ltr),
              ),
            ),
            if (controller.sent.value) ...[
              NoticeBox(t('account.codeSent', {'phone': ltrNumber(e164(controller.phone.text))}), icon: AppIcons.chat),
              LabeledField(
                label: t('account.code'),
                error: controller.error.value.isEmpty ? null : controller.error.value,
                child: TextField(
                  controller: controller.code,
                  focusNode: controller.codeFocus,
                  autofocus: true,
                  keyboardType: TextInputType.number,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  inputFormatters: [
                    const LatinDigits(), // before the digits-only filter, which would drop ٥
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(6),
                  ],
                  onSubmitted: (_) => controller.verify(),
                  textAlign: TextAlign.center,
                  style: context.text.headlineMedium.copyWith(letterSpacing: 10),
                  decoration: const InputDecoration(hintText: '••••••'),
                ),
              ),
            ] else if (controller.error.value.isNotEmpty)
              Semantics(
                liveRegion: true,
                child: Text(controller.error.value, style: context.text.bodyMedium.copyWith(color: c.error)),
              ),
            FilledButton(
              onPressed: controller.busy.value ? null : (controller.sent.value ? controller.verify : controller.send),
              child: Text(
                controller.sent.value ? t('account.verify') : t('account.sendCode'),
                textAlign: TextAlign.center,
              ),
            ),
            if (controller.sent.value)
              Center(
                child: TextButton(
                  onPressed: controller.busy.value ? null : () => controller.sent.value = false,
                  child: Text(t('account.resend')),
                ),
              ),
            // What signing up agrees to, each linked, as the website (round 4).
            if (!controller.verifyOnly)
              Text.rich(
                TextSpan(
                  children: [
                    for (final part in t(
                      'account.signInAgree',
                    ).split(RegExp(r'(?=\{(?:terms|privacy)\})|(?<=\{(?:terms|privacy)\})')))
                      switch (part) {
                        '{terms}' => TextSpan(text: t('account.termsLink'), style: link, recognizer: controller.terms),
                        '{privacy}' => TextSpan(
                          text: t('account.privacyLink'),
                          style: link,
                          recognizer: controller.privacy,
                        ),
                        _ => TextSpan(text: part),
                      },
                  ],
                ),
                style: context.text.bodyMedium.copyWith(color: c.muted),
              ),
          ],
        ),
        // ponytail: Google and Apple buttons arrive with their client IDs (owner item); `ways` says which are on.
        if (!controller.verifyOnly && ways.isEmpty) const SizedBox.shrink(),
      ],
    );
  }
}
