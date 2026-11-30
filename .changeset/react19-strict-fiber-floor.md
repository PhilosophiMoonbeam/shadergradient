---
'@shadergradient/react': minor
---

Require Fiber 9.0.4 or later within Fiber 9 for React 19 consumers, preserving the React 18/Fiber 8 peer branch. Fiber 9.0.3 removes the unsupported global JSX reference, and 9.0.4 also excludes conflicting DOM audio/source/line/path intrinsics; earlier Fiber 9 patches cannot support the complete strict React 19 declaration graph. Keep React and React DOM at their existing floors, retain the separate legacy and modern renderer entries, and document the package-wide peer constraint without JSX shims or declaration-check suppressions.
