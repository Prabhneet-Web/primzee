import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/waiting_line.dart';

/// The small message itself (showToast shows it): as wide as its words, a tick when something worked, and while she
/// waits a line that draws itself.
class Toast extends StatelessWidget {
  const Toast(this.message, {super.key, this.tick = false, this.waiting = false, this.actionLabel, this.onAction});

  final String message;
  final bool tick, waiting;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Center(
      heightFactor: 1,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 52, maxWidth: 460),
        child: Material(
          color: c.text,
          elevation: 6,
          borderRadius: BorderRadius.circular(18),
          child: Stack(
            children: [
              Padding(
                padding: EdgeInsetsDirectional.fromSTEB(18, 4, actionLabel == null ? 18 : 8, 4),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 44),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 10,
                    children: [
                      if (tick) Icon(AppIcons.check, size: 16, color: c.onCta),
                      Flexible(
                        child: Text(
                          message,
                          style: context.text.bodyMedium.copyWith(
                            color: c.onCta,
                            fontWeight: FontWeight.w500,
                            height: 1.35,
                          ),
                        ),
                      ),
                      if (actionLabel case final label?)
                        TextButton(
                          onPressed: onAction,
                          style: TextButton.styleFrom(foregroundColor: c.onCta),
                          child: Text(label),
                        ),
                    ],
                  ),
                ),
              ),
              if (waiting) const PositionedDirectional(start: 18, end: 18, bottom: 6, child: WaitingLine()),
            ],
          ),
        ),
      ),
    );
  }
}
