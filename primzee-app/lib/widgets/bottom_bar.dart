import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/glass.dart';

/// A page's main action pinned at the bottom (Secure checkout, Place order, Add address): frosted glass with the
/// page scrolling on under it, clear of the home indicator.
class BottomBar extends StatelessWidget {
  const BottomBar({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Glass(
    shape: Border(top: BorderSide(color: context.colors.glassEdge)),
    child: SafeArea(
      top: false,
      child: Padding(padding: const EdgeInsets.fromLTRB(AppSpace.screen, 12, AppSpace.screen, 12), child: child),
    ),
  );
}
