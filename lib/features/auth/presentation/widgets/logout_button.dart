
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/auth_provider.dart';

class LogoutButton extends ConsumerWidget {
  const LogoutButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authProvider);

    return ListTile(
      leading: const Icon(
        Icons.logout_rounded,
        color: Colors.redAccent,
      ),
      title: const Text(
        'Keluar',
        style: TextStyle(
          color: Colors.redAccent,
          fontWeight: FontWeight.w600,
        ),
      ),
      subtitle: const Text('Keluar dari akun ZPDROID'),
      enabled: !authState.isLoading,
      onTap: authState.isLoading
          ? null
          : () async {
              final confirmed = await showDialog<bool>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('Konfirmasi keluar'),
                  content: const Text(
                    'Apakah Anda yakin ingin keluar dari akun?',
                  ),
                  actions: [
                    TextButton(
                      onPressed: () =>
                          Navigator.pop(dialogContext, false),
                      child: const Text('BATAL'),
                    ),
                    FilledButton(
                      onPressed: () =>
                          Navigator.pop(dialogContext, true),
                      child: const Text('KELUAR'),
                    ),
                  ],
                ),
              );

              if (confirmed != true || !context.mounted) {
                return;
              }

              await ref.read(authProvider.notifier).logout();
            },
    );
  }
}
