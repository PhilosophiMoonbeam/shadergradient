---
'@shadergradient/svelte': patch
---

Keep native shader-deformed meshes visible when GPU vertex displacement extends beyond the undeformed Three geometry bounds. Disable CPU frustum rejection for the owned gradient mesh, matching the React and Vue modern adapters; preserve mesh/material identity, renderer ownership, and host camera, environment and controls on common and external classic renderers.
