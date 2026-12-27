import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// Rows that belong together, as the website's account lists: a small quiet title over one box with hairlines between
/// its [MenuRow]s (`grouped`).
class MenuGroup extends StatelessWidget {
  const MenuGroup({super.key, required this.rows, this.title});

  final List<Widget> rows;
  final String? title;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.only(bottom: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          if (title != null)
            Padding(
              padding: const EdgeInsetsDirectional.only(start: 4),
              child: Semantics(
                header: true,
                child: Text(
                  title!,
                  style: context.text.bodySmall.copyWith(color: c.muted, fontWeight: FontWeight.w600),
                ),
              ),
            ),
          Material(
            color: c.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(18),
              side: BorderSide(color: c.line),
            ),
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                for (final (n, row) in rows.indexed) ...[if (n > 0) Divider(height: 1, color: c.line), row],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
