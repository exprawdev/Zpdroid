
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../shell/presentation/main_shell.dart';
import 'login_page.dart';
import 'providers/auth_provider.dart';

class AuthGate extends ConsumerWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authProvider);

    return authState.when(
      loading: () => const Scaffold(
        body: Center(
          child: CircularProgressIndicator(),
        ),
      ),
      error: (_, __) => Scaffold(
        body: SafeArea(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.cloud_off_outlined,
                    size: 64,
                    color: Color(0xFF168BFF),
                  ),
                  const SizedBox(height: 20),
                  Text(
                    'Tidak dapat memvalidasi sesi',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Periksa koneksi internet dan coba lagi.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: () {
                      ref.invalidate(authProvider);
                    },
                    icon: const Icon(Icons.refresh),
                    label: const Text('COBA LAGI'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      data: (isAuthenticated) {
        return isAuthenticated
            ? const MainShell()
            : const LoginPage();
      },
    );
  }
}
