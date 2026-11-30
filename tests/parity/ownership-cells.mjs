// Shared by the Node fixture builder and Playwright test collection. Keep this
// module independent of the fixture builder's preparation dependencies.
/** @type {readonly {id:string, kind:'modern'|'classic', framework:'react'|'vue'|'svelte', consumerCollection:'frameworkConsumers'|'consumers'|'originalStarters', consumerId:string, port:number}[]} */
export const frameworkOwnershipCells = Object.freeze(
  [
    {
      id: 'modern-react',
      kind: 'modern',
      framework: 'react',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'modern-react',
      port: 5290,
    },
    {
      id: 'modern-vue',
      kind: 'modern',
      framework: 'vue',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'modern-vue',
      port: 5291,
    },
    {
      id: 'modern-svelte',
      kind: 'modern',
      framework: 'svelte',
      consumerCollection: 'consumers',
      consumerId: 'plain-current',
      port: 5292,
    },
    {
      id: 'classic-react',
      kind: 'classic',
      framework: 'react',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'legacy-react',
      port: 5293,
    },
    {
      id: 'classic-vue',
      kind: 'classic',
      framework: 'vue',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'legacy-vue',
      port: 5294,
    },
    {
      id: 'classic-svelte',
      kind: 'classic',
      framework: 'svelte',
      consumerCollection: 'originalStarters',
      consumerId: 'original-svelte',
      port: 5295,
    },
  ].map(Object.freeze)
)
