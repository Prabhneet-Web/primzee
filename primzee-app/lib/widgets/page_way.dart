import 'package:flutter/material.dart';

/// The second page of a PageView while it comes: held in place over the first instead of sliding, and built from how far
/// she has pulled (0 the first page, 1 the second). With less motion on the phone it slides, whole.
class PageWay extends StatelessWidget {
  const PageWay({super.key, required this.pages, required this.builder});

  final PageController pages;
  final Widget Function(BuildContext context, double t) builder;

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return builder(context, 1);
    final rtl = Directionality.of(context) == TextDirection.rtl;
    return AnimatedBuilder(
      animation: pages,
      builder: (context, _) {
        final there = pages.hasClients && pages.position.hasContentDimensions;
        final t = there ? (pages.page ?? 0).clamp(0.0, 1.0) : 0.0;
        return FractionalTranslation(translation: Offset(rtl ? 1 - t : t - 1, 0), child: builder(context, t));
      },
    );
  }
}
