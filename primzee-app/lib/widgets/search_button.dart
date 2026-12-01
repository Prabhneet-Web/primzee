import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/words_service.dart';

/// Opens the Shop tab with its search box ready to type in.
class SearchButton extends StatelessWidget {
  const SearchButton({super.key});

  @override
  Widget build(BuildContext context) => IconButton(
    onPressed: MainNavigationController.to.openSearch,
    icon: const Icon(AppIcons.magnifyingGlass, size: 24),
    tooltip: t('nav.search'),
  );
}
