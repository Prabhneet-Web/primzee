import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// A line of advice on a faint plum wash, with its mark at the start (an "i" unless told otherwise).
class NoticeBox extends StatelessWidget {
  const NoticeBox(this.text, {super.key, this.icon = AppIcons.info});

  final String text;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      padding: const EdgeInsetsDirectional.fromSTEB(14, 12, 16, 12),
      decoration: BoxDecoration(
        color: c.accent.withValues(alpha: .07),
        borderRadius: BorderRadius.circular(AppRadius.field),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 10,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Icon(icon, size: 18, color: c.accent),
          ),
          Expanded(
            child: Text(text, style: context.text.bodyMedium.copyWith(color: c.text.withValues(alpha: .8))),
          ),
        ],
      ),
    );
  }
}
