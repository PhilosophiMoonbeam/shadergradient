---
'@shadergradient/vue': patch
---

Preserve transparent clearing in the owned modern Vue Canvas and nested Sources instead of inheriting Tres's opaque black clear. Glass transmission now matches the shared renderer defaults used by the other native adapters. Classic entry clearing and borrowed hosts are unchanged.
