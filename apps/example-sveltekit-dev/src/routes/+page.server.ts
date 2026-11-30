import { resolveGradientSettings } from '@shadergradient/core'
import type { GradientSettingsInput } from '@shadergradient/svelte'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = ({ url }) => {
  // Each request returns its own serializable settings. Nothing is retained on the server.
  const requestLabel = url.searchParams.get('request') ?? 'native-kit'
  const color1 = resolveGradientSettings({
    control: 'query',
    urlString: url.search,
  }).color1
  const initialSettings: GradientSettingsInput = {
    color1,
    control: 'query',
    urlString: url.search,
  }
  return { requestLabel, initialSettings, requestQuery: url.search }
}
