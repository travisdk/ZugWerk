# Zugwerk

A free, open source chess opening trainer (Tauri 2 + React + TypeScript, AGPL-3.0).

## Development

```
pnpm install
pnpm dev          # web UI in the browser
pnpm tauri dev    # desktop app
pnpm test         # unit tests (vitest)
pnpm e2e          # Playwright flows, all network mocked
cargo test --lib  # in src-tauri: Rust unit tests
pnpm tauri build  # release build
```

## Signing in with Lichess

Lichess' opening explorer needs a logged-in user, so Zugwerk has a **Sign in with Lichess** button
(Settings, and right where the move statistics would be). Signing in is free and gives you:

- move statistics from the opening explorer,
- access to unlisted studies you open by link,
- faster loading of studies (higher rate limits).

Zugwerk asks for **no permissions** (no OAuth scopes): it cannot see private data or act on your
behalf. Everything else in the app works without signing in.

How it works: OAuth2 Authorization Code with PKCE (S256) as a public client (`client_id=zugwerk`,
no secret). Zugwerk opens Lichess in your browser, receives the redirect on a temporary server on
`127.0.0.1` (random free port, closed right after, gives up after 3 minutes), exchanges the code for
a token and asks Lichess for your username. **Sign out** revokes the token at Lichess and deletes it
locally. If Lichess ever answers 401, you are simply signed out and the friendly prompt returns.

**Where the token lives:** in the operating system's keychain (Secret Service on Linux, Credential
Manager on Windows, Keychain on macOS), never in plain text in the database. If no keychain is
available it is kept in Zugwerk's own local data instead, and Settings says so. A token from older
versions in the database is moved into the keychain at startup. Under *Advanced* in Settings you can
paste a personal token instead; it is stored the same way (and is not revoked on sign out, since it
is yours).
