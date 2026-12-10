# Known Issues

No application exists yet, so there are no functional issues.

## Open setup items

- **Visual Studio C++ Build Tools not installed.** better-sqlite3 is a native module. If no prebuilt binary matches the chosen Electron version, it must be compiled locally, which needs the "Desktop development with C++" workload. See ARCHITECTURE.md, risk R1.
- **Low free memory at inspection time** (about 2 GB of 15.8 GB free). Electron builds and Playwright runs are memory-hungry; closing other apps during builds is advisable.
