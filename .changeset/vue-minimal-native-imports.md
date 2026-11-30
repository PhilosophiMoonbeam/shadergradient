---
'@shadergradient/vue': patch
---

Preserve tree-shaking annotations on side-effect-free native Vue component definitions so source-handle and preset-only imports do not retain the rendering implementation. Application bundlers own final minification.
