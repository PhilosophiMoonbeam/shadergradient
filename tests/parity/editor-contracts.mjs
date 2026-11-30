import { qualifyFramerEditorContracts } from './editor-framer.mjs'
import { qualifyFigmaEditorContracts } from './editor-figma.mjs'
import { qualifyFramerBundle } from './editor-framer-bundle.mjs'
import { qualifyEditorFailureAccounting } from './editor-failure-accounting.mjs'

/** Local product boundaries only. Authorized editor mutations are reported separately. */
export async function qualifyEditorContracts(page, options = {}) {
  if (options.kind === 'framer')
    return qualifyFramerEditorContracts(page, options)
  if (options.kind === 'figma')
    return qualifyFigmaEditorContracts(page, options)
  if (options.kind === 'framer-bundle')
    return qualifyFramerBundle(page, options)
  if (options.kind === 'failure-accounting')
    return qualifyEditorFailureAccounting(page, options)
  throw new TypeError(
    'Editor qualification requires kind: framer, figma, framer-bundle or failure-accounting'
  )
}

/** The CLI VM has no module loader: embed the same real qualifiers, not replacement implementations. */
export function editorContractQualifierSource() {
  return `async (page, options) => {
const qualifyFramerEditorContracts = (${qualifyFramerEditorContracts.toString()});
const qualifyFigmaEditorContracts = (${qualifyFigmaEditorContracts.toString()});
const qualifyFramerBundle = (${qualifyFramerBundle.toString()});
const qualifyEditorFailureAccounting = (${qualifyEditorFailureAccounting.toString()});
return (${qualifyEditorContracts.toString()})(page, options);
}`
}
