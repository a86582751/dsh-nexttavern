/** API-key authentication and discovery for the official DeepSeek route. */
import type { Context } from '@deepseek-ai/cordis'
import { assertUsableApiKey, LlmError } from 'dsh-nexttavern-native-llm'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import { credentialRef, type CredentialRef } from '@deepseek-ai/dsh-credentials'
import {
  registerDeepSeekProvider, catalogModelInfo, type DeepSeekConnectionOptions,
} from 'dsh-nexttavern-native-llm-deepseek'
import { plainOptions, resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek'
import { Config } from '@deepseek-ai/dsh-llm-deepseek-api-key'
import type { Options, ResolvedDeepSeekOptions } from '@deepseek-ai/dsh-llm-deepseek-api-key'

// Harness 0.3 keeps the API-key wrapper private to its own provider and exports
// the Messages sharing surface from @deepseek-ai/dsh-llm-deepseek instead. The
// protocol resolution below is that shared surface; the credential reference
// stays this provider's own field, read from the live configuration.
export { Config, plainOptions, resolveAdapterOptions }
export type { Options, ResolvedDeepSeekOptions } from '@deepseek-ai/dsh-llm-deepseek-api-key'
export const name = 'llm-deepseek-api-key'
export const inject = ['llm']

const PROVIDER = 'deepseek-official'

export function apply(ctx: Context, config: Config): void {
  const options = (): DeepSeekConnectionOptions => resolveAdapterOptions(plainOptions(config), launchEnvironmentOf(ctx))
  options()
  const resolveApiKey = async (ref: CredentialRef): Promise<string> => {
    const credentials = ctx.get('credentials')
    if (credentials !== undefined) {
      const hit = await credentials.resolve(ref)
      if (hit !== undefined) return assertUsableApiKey(hit.value, 'llm-deepseek', ref)
    } else {
      const ambient = launchEnvironmentOf(ctx).get(ref)
      if (ambient !== undefined && ambient.value.length > 0) return assertUsableApiKey(ambient.value, 'llm-deepseek', ref)
    }
    throw new LlmError(
      `llm-deepseek: no API key for provider route "${PROVIDER}"; store ${ref} through the credentials`
      + ` service (the web Models page writes it), or export ${ref} in the launching environment`,
      'MISSING_CREDENTIAL',
    )
  }
  ctx.llm.registerConfigurableProviders([
    { provider: PROVIDER, displayName: 'DeepSeek', settingsNs: ctx.fiber.entry?.options.id ?? name, settingsPath: [] },
  ])
  registerDeepSeekProvider(ctx, PROVIDER, {
    options, providerName: 'DeepSeek',
    resolveAuth: async () => ({ headers: { 'x-api-key': await resolveApiKey(credentialRef(String(config.apiKeyEnv.get()))) } }),
    discoverModels: (provider) => {
      const connection = options()
      return Promise.resolve(connection.models.map(model => catalogModelInfo(provider, model)))
    },
  })
}
