import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/phone.dart';
import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/account/controller/profile_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';

/// Profile and preferences (name, email, language, offers), the mobile number and its check, and Privacy
/// (download my data, delete my account, with a confirmation), each on its own card.
class ProfileScreen extends GetView<ProfileController> {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, words = WordsService.to;
    return PageScaffold(
      title: t('account.profile'),
      eyebrow: t('account.eyebrow'),
      body: () {
        final me = AuthService.to.me.value ?? const {};
        final verified = me['phone_verified'] == true;
        return [
          SectionCard(
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 10,
                children: [
                  Expanded(
                    child: LabeledField(
                      label: t('account.firstName'),
                      child: TextField(
                        controller: controller.first,
                        autofillHints: const [AutofillHints.givenName],
                        decoration: const InputDecoration(),
                      ),
                    ),
                  ),
                  Expanded(
                    child: LabeledField(
                      label: t('account.lastName'),
                      child: TextField(
                        controller: controller.last,
                        autofillHints: const [AutofillHints.familyName],
                        decoration: const InputDecoration(),
                      ),
                    ),
                  ),
                ],
              ),
              LabeledField(
                label: t('account.email'),
                child: TextField(
                  controller: controller.email,
                  keyboardType: TextInputType.emailAddress,
                  autofillHints: const [AutofillHints.email],
                  decoration: const InputDecoration(hintText: 'name@example.com'),
                ),
              ),
              LabeledField(
                label: t('account.language'),
                child: SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'en', label: Text('English')),
                    ButtonSegment(value: 'ar', label: Text('العربية')),
                  ],
                  selected: {words.locale.value.languageCode},
                  showSelectedIcon: false,
                  onSelectionChanged: (s) => words.use(s.first),
                ),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(t('account.marketing'), style: context.text.bodyMedium),
                value: controller.marketing.value,
                onChanged: (on) => controller.marketing.value = on,
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(t('account.whatsappOffers'), style: context.text.bodyMedium),
                value: controller.whatsappOffers.value,
                onChanged: (on) => controller.whatsappOffers.value = on,
              ),
              FilledButton(
                onPressed: controller.busy.value ? null : controller.save,
                child: Text(caps(t('account.save'))),
              ),
            ],
          ),
          SectionCard(
            title: t('account.phone'),
            children: [
              CardHeader(
                icon: AppIcons.phone,
                title: ltrNumber('${me['phone_number'] ?? '—'}'),
                tag: verified ? t('account.phoneVerified') : null,
              ),
              if (!verified)
                OutlinedButton(
                  onPressed: () => Get.toNamed(AppRoutes.signIn, arguments: '${me['phone_number'] ?? ''}'),
                  child: Text(caps(t('account.verifyPhone'))),
                ),
              // ponytail: Connect Google / Apple arrives with their client IDs (owner item), as sign-in does.
            ],
          ),
          SectionCard(
            title: t('account.privacy'),
            children: [
              Text(t('account.privacyText'), style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
              OutlinedButton.icon(
                onPressed: controller.busy.value ? null : controller.download,
                icon: const Icon(AppIcons.arrowDownLeft, size: 18),
                label: Text(caps(t('account.download'))),
              ),
              TextButton.icon(
                onPressed: controller.busy.value
                    ? null
                    : () async {
                        final sure = await Get.dialog<bool>(
                          AlertDialog(
                            content: Text([t('account.deleteConfirm'), ?_lost()].join('\n\n')),
                            actions: [
                              TextButton(
                                onPressed: () => Get.back(result: false),
                                child: Text(caps(t('account.cancelEdit'))),
                              ),
                              TextButton(
                                onPressed: () => Get.back(result: true),
                                style: TextButton.styleFrom(foregroundColor: c.error),
                                child: Text(caps(t('account.delete'))),
                              ),
                            ],
                          ),
                        );
                        if (sure == true) await controller.delete();
                      },
                style: TextButton.styleFrom(foregroundColor: c.error),
                icon: const Icon(AppIcons.trash, size: 18),
                label: Text(caps(t('account.delete'))),
              ),
            ],
          ),
        ];
      },
    );
  }
}

/// Gift card and promo credit can't be paid back: the delete confirmation says how much goes with the account (as
/// the website). Refunds and top-ups can, so the API refuses while any is left: nothing to say then.
String? _lost() {
  final w = Get.find<AccountController>().wallet.value;
  num n(Object? v) => num.tryParse('${v ?? 0}') ?? 0;
  final source = w?['by_source'] as Map? ?? const {};
  final left = n(source['refund']) + n(source['top_up']) > 0 ? 0 : n(w?['balance']);
  return left > 0 ? t('account.deleteWallet', {'amount': money(left)}) : null;
}
