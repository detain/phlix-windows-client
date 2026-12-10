# Security posture record

Dated: 2026-11-12; WIN-08 row added 2026-12-01 (README Store-channel pointers anchor
here); WIN-08 tile/protocol claims re-pointed at measured state 2026-12-10.
A recorded-and-accepted posture ledger for the Windows
client. Zero behavior change: nothing here alters code. Each row names the
finding id, the posture, and where the real fix (if any) lives.

| ID | Posture | Owner of the real fix |
|---|---|---|
| WIN-08 | Releases ship **unsigned**: no Authenticode/APPX signing certificate is provisioned (`package.json` `signingPosture` status `unsigned`, `forceCodeSigning` false; flip gate in `docs/signing.md`). Consequence for the **Windows Store channel: prepared, not publishable** — the APPX builds every run, and the certificate is now this row's **sole** remaining blocker. The tile/protocol halves of the original row were superseded by S-windows-35/S-windows-36 (landed 2026-12-01): the repo ships the real Store tile set under `build/appx/` (exact-set gated by `scripts/check-assets.mjs`), and `build.protocols` makes electron-builder's AppxTarget emit a `phlix://` declaration into the package manifest, so the APPX has manifest-based protocol activation (NSIS installs keep the runtime registry self-registration in `src/main/index.ts`; arrival contract in `docs/deep-links.md`). Until the certificate is provisioned, SmartScreen shows "Unknown Publisher" for the `.exe` and `.appx` sideload requires Developer Mode or a trusted certificate. | Owner (cert provisioning, per `docs/signing.md` flip gate); tile assets + package-manifest protocol: SHIPPED 2026-12-01 (S-windows-35/S-windows-36) |
| WIN-20 | The client minimum-server-version gate (`src/main/versionCheck.ts`, fail-open at the no-apiBase / non-fetchable / non-OK branches) is a **UX-only label**, not a security control. A hostile or old server can simply report any version. Real enforcement needs a server-side capability handshake. | Estate (server capability handshake) |
| WIN-35 | Suspend/resume wake-reconnect is an `@phlix/ui` vendored-seam duty; the Electron shell does not re-implement it. | `@phlix/ui` |
| WIN-46 | `X-Phlix-Device-ID` is an **unauthenticated hint**. The server must bind device registration to server-issued keys; the client cannot make the header trustworthy. | Server-side row |
| WIN-49 | CSP `connect-src 'self' http: https: ws: wss: app:` is deliberately broad because the user points the client at an arbitrary self-hosted server. Accepted and documented as the exfiltration-line posture. | Accepted |
| WIN-54 | Auto-updater trust is **feed integrity** (TLS + `latest.yml` sha512), not authenticity. Flipping certificate enforcement is owner-gated via `package.json` `flipGate`; see `docs/signing.md` 'Auto-Update Verification'. | Owner (WIN-08 cert provisioning) |
| WIN-55 | Plain `http://` / `ws://` to LAN servers is supported by design (home-lab servers without TLS). | Accepted |
| WIN-57 | When DPAPI is unavailable, credential storage falls back to plaintext. Disclosed as an availability choice; a confirm-gate before falling back is a deferred idea. | Deferred |
| WIN-58 | The `scripts/audit-gate.mjs` advisory allowlist carries 26 reviewed dev-chain entries (minimatch g3hv/c859, glob qxr8/c6wh, 22-id node-tar wave) after the 2026-12-08 time-drift wave, each carrying a re-verify date of **2027-03-08**; the 2026-11-06 3g3m entry was retired as dormant that day. These dates are on the owner calendar. | Owner calendar |

Existing `signingPosturePolicy` and `audit-gate` tests must stay green.
