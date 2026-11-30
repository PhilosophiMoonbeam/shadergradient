---
'@shadergradient/three': patch
---

Preserve the rendered scene's alpha through modern grain instead of inferring opacity from nonzero RGB channels. Keep canonical RGB grain math while retaining opaque black coverage and physical glass transmittance across all modern adapters; legacy Halftone shaders are unchanged.

Keep fixed-time grain and Cosmic patterns aligned with the qualified modern rendering reference across hardware and software backends.
