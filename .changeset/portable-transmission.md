---
'@shadergradient/three': patch
'@shadergradient/react': minor
'@shadergradient/svelte': minor
'@shadergradient/vue': minor
---

Add opt-in `portableTransmission` for managed glass in modern owned Canvas and Source surfaces. Resolve matching opaque color and depth before normal Three.js glass transmission, keeping the final canvas and optional grain at the requested size. Legacy and borrowed renderers are unchanged.
