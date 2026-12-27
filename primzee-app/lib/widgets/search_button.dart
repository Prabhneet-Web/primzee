import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';

/// Opens the shop's search page, ready to type in.
class SearchButton extends StatelessWidget {
  const SearchButton({super.key});

  @override
  Widget build(BuildContext context) => IconButton(
    onPressed: () => AppRoutes.openShop('search'),
    icon: const Icon(AppIcons.magnifyingGlass, size: 24),
    tooltip: t('nav.search'),
  );
}
