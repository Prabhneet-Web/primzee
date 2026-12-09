import 'package:primzee/services/config_service.dart';

/// A WhatsApp chat with the store, the message ready to send; null when Settings has no number (the link hides),
/// as the website's whatsappLink.
Uri? whatsappChat(String text) {
  final digits = '${ConfigService.to.config['support_whatsapp'] ?? ''}'.replaceAll(RegExp(r'\D'), '');
  return digits.isEmpty ? null : Uri.parse('https://wa.me/$digits?text=${Uri.encodeComponent(text)}');
}
