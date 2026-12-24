// Generated from runtime/alpha3/compat/llm-deepseek-account/src/index.ts; edit the TypeScript source.
import { registerDeepSeekProvider } from 'dsh-nexttavern-native-llm-deepseek';
import { ACCOUNT_QUOTA_EXCEEDED_CODE, APP_IDENTITY, LlmError, QUOTA_EXCEEDED_CODE } from 'dsh-nexttavern-native-llm';
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment';
import { catalogModelInfo, createModelListingCache, refuseListedModel, resolveAdapterOptions, resolveListedCatalog, } from '@deepseek-ai/dsh-llm-deepseek';
import { cancelAccountTasks, installAccountTaskCancellation } from './account-tasks.js';
import { Config, plainAccountOptions, resolveAccountOptions } from './config.js';
export { Config } from './config.js';
export const name = 'llm-deepseek-account';
export const inject = ['llm', 'deepseekAuth'];
const PROVIDER = 'deepseek-account';
/** Console tag of listing diagnostics; product profiles mount no console exporter for `ctx.logger`. */
const LOG_TAG = '[llm-deepseek-account]';
export function apply(ctx, config) {
    const environment = launchEnvironmentOf(ctx);
    const settings = () => resolveAccountOptions(plainAccountOptions(config), environment);
    settings();
    // Every other DeepSeek consumer billed by the account sends the sign-in to this route's deployment.
    ctx.effect(() => ctx.deepseekAuth.connect('account', PROVIDER, () => ({ baseURL: settings().protocol.baseURL })), 'llm-deepseek-account: account deployment');
    const supported = resolveAdapterOptions({}).models;
    /**
     * The account sign-in `ctx.deepseekAuth` releases for one destination under the deployment at `baseURL`; absent
     * without an allowed signed-in account or without the account service.
     */
    const requestCredential = (baseURL, endpoint) => ctx.deepseekAuth.authorize({
        consumer: name, accepts: ['account'], billing: 'account', destination: { url: endpoint }, connections: { account: { baseURL } },
    });
    /** The failure of a request whose account signed out before it finished: the code a request made after the sign-out fails with. */
    const signedOutMidRequest = (cause) => new LlmError('The DeepSeek account signed out before this request finished. Sign in to DeepSeek to use the account provider.', 'ACCOUNT_SIGN_IN_REQUIRED', { cause });
    const resolveAuth = async (connection, endpoint) => {
        const credential = await requestCredential(connection.baseURL, endpoint);
        if (credential === undefined)
            return undefined;
        return {
            ...credential,
            onRequestError: async (error) => {
                try {
                    // A sign-out ends the requests that carry its token, so it is the failure of any request that fails after it.
                    if (credential.revoked?.aborted === true)
                        return signedOutMidRequest(error);
                    if (!(error instanceof LlmError))
                        return error;
                    if (error.code === QUOTA_EXCEEDED_CODE) {
                        return new LlmError(error.message, ACCOUNT_QUOTA_EXCEEDED_CODE, { ...error.failure, cause: error });
                    }
                    if (error.failure.status !== 401)
                        return error;
                    const rejected = new LlmError(error.message, 'ACCOUNT_TOKEN_INVALID', { ...error.failure, cause: error });
                    await credential.reject?.();
                    return rejected;
                }
                finally {
                    // A request can outlive this plugin and the sign-out listener it mounts. Once the credential it carried is
                    // signed out, by the user or by the rejection above, the request ends this route's tasks itself.
                    if (credential.revoked?.aborted === true)
                        cancelAccountTasks(ctx, PROVIDER);
                }
            },
        };
    };
    const missingCredential = () => new LlmError('Sign in to DeepSeek to use the account provider. The request destination must allow account authentication.', 'ACCOUNT_SIGN_IN_REQUIRED');
    const catalog = createModelListingCache(ctx, name, PROVIDER, {
        settings: () => settings().catalog,
        credential: url => requestCredential(settings().protocol.baseURL, url),
    });
    let loggedListing;
    /** Resolve the catalog, reporting each listing's hidden entries and dropped badges once. */
    const connectionOf = (view) => {
        const resolved = settings();
        const result = resolveListedCatalog({
            listing: view.listing?.entries,
            supported,
            overrides: resolved.modelOverrides,
            routeMaxTokens: resolved.protocol.maxTokens,
            clientVersion: APP_IDENTITY.version,
        });
        if (view.listing !== loggedListing) {
            loggedListing = view.listing;
            for (const problem of result.problems)
                console.warn(LOG_TAG, problem);
        }
        return { ...resolved.protocol, models: result.resolution, catalog: result };
    };
    const entry = { provider: PROVIDER, displayName: 'DeepSeek Account', settingsNs: ctx.fiber.entry?.options.id ?? name, settingsPath: [] };
    const directory = ctx.llm.registerConfigurableProviders([entry]);
    let reportedError;
    /** Publish override diagnostics on the provider directory. */
    const discovered = (view) => {
        const connection = connectionOf(view);
        const error = connection.catalog.overrideErrors.length === 0 ? undefined : connection.catalog.overrideErrors.join('; ');
        if (error !== reportedError) {
            reportedError = error;
            directory.replace([error === undefined ? entry : { ...entry, error }]);
        }
        return connection;
    };
    registerDeepSeekProvider(ctx, PROVIDER, {
        providerName: 'DeepSeek Account',
        options: () => connectionOf(catalog.current()),
        connect: async (signal) => connectionOf(await catalog.view(settings().catalog, signal)),
        resolveAuth,
        missingCredential,
        admit: (connection, model) => { refuseListedModel(model, connection.catalog.refusals.get(model)); },
        discoverModels: async (provider) => {
            const view = await catalog.view(settings().catalog);
            if (!view.authenticated)
                return [];
            const { offered, badges } = discovered(view).catalog;
            return offered.map(model => catalogModelInfo(provider, model, badges.get(model.id)));
        },
    });
    installAccountTaskCancellation(ctx, PROVIDER);
}
