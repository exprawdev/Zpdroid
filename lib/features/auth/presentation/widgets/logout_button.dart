
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/auth_provider.dart';

class LogoutButton extends ConsumerWidget {
  const LogoutButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ListTile(
      leading: const Icon(
        Icons.logout,
        color: Colors.redAccent,
      ),
      title: const Text(
        'Keluar',
        style: TextStyle(color: Colors.redAccent),
      ),
      onTap: () async {
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: const Text('Keluar dari akun?'),
            content: const Text(
              'Anda harus login kembali untuk mengakses aplikasi.',
            ),
            actions: [
              TextButton(
                onPressed: () =>
                    Navigator.pop(dialogContext, false),
                child: const Text('Batal'),
              ),
              FilledButton(
                onPressed: () =>
                    Navigator.pop(dialogContext, true),
                child: const Text('Keluar'),
              ),
            ],
          ),
        );

        if (confirmed != true || !context.mounted) return;

        await ref.read(authProvider.notifier).logout();
      },
    );
  }
}
