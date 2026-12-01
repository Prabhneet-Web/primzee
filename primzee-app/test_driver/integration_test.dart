import 'dart:io';

import 'package:integration_test/integration_test_driver_extended.dart';

/// Saves the screens the walk-through photographs into SHOTS (default build/shots), for a look at every screen.
Future<void> main() => integrationDriver(
  onScreenshot: (name, bytes, [args]) async {
    final folder = Directory(Platform.environment['SHOTS'] ?? 'build/shots')..createSync(recursive: true);
    File('${folder.path}/$name.png').writeAsBytesSync(bytes);
    return true;
  },
);
