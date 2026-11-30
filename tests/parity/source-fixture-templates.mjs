// Preparation-only authored fixture reuse. Never import the executable native
// generator, evaluate SDK sources, or use source text as feature acceptance.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'

// TypeScript is an existing repository development dependency; it is used only
// by this preparation helper, never copied into a standalone consumer.
const require = createRequire(import.meta.url)
const ts = require('typescript')

export async function neutralSourceFixtureDTO() {
  const bytes = await readFile(new URL('./native-smoke.mjs', import.meta.url))
  if (bytes.length > 2 * 1024 * 1024)
    throw Error('Authored fixture exceeds extraction budget')
  const source = ts.createSourceFile(
    'native-smoke.mjs',
    bytes.toString('utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  )
  if (source.parseDiagnostics.length)
    throw Error('Authored fixture has parse diagnostics')
  const expected = new Map([
    ['modelSource', 0],
    ['createRuntime', 1],
    ['createSourceRuntime', 2],
    ['serverSource', 0],
  ])
  const declarations = new Map()
  for (const statement of source.statements) {
    if (
      !ts.isFunctionDeclaration(statement) ||
      !expected.has(statement.name?.text)
    )
      continue
    const name = statement.name.text
    if (
      declarations.has(name) ||
      !statement.body ||
      statement.parameters.length !== expected.get(name) ||
      statement.asteriskToken ||
      statement.modifiers?.length
    )
      throw Error('Unexpected authored fixture declaration shape: ' + name)
    declarations.set(name, statement)
  }
  for (const name of expected.keys())
    if (!declarations.has(name))
      throw Error('Missing authored fixture declaration: ' + name)
  function rawTemplate(name) {
    const body = declarations.get(name).body
    const returned = body.statements[0]?.expression
    if (
      body.statements.length !== 1 ||
      !ts.isReturnStatement(body.statements[0]) ||
      !returned ||
      !ts.isTaggedTemplateExpression(returned) ||
      !ts.isPropertyAccessExpression(returned.tag) ||
      returned.tag.expression.getText(source) !== 'String' ||
      returned.tag.name.text !== 'raw' ||
      !ts.isNoSubstitutionTemplateLiteral(returned.template)
    )
      throw Error('Expected single String.raw fixture template: ' + name)
    // AST-selected literal delimiters only; preserve raw escapes exactly.
    return returned.template.getText(source).slice(1, -1)
  }
  return {
    nativeGeneratorSha256: createHash('sha256').update(bytes).digest('hex'),
    model: rawTemplate('modelSource'),
    runtime: declarations.get('createRuntime').getText(source),
    sourceRuntime: declarations.get('createSourceRuntime').getText(source),
    server: rawTemplate('serverSource'),
  }
}

// Run only inside a public subscribeFrames callback. No canvas or frame escapes.
export function copySourceLoan(frame, token, canvas, renderer) {
  if (!canvas?.width || !canvas?.height)
    throw Error('Live View raster required')
  const reference = document.createElement('canvas')
  reference.width = canvas.width
  reference.height = canvas.height
  const context = reference.getContext('2d')
  if (!context) throw Error('Real reference Canvas2D is unavailable')
  const sourceAspect = frame.width / frame.height
  const targetAspect = canvas.width / canvas.height
  const width =
    sourceAspect > targetAspect ? frame.height * targetAspect : frame.width
  const height =
    sourceAspect > targetAspect ? frame.height : frame.width / targetAspect
  context.drawImage(
    frame.canvas,
    (frame.width - width) / 2,
    (frame.height - height) / 2,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height
  )
  const expected = context.getImageData(0, 0, canvas.width, canvas.height).data
  const actual = canvas
    .getContext('2d')
    .getImageData(0, 0, canvas.width, canvas.height).data
  let changedChannels = 0,
    maximum = 0,
    nonzeroAlpha = 0
  for (let offset = 0; offset < expected.length; offset++) {
    const delta = Math.abs(expected[offset] - actual[offset])
    if (delta) changedChannels++
    maximum = Math.max(maximum, delta)
    if (offset % 4 === 3 && actual[offset]) nonzeroAlpha++
  }
  return {
    generation: token.generation,
    sequence: frame.sequence,
    width: frame.width,
    height: frame.height,
    synchronous: true,
    renderer,
    changedChannels,
    maximum,
    nonzeroAlpha,
    originalReferencePNG: reference.toDataURL('image/png'),
    originalViewPNG: canvas.toDataURL('image/png'),
  }
}
