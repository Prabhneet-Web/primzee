import 'package:flutter/material.dart';

/// A sideways row that fades out at the screen's edges: there is more of it there.
class EdgeFade extends StatelessWidget {
  const EdgeFade({super.key, required this.start, required this.end, required this.child});

  /// How wide it fades at each side.
  final double start, end;
  final Widget child;

  @override
  Widget build(BuildContext context) => ShaderMask(
    blendMode: BlendMode.dstIn,
    shaderCallback: (box) => LinearGradient(
      begin: AlignmentDirectional.centerStart,
      end: AlignmentDirectional.centerEnd,
      colors: const [Color(0x00000000), Color(0xFF000000), Color(0xFF000000), Color(0x00000000)],
      stops: [0, start / box.width, 1 - end / box.width, 1],
    ).createShader(box, textDirection: Directionality.of(context)),
    child: child,
  );
}
