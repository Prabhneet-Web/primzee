import 'package:flutter/widgets.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/utils/app_icons.dart';

/// The help and legal pages staff publish in Admin (delivery, returns, lens care, terms, privacy…).
class HelpController extends ListController {
  @override
  String get path => '/api/v1/store/pages';

  /// The help pages, not the legal ones, each with an icon of its own, as the website's quick answers.
  List<(IconData, Map<String, dynamic>)> get answers => [
    for (final page in items)
      if (page['footer_group'] == 'help')
        (
          switch (page['slug']) {
            'lens-care' => AppIcons.eye,
            'delivery' => AppIcons.box,
            'returns' => AppIcons.repeat,
            _ => AppIcons.info,
          },
          page,
        ),
  ];
}
