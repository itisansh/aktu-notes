# Combined fixes and acceptance checklist

Completed code fixes:
- [x] Bounded auth-provider request, validated flags, retry button and reconnect-triggered refresh.
- [x] Logout attempted independently of local PDF/SQLite cleanup; partial failures reported and local account UI gated after logout.
- [x] Operator password reset and session revocation occur in one MongoDB transaction.
- [x] Accessible tab activation uses the existing selection path.
- [x] Failed/cancelled drag/hold gestures reset visuals without selecting a tab.

Completed validation:
- [x] 34 unit/service/storage tests passed, including provider recovery/timeout and logout cleanup/network-error cases.
- [x] TypeScript and Babel/Worklets/toolchain checks passed.
- [x] Isolated MongoDB auth test passed: signup, verification links, login, reset, replay protection, logout, operator password replacement and old-session rejection. No real emails sent.
- [x] Auth integration tests now use a short, unique test database per run to avoid stale rate-limit records; the run-owned database is dropped afterward.

Still pending native acceptance:
- [ ] Stabilize ADB/Metro connection and confirm current code loads on the connected phone.
- [ ] Fresh phone signup → verification → login; retry after offline launch.
- [ ] TalkBack activation and cancelled tab gestures on device.
- [ ] PDF scroll/zoom/bookmark, download, force-close, airplane mode, offline reopening, removal and account switching.
- [ ] Screenshot comparison against the artifact.

The phone was detected at the start of this pass, but ADB daemon restarts became unreliable. Test backend and Metro were started; this does not establish phone reachability or signup success. Tests above are not substitutes for native acceptance. Real Google/inbox delivery, production signing, deletion and operational controls remain separate release gates.
