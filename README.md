
# Zpdroid

Zpdroid is an Android application project built with Kotlin. Development starts with the app foundation, Google sign-in, and the main dashboard.

> **Project status:** Early development. The features and architecture below describe the planned direction, not features that are already implemented.

## Goals

- Build a clean, modular Android application.
- Start with Google Login, Sign Out, and the main dashboard.
- Keep components organized so features can be added incrementally.
- Prefer free-tier services where practical, while accounting for usage limits and possible costs.
- Keep device-side functions transparent and permission-based.

## Planned Architecture

| Component | Purpose |
| --- | --- |
| Kotlin / Android | Native Android application |
| Firebase Authentication | Google sign-in |
| Cloudflare Workers | REST API and backend logic |
| Cloudflare D1 | Account, device, pairing, and location data |
| OpenStreetMap | Map display |
| Supabase Storage | Prototype file storage and HLS segments |
| WebRTC | Real-time media streaming |
| HLS | Playlist and media-segment streaming |

Cloudflare R2 is not part of the current architecture. Free plans have quotas and limitations. Storage and bandwidth usage must be monitored as the project grows.

## Companion Project

A separate companion application named **Zcdroid** is planned in its own GitHub repository. It will contain device-side components and permission-related functionality. It is not intended to be merely an installer package.

The Zcdroid repository link will be added when available.

## Development Roadmap

1. Establish the Android project and modular structure.
2. Implement Google Login and Sign Out.
3. Build the initial dashboard.
4. Add Cloudflare Workers and D1 integration.
5. Add pairing and device-service modules.
6. Add OpenStreetMap and location features.
7. Integrate WebRTC and HLS.

## Privacy and Permissions

Sensitive device capabilities must follow Android permission and consent requirements.

Camera, microphone, screen capture, and location features must be visible to the device user and used only after the required permissions or system consent are granted. Background services must follow applicable Android foreground-service and notification requirements.

The project will not rely on hidden monitoring, covert capture, or bypassing Android permission and consent flows.

## Development Setup

Build instructions, required tool versions, Firebase configuration, and backend setup will be documented as the corresponding project files are added.

Never commit private credentials, service-account files, signing keys, or production secrets. Use local configuration or GitHub Secrets for sensitive values.

## License

No license has been selected yet. Until a license is added, all rights are reserved by the repository owner.
