import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

/// One of a [PickSheet]'s choices: a word under it says why it can't be had; no [onTap], it can't be chosen.
typedef Pick = ({Widget? picture, String name, String note, bool chosen, VoidCallback? onTap});

/// One choice out of a few in a bottom sheet, the chosen one ticked: a line's shade, its power, its reminder.
class PickSheet extends StatelessWidget {
  const PickSheet({super.key, required this.title, this.about, required this.picks});

  final String title;

  /// Of what (the bag line's name).
  final String? about;
  final List<Pick> picks;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SafeArea(
      bottom: false, // the list runs on under the home line
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .7),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.screen, 4, AppSpace.screen, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 4,
                children: [
                  Semantics(header: true, child: Text(title, style: context.text.titleLarge)),
                  if (about != null) Text(about!, style: context.text.bodyMedium.copyWith(color: c.muted)),
                ],
              ),
            ),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                padding: EdgeInsets.only(bottom: AppSpace.xl + MediaQuery.paddingOf(context).bottom),
                children: [
                  for (final p in picks)
                    Semantics(
                      inMutuallyExclusiveGroup: true,
                      child: ListTile(
                        contentPadding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
                        minTileHeight: 52,
                        enabled: p.onTap != null,
                        selected: p.chosen,
                        selectedColor: c.text,
                        leading: p.picture,
                        title: Text(
                          p.name,
                          style: context.text.bodyLarge.copyWith(
                            fontWeight: p.chosen ? FontWeight.w600 : null,
                            color: p.onTap == null ? c.muted : null,
                          ),
                        ),
                        subtitle: p.note.isEmpty
                            ? null
                            : Text(p.note, style: context.text.bodySmall.copyWith(color: c.muted)),
                        trailing: p.chosen ? Icon(AppIcons.check, size: 20, color: c.accent) : null,
                        onTap: p.onTap,
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
