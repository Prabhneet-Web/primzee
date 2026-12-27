import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/choice_tile.dart';

/// Sort as a sheet of choices, as the phone's own pickers.
class SortSheet extends StatelessWidget {
  const SortSheet(this.sort, {super.key});

  final RxString sort;

  static const _ways = ['featured', 'price_asc', 'price_desc', 'newest', 'bestselling', 'name_asc'];

  @override
  Widget build(BuildContext context) => SafeArea(
    child: SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(AppSpace.screen, 4, AppSpace.screen, 16),
      child: Obx(
        () => Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            Text(t('shop.sortBy'), style: context.text.titleLarge),
            const SizedBox(height: 2),
            for (final way in _ways)
              ChoiceTile(
                selected: sort.value == way,
                title: t('shop.sort.$way'),
                onTap: () {
                  sort.value = way;
                  Get.back();
                },
              ),
          ],
        ),
      ),
    ),
  );
}
