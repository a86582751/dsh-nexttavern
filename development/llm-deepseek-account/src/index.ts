/** Account-token authentication and discovery for the DeepSeek account route. */
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type { Context } from '@deepseek-ai/cordis'
import { isVolatile } from '@deepseek-ai/cosmokit'
import { ACCOUNT_QUOTA_EXCEEDED_CODE, LlmError, QUOTA_EXCEEDED_CODE } from 'dsh-nexttavern-native-llm'
import type {} from '@deepseek-ai/dsh-deepseek-account'
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import { resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek'
import {
  registerDeepSeekProvider, catalogModelInfo, type DeepSeekConnectionOptions,
} from 'dsh-nexttavern-native-llm-deepseek'
import type { DeepSeekRequestAuth } from 'dsh-nexttavern-native-llm-deepseek'

import { Config } from '@deepseek-ai/dsh-llm-deepseek-account'
export { Config } from '@deepseek-ai/dsh-llm-deepseek-account'
export const name = 'llm-deepseek-account'
export const inject = ['llm']

const PROVIDER = 'deepseek-account'

/**
 * Read the current value behind every reference of a validated configuration.
 * Harness 0.3 keeps its account wrapper private and exposes the shared Messages
 * resolution from @deepseek-ai/dsh-llm-deepseek, so this provider flattens its
 * own configuration and hands the protocol inputs to that shared surface. The
 * account route owns no model catalog of its own: discovery follows whatever
 * the resolved connection declares.
 */
function plainAccountOptions(config: Config): Record<string, unknown> {
  return Object.fromEntries(Object.entries(config).map(([key, value]) => [key, isVolatile(value) ? value.get() : value]))
}

export function apply(ctx: Context, config: Config): void {
  const environment = launchEnvironmentOf(ctx)
  const options = (): DeepSeekConnectionOptions => {
    const { modelsTimeoutMs: _timeout, modelsMaxAgeMs: _maxAge, ...protocol } = plainAccountOptions(config)
    return resolveAdapterOptions(protocol, environment)
  }
  options()
  const resolveAuth = async (connection: DeepSeekConnectionOptions): Promise<DeepSeekRequestAuth> => {
    const account = ctx.get('deepseekAccount')
    const token = await account?.resolveToken(connection.baseURL)
    if (token === undefined) throw new LlmError('Sign in to DeepSeek to use the account provider. The request destination must allow account authentication.', 'ACCOUNT_SIGN_IN_REQUIRED')
    return {
      headers: { 'x-dsh-auth-token': token },
      onRequestError: async (error) => {
        if (!(error instanceof LlmError)) return error
        if (error.code === QUOTA_EXCEEDED_CODE) {
          return new LlmError(error.message, ACCOUNT_QUOTA_EXCEEDED_CODE, { ...error.failure, cause: error })
        }
        if (error.failure.status !== 401) return error
        const rejected = new LlmError(error.message, 'ACCOUNT_TOKEN_INVALID', { ...error.failure, cause: error })
        try { await account?.rejectToken(token) }
        catch (_credentialRemovalFailed) { /* Storage failure cannot replace the inference failure. */ }
        return rejected
      },
    }
  }
  ctx.llm.registerConfigurableProviders([
    { provider: PROVIDER, displayName: 'DeepSeek Account', settingsNs: ctx.fiber.entry?.options.id ?? name, settingsPath: [] },
  ])
  registerDeepSeekProvider(ctx, PROVIDER, {
    options, resolveAuth, providerName: 'DeepSeek Account',
    discoverModels: async (provider) => {
      const connection = options()
      try { await resolveAuth(connection) }
      catch (error) {
        if (error instanceof LlmError && error.code === 'ACCOUNT_SIGN_IN_REQUIRED') return []
        throw error
      }
      return connection.models.map(model => catalogModelInfo(provider, model))
    },
  })
}
