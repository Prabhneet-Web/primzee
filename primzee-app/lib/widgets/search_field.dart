import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';

/// The shop's search: a field on the search page's black band, whose results follow as she types. Without a [shop]
/// (over the Shop tab's gazes) it opens that page.
class SearchField extends StatelessWidget {
  const SearchField(this.shop, {super.key});

  final ShopController? shop;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, shop = this.shop, on = shop != null;
    final edge = OutlineInputBorder(
      borderRadius: BorderRadius.circular(AppRadius.pill),
      borderSide: BorderSide(color: on ? c.bandLine : c.line2),
    );
    final quiet = on ? c.bandMuted : c.muted;
    return Semantics(
      button: on ? null : true,
      child: TextField(
        controller: shop?.search,
        autofocus: on,
        readOnly: !on,
        canRequestFocus: on,
        onTap: on ? null : () => AppRoutes.openShop('search'),
        onChanged: (value) => shop?.query.value = value,
        onSubmitted: (_) => shop?.searched(),
        textInputAction: TextInputAction.search,
        style: context.text.bodyLarge.copyWith(color: on ? c.onBand : c.text, height: 1.3),
        cursorColor: on ? c.bandAccent : null,
        decoration: InputDecoration(
          hintText: t('nav.searchAll'),
          hintStyle: context.text.bodyLarge.copyWith(color: quiet, height: 1.3),
          filled: true,
          fillColor: on ? c.onBand.withValues(alpha: .08) : c.surface,
          constraints: const BoxConstraints(minHeight: 48),
          contentPadding: const EdgeInsets.symmetric(vertical: 13),
          prefixIcon: Icon(AppIcons.magnifyingGlass, size: 20, color: quiet),
          prefixIconConstraints: const BoxConstraints(minWidth: 46),
          suffixIcon: shop == null
              ? null
              : Obx(
                  () => shop.query.value.isEmpty
                      ? const SizedBox.shrink()
                      : IconButton(
                          onPressed: () {
                            shop.search.clear();
                            shop.query.value = '';
                          },
                          tooltip: t('nav.closeSearch'),
                          icon: Icon(AppIcons.x, size: 18, color: quiet),
                        ),
                ),
          enabledBorder: edge,
          focusedBorder: edge.copyWith(borderSide: BorderSide(color: on ? c.bandAccent : c.accent, width: 1.5)),
        ),
      ),
    );
  }
}
