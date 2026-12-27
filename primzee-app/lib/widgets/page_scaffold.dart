import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/widgets/rich_words.dart';

/// A page in the home screen's language, at night: the eyebrow and the Playfair title in white with its italic word
/// in pale plum, then the page's frosted glass panels, all on the home's plum-black with a still plum glow behind
/// (no white sheet: owner, 2026-11-30). By day the same in the website's light colours, on white with a faint plum
/// wash at the top. Once scrolled, the bar turns to frosted glass with the title small in it.
/// The page's main action can stay pinned at the bottom, the page scrolling on under it.
class PageScaffold extends StatelessWidget {
  const PageScaffold({
    super.key,
    required this.title,
    this.eyebrow,
    this.intro,
    this.count,
    this.note,
    this.badge,
    this.centred = false,
    this.barTitle,
    this.actions,
    this.children = const [],
    this.body,
    this.bottom,
    this.onRefresh,
  });

  /// The page's title; its `<em>` words show in pale plum italics. Shown small in the bar once scrolled.
  final String title;
  final String? eyebrow, intro;

  /// How many there are ("2 pieces"), at the end of the title's row (under it when there's no room): read inside an Obx.
  final String Function()? count;

  /// A line under the title that follows data ("Placed 24 Dec 2026, 09:27"): read inside an Obx.
  final String Function()? note;

  /// Above the eyebrow: a new order's check mark.
  final Widget? badge;

  /// The words in the middle: an order's thank-you.
  final bool centred;

  /// Always in the bar in place of the scrolled title (a tab's logo), and buttons at its end.
  final Widget? barTitle;
  final List<Widget>? actions;

  /// The page's cards and rows. [body] instead when they follow data: it runs inside an Obx, so the page around
  /// it (and how far it's scrolled) stays put while they change.
  final List<Widget> children;
  final List<Widget> Function()? body;

  /// Under the page: a [BottomBar], or an Obx that shows one only when there's something to do.
  final Widget? bottom;
  final Future<void> Function()? onRefresh;

  /// The website's dark band: deep plum glowing from the top corner into near black.
  static const band = RadialGradient(
    center: AlignmentDirectional.topEnd,
    radius: 1.5,
    colors: [Color(0xFF4A2440), Color(0xFF1A0E18), Color(0xFF0B0B0C)],
    stops: [0, .58, 1],
  );

  /// By day: a faint plum wash from the same corner, into the white page.
  static const wash = RadialGradient(
    center: AlignmentDirectional.topEnd,
    radius: 1.5,
    colors: [Color(0x295A2D4E), Color(0x0D5A2D4E), Color(0x005A2D4E)],
    stops: [0, .58, 1],
  );

  @override
  Widget build(BuildContext context) {
    final c = context.colors, top = MediaQuery.paddingOf(context).top + kToolbarHeight, night = !c.isDay;
    final lede = night ? c.bandText : c.textSecondary;
    final header = Padding(
      padding: EdgeInsets.fromLTRB(AppSpace.screen, top + 10, AppSpace.screen, 22),
      child: Column(
        crossAxisAlignment: centred ? CrossAxisAlignment.stretch : CrossAxisAlignment.start,
        children: [
          ?badge,
          if (badge != null) const SizedBox(height: 18),
          if (eyebrow != null) ...[
            Align(
              alignment: centred ? Alignment.center : AlignmentDirectional.centerStart,
              child: Eyebrow(eyebrow!, dark: night),
            ),
            const SizedBox(height: 10),
          ],
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: centred ? WrapAlignment.center : WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 16,
              runSpacing: 6,
              children: [
                Semantics(
                  header: true,
                  child: RichWords(
                    title,
                    dark: night,
                    textAlign: centred ? TextAlign.center : null,
                    style: context.text.displaySmall.copyWith(color: c.text),
                  ),
                ),
                if (count != null) Obx(() => Text(count!(), style: context.text.bodyLarge.copyWith(color: c.muted))),
              ],
            ),
          ),
          if (intro != null) ...[
            const SizedBox(height: 10),
            Text(
              intro!,
              textAlign: centred ? TextAlign.center : null,
              style: context.text.bodyLarge.copyWith(color: lede, height: 1.6),
            ),
          ],
          if (note != null)
            Obx(() {
              final words = note!();
              return words.isEmpty
                  ? const SizedBox.shrink()
                  : Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(words, style: context.text.bodyLarge.copyWith(color: lede)),
                    );
            }),
        ],
      ),
    );
    // The panels straight on the night, clear of the tab bar and the pinned action that float over the page's end
    // (read inside the page, where the Scaffold has made room for them).
    Widget list(List<Widget> rows) => Builder(
      builder: (inner) => ListView(
        padding: EdgeInsets.zero,
        children: [
          header,
          Padding(
            padding: EdgeInsets.fromLTRB(AppSpace.screen, 0, AppSpace.screen, 40 + MediaQuery.paddingOf(inner).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: rows),
          ),
        ],
      ),
    );
    Widget content = body == null ? list(children) : Obx(() => list(body!()));
    if (onRefresh != null) {
      content = RefreshIndicator(onRefresh: onRefresh!, edgeOffset: top, child: content);
    }
    final scrolled = false.obs;
    return Builder(
      builder: (context) {
        // With the keyboard up the main action stands on it, and the page ends above both: neither the button nor the
        // field being typed in is ever covered.
        final keyboard = MediaQuery.viewInsetsOf(context).bottom;
        return Obx(
          () => Scaffold(
            extendBodyBehindAppBar: true,
            extendBody: keyboard == 0,
            backgroundColor: c.background,
            appBar: AppBar(
              backgroundColor: Colors.transparent,
              flexibleSpace: scrolled.value
                  ? Glass(
                      shape: Border(bottom: BorderSide(color: c.line)),
                      child: const SizedBox.expand(),
                    )
                  : null,
              foregroundColor: c.text,
              systemOverlayStyle: night ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
              shape: const Border(),
              titleTextStyle: context.text.titleMedium.copyWith(color: c.text),
              actions: actions,
              title:
                  barTitle ??
                  AnimatedOpacity(
                    opacity: scrolled.value ? 1 : 0,
                    duration: const Duration(milliseconds: 200),
                    child: Text(plain(title).replaceAll('\n', ' ')),
                  ),
            ),
            bottomNavigationBar: bottom == null
                ? null
                : Padding(
                    padding: EdgeInsets.only(bottom: keyboard),
                    child: bottom,
                  ),
            body: Stack(
              children: [
                // The website's plum glow behind the top of the page only, fading into plain black: plum is the
                // brand's note, not the page's colour. Still while the page scrolls, painted once.
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  height: MediaQuery.sizeOf(context).height * .55,
                  child: RepaintBoundary(
                    child: DecoratedBox(
                      decoration: BoxDecoration(gradient: night ? band : wash),
                      position: DecorationPosition.background,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [c.background.withValues(alpha: 0), c.background],
                            stops: const [.45, 1],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                // Scrolling, and also laying out: a page rebuilt already scrolled (after a language change) gets its
                // frosted bar too, instead of a clear bar over the content.
                NotificationListener<ScrollMetricsNotification>(
                  onNotification: (n) {
                    if (n.depth == 0) scrolled.value = n.metrics.pixels > 60;
                    return false;
                  },
                  child: NotificationListener<ScrollUpdateNotification>(
                    onNotification: (n) {
                      if (n.depth == 0) scrolled.value = n.metrics.pixels > 60;
                      return false;
                    },
                    child: content,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
