# Guest reading sessions

Guest reading history, reading positions, bookmarks and PDF caches use a unique temporary guest owner for each guest library mount. Tabs, tools and returning from a PDF preserve the current session. A cold app restart or a login/logout transition creates a new session; its Continue Reading list starts empty.

Before the first guest session in a process, cleanup removes the legacy shared `guest` owner and abandoned guest-session rows/files from prior processes. Only `guest` and strict `guest-<32 hex digits>` owners are eligible. Signed-in account IDs and their files are excluded. Setup failure keeps the guest library hidden and offers Retry instead of showing old data.

Ending a guest session cancels pending downloads, removes that session's files/rows, and retires its owner. The repository ignores late reading-position/bookmark writes for retired guests. The existing account sign-out cleanup remains unchanged. An OS process kill cannot run unmount cleanup, so the next guest bootstrap sweeps the abandoned data.

Session IDs are local storage namespaces, not credentials. Shared public announcements and academic preferences are not guest reading history and are not reset by this cleanup.

Automated checks cover same-session reading, new-session reset, legacy and orphan cleanup, two preserved signed-in accounts, download cancellation, rejected path traversal, cleanup retry, and unmount during async setup. SQLite/file tests use isolated temporary storage; no production data is touched.

APK verification still required: guest reads a Unit 1 PDF; return Home and resume; cold-restart and confirm Continue Reading is empty; guest -> login -> logout starts empty; signed-in offline files survive guest cleanup; switch tabs/tools without unexpectedly resetting the active guest session. Background/foreground resume alone does not create a new session.
