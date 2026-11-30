# @shadergradient/react

The root entry preserves the legacy renderer. The additive
`@shadergradient/react/webgpu` entry uses the shared Three 0.186.1 engine and
native React Three Fiber children, with WebGPU-first rendering and common-WebGL2
fallback.

For managed glass with real opaque scene geometry, opt in with
`<ShaderGradientCanvas portableTransmission>` or the Source's
`canvas={{ portableTransmission: true }}`. See the
[Three package's portable transmission limits](https://www.npmjs.com/package/@shadergradient/three#opt-in-to-portable-transmission).
Legacy and borrowed renderers are unchanged.

## React and Fiber compatibility

Pair React and React DOM with the same major, and use matching React type
packages:

| Entry            | React / React DOM       | React Three Fiber     |
| ---------------- | ----------------------- | --------------------- |
| Legacy root      | 18.2+ within React 18   | 8.x                   |
| Modern `/webgpu` | 18.3.1 within React 18  | 8.18.0 within Fiber 8 |
| Either entry     | 19.0.0+ within React 19 | 9.0.4+ within Fiber 9 |

The package-wide Fiber peer is `^8.0.0 || ^9.0.4`. Package subpaths cannot declare
independent peers: the broad React 18/Fiber 8 legacy combination remains
available, while modern consumers additionally need the selected engine and
Fiber 8.18.0 or the React 19/Fiber 9 combination above. Modern consumers use
`three@0.186.1`, `@types/three@0.186.0`, and `@shadergradient/three`.
React 19.0.0 and its 19.0.0 type packages do not need an upgrade for this fix.

Fiber 9.0.0–9.0.2 declarations reference the global `JSX` namespace removed by
[React 19](https://react.dev/blog/2024/04/25/react-19-upgrade-guide#the-jsx-namespace-in-typescript).
[Fiber 9.0.3](https://github.com/pmndrs/react-three-fiber/releases/tag/v9.0.3)
removes that reference, but still merges Three's `audio`, `source`, `line`, and
`path` with conflicting DOM intrinsics.
[Fiber 9.0.4](https://github.com/pmndrs/react-three-fiber/releases/tag/v9.0.4)
is the first release with both corrections; its
[published declarations](https://unpkg.com/@react-three/fiber@9.0.4/dist/declarations/src/three-types.d.ts)
omit those DOM keys and expose their Three counterparts with `three*` prefixes.
Use that upstream patch rather than adding a global JSX shim or enabling
`skipLibCheck`. The SDK does not add a JSX namespace augmentation.

The lower React 19 consumer selection is React/React DOM 19.0.0, their 19.0.0
types, and Fiber 9.0.4. The current selection remains React/React DOM 19.2.0 and
Fiber 9.8.2; selecting the lower patch is not a blanket ecosystem upgrade.
