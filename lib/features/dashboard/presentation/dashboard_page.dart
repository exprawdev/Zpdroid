
import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/device_status_card.dart';
import '../../../core/widgets/section_header.dart';
import '../../../core/widgets/status_summary_card.dart';
import 'widgets/location_map_card.dart';

class DashboardPage extends StatelessWidget {
  const DashboardPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'ZPDROID',
          style: TextStyle(fontWeight: FontWeight.w800),
        ),
        actions: [
          IconButton(
            onPressed: () {},
            icon: const Icon(Icons.notifications_none_rounded),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text(
              'Device Overview',
              style: TextStyle(
                color: AppTheme.textPrimary,
                fontSize: 23,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 5),
            const Text(
              'Monitor your connected devices',
              style: TextStyle(
                color: AppTheme.textSecondary,
                fontSize: 13,
              ),
            ),
            const SizedBox(height: 20),

            const SectionHeader(title: 'Location'),
            const SizedBox(height: 10),
            const LocationMapCard(),

            const SizedBox(height: 22),
            const SectionHeader(title: 'Connected Device'),
            const SizedBox(height: 10),
            const DeviceStatusCard(
              deviceName: 'My Child Device',
              deviceModel: 'Android device',
              isConnected: false,
            ),

            const SizedBox(height: 22),
            const SectionHeader(title: 'System Overview'),
            const SizedBox(height: 10),
            const Row(
              children: [
                Expanded(
                  child: StatusSummaryCard(
                    title: 'Devices',
                    value: '0',
                    icon: Icons.devices_rounded,
                    color: AppTheme.secondary,
                    subtitle: 'No devices linked',
                  ),
                ),
                SizedBox(width: 12),
                Expanded(
                  child: StatusSummaryCard(
                    title: 'Connection',
                    value: 'Offline',
                    icon: Icons.wifi_off_rounded,
                    color: AppTheme.danger,
                    subtitle: 'Waiting for device',
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
