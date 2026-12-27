import 'package:flutter/material.dart';

import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/counted_icon.dart';
import 'package:primzee/widgets/glass.dart';

/// The bottom tabs on frosted glass: thin icons with their names, the chosen one filled and white. Try on, PRIMZEE's
/// signature, rises out of the bar as the brand's plum disc, so it reads as the shop's special feature, not one more
/// tab. The bar is tall enough to hold the whole disc: nothing clips it, and all of it can be
/// tapped (the glass covers only the bar beneath it; beside the disc, taps go through to the page).
class AppTabBar extends StatelessWidget {
  const AppTabBar({
    super.key,
    required this.tabs,
    required this.selected,
    required this.onSelect,
    required this.featured,
    this.badges = const {},
    this.badgeKey,
    this.added = 0,
  });

  /// Each tab's name, icon and chosen icon.
  final List<(String, IconData, IconData)> tabs;
  final int selected;
  final ValueChanged<int> onSelect;

  /// The raised tab (Try on).
  final int featured;

  /// A number on a tab (the bag's boxes), by index.
  final Map<int, int> badges;

  /// Finds the tab with the number, for what flies to it.
  final Key? badgeKey;

  /// How often something was put in the bag: each time its icon gives a little and the number pops, as the website's.
  final int added;

  /// How far the Try on disc rises above the bar.
  static const _rise = 20.0, _bar = 62.0, _disc = 54.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final label = context.text.labelSmall.copyWith(fontWeight: FontWeight.w600);
    Widget tab(int i, String name, IconData icon, IconData chosen) {
      final on = i == selected, raised = i == featured;
      return Expanded(
        child: Semantics(
          button: true,
          selected: on,
          label: name,
          // The child's own nodes are left out, so the tap is given here, or assistive tech has nothing to press.
          onTap: () => onSelect(i),
          excludeSemantics: true,
          child: InkResponse(
            onTap: () => onSelect(i),
            radius: 36,
            child: SizedBox(
              height: raised ? _bar + _rise : _bar,
              child: raised
                  // Layered, not stacked in a column: larger text then never pushes the name past the bar.
                  ? Stack(
                      alignment: Alignment.topCenter,
                      children: [
                        Container(
                          width: _disc,
                          height: _disc,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(color: c.glassEdge, width: 1.5),
                            gradient: const RadialGradient(
                              center: Alignment(-.3, -.45),
                              radius: 1.1,
                              colors: AppColors.plumGlow,
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: c.plum.withValues(alpha: .45),
                                blurRadius: 18,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          child: Icon(on ? chosen : icon, color: c.onBand, size: 26),
                        ),
                        Positioned(
                          bottom: 8,
                          left: 2,
                          right: 2,
                          child: _fit(Text(name, style: label.copyWith(color: on ? c.text : c.muted))),
                        ),
                      ],
                    )
                  : Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      spacing: 4,
                      children: [
                        CountedIcon(
                          key: badges.containsKey(i) ? badgeKey : null,
                          icon: Icon(on ? chosen : icon, size: 24, color: on ? c.text : c.muted),
                          count: badges[i] ?? 0,
                          added: badges.containsKey(i) ? added : 0,
                        ),
                        _fit(Text(name, style: label.copyWith(color: on ? c.text : c.muted))),
                      ],
                    ),
            ),
          ),
        ),
      );
    }

    return Stack(
      children: [
        // Frosted glass under the bar only: the page scrolls on under it, blurred.
        Positioned.fill(
          top: _rise,
          child: Glass(
            shape: Border(top: BorderSide(color: c.glassEdge)),
            // By day nearly solid: over a dark band (the hero) it went grey.
            tint: c.isDay ? c.background.withValues(alpha: .95) : null,
            child: const SizedBox.expand(),
          ),
        ),
        SafeArea(
          top: false,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [for (final (i, (name, icon, chosen)) in tabs.indexed) tab(i, name, icon, chosen)],
          ),
        ),
      ],
    );
  }

  /// A tab name on one line, shrunk to its slot with the biggest text sizes (in Arabic they ran into each other).
  // A small gap each side: at the largest text, names shrink but never touch each other or the screen edge.
  static Widget _fit(Text text) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 3),
    child: FittedBox(fit: BoxFit.scaleDown, child: text),
  );
}
