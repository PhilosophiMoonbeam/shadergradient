---
'@shadergradient/vue': minor
---

Adopt the current Vue 3.5.45 / Tres 5.10.1 / VueUse 15 ecosystem, require Node.js 22+, and select Vue 3.5.22 as the lower supported consumer. Use Tres's public native WebGPU entry for modern components so native Three node-material children are registered; keep the classic SDK runtime/declaration graph separate and preserve its rendering API. Document TypeScript 6 with the ESNext.Temporal standard library for strict VueUse 15 declaration checks. Qualify the complete native consumer declaration graph instead of treating earlier minimal SDK probes as full ecosystem acceptance. Preserve old failure evidence without declaration suppressions or dependency patches.

Preserve emitted ESM module boundaries so minimal handle/preset imports do not retain Tres's native renderer registration or Three runtime. Keep the shared Vue source factory's existing `markRaw` identity and extensibility semantics while isolating it from native components.
