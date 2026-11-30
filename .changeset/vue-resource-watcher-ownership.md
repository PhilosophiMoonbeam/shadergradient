---
'@shadergradient/vue': patch
---

Give nested legacy Source binding, camera-control and grain watchers resource-local scopes. Their owners can retire them without removing sibling effects while Vue stops the component scope, fixing immediate post-hydration unmounts without changing public exports.

Keep legacy Source publication records stable without retaining borrowed canvases between callbacks. The canvas accessor is backed only by the active synchronous frame loan, restored or cleared in `finally` even when publication throws or reenters teardown.

Use the public Tres reactive initialization ref and remove the obsolete Tres 5.0 readiness adapter. The supported Tres `^5.10.1` range includes the [custom-root unmount fix](https://github.com/Tresjs/tres/commit/a516f30ea6efbbcf13599fb5e4bd68a7036a59aa), which prevents teardown from mounting an empty Vue root and starting fresh devtools RAF loops after the native renderer retires.

Wait for Tres's public active camera before mounting classic scene children. Default rendering only notifies Tres, while Source loans require a selected SDK render, and owned setup failures reach the Canvas lifecycle.
