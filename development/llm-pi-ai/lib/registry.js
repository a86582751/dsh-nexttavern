// Generated from runtime/alpha3/compat/llm-pi-ai/src/registry.ts; edit the TypeScript source.
/**
 * The provider routes that plugin rows add to one pi-ai adapter, beside the routes of the adapter row's own
 * `providers` dict.
 *
 * Several rows may name one route, and the dict may name it too, which is how a later composition layer
 * replaces a provider that an earlier layer configures. The declaration that comes last in the composed entry
 * list is in effect, and the dict takes the position of the adapter's row; the other declarations stay
 * registered and take over when that one is withdrawn.
 *
 * @module dsh-llm-pi-ai/registry
 */
import { Service } from '@deepseek-ai/cordis';
import { resolveProfiles } from './config.js';
// Cordis publishes FiberState only as an ambient const enum.
const ACTIVE = 2;
/** Position of a plugin's row in the composed entry list: its index in each enclosing list, outermost first. */
function position(caller) {
    const path = [];
    for (let entry = caller.fiber.entry; entry !== undefined; entry = entry.parent.ctx.fiber.entry) {
        const { id } = entry.options;
        path.unshift(entry.parent.data.findIndex(options => options.id === id));
    }
    return path;
}
/** Order two positions as their rows appear in the composed entry list; a plugin outside any list comes first. */
function comparePositions(left, right) {
    for (let index = 0; index < left.length && index < right.length; index++) {
        if (left[index] !== right[index])
            return left[index] - right[index];
    }
    return left.length - right.length;
}
function sameRoutes(left, right) {
    const others = [...right];
    return left.size === right.size && [...left].every(([provider, route], index) => others[index]?.[0] === provider && others[index][1] === route);
}
/**
 * Lay an adapter row's own dict between the rows that precede that row and the rows that follow it.
 * @param own - resolved profiles of the adapter row's dict.
 * @param rows - routes of the registered rows.
 * @returns the profile in effect for each route, and the entry id of the row that serves a route; a route that
 * the dict serves, or a plugin mounted outside a Loader entry, has no row.
 */
export function routesInEffect(own, rows) {
    const profiles = new Map();
    const ids = new Map();
    const lay = (provider, profile, row) => {
        profiles.set(provider, profile);
        if (row === undefined)
            ids.delete(provider);
        else
            ids.set(provider, row);
    };
    for (const [provider, route] of rows.before)
        lay(provider, route.profile, route.row);
    for (const [provider, profile] of own)
        lay(provider, profile, undefined);
    for (const [provider, route] of rows.after)
        lay(provider, route.profile, route.row);
    return { profiles, rows: ids };
}
function resolve(provider, profile) {
    return resolveProfiles({ [provider]: structuredClone(profile) }, 'deferred').get(provider);
}
/** Keeps every provider registration and publishes, per route, the row in effect on each side of its owner's row. */
export class PiAiProviderRegistry extends Service {
    owner;
    publish;
    registrations = new Set();
    sequence = 0;
    published = { before: new Map(), after: new Map() };
    /**
     * @param owner - the adapter plugin's context, which owns the service.
     * @param publish - applies the routes of the rows in effect to the adapter's routes and directory; called
     * only when they changed. A throw rejects the change that produced them and must leave the previously
     * published routes applied.
     */
    constructor(owner, publish) {
        super(owner, 'piAiProviders');
        this.owner = owner;
        this.publish = publish;
        // A reconciled profile patch can move rows without restarting them, which changes the row in effect.
        owner.on('app-boot/config-reload', () => {
            try {
                this.commit();
            }
            catch (error) {
                owner.logger.error('llm-pi-ai: the provider rows in effect after a configuration reload could not be applied');
                owner.logger.error(error);
            }
        });
    }
    register(provider, profile) {
        const caller = this.ctx;
        const row = caller.fiber.entry?.options.id;
        const routeOf = (next) => ({ profile: resolve(provider, next), ...row === undefined ? {} : { row } });
        let registration;
        const dispose = caller.effect(function* () {
            const added = { provider, route: routeOf(profile), caller, sequence: this.sequence++ };
            this.registrations.add(added);
            try {
                this.commit();
            }
            catch (error) {
                this.registrations.delete(added);
                throw error;
            }
            registration = added;
            yield () => {
                registration = undefined;
                this.registrations.delete(added);
                // A stopping adapter releases its routes itself.
                if (this.owner.fiber.state === ACTIVE)
                    this.commit();
            };
        }.bind(this), 'piAiProviders.register()');
        const handle = (() => void dispose());
        handle.replace = (next) => {
            if (registration === undefined)
                throw new Error('llm-pi-ai: a withdrawn provider registration cannot replace its profile');
            const current = registration;
            const previous = current.route;
            current.route = routeOf(next);
            try {
                this.commit();
            }
            catch (error) {
                current.route = previous;
                throw error;
            }
        };
        return handle;
    }
    /**
     * Publish the routes of the rows in effect when a change to the registrations, or to the places of their rows,
     * changed them; the caller undoes a registration change whose publication throws.
     */
    commit() {
        const owner = position(this.owner);
        const ordered = [...this.registrations]
            .map(registration => ({ registration, position: position(registration.caller) }))
            .sort((left, right) => comparePositions(left.position, right.position) || left.registration.sequence - right.registration.sequence);
        const before = new Map();
        const after = new Map();
        for (const { registration, position: place } of ordered) {
            const side = comparePositions(place, owner) < 0 ? before : after;
            // The later declaration of a route takes the earlier one's place in the order as well as its profile.
            side.delete(registration.provider);
            side.set(registration.provider, registration.route);
        }
        if (sameRoutes(before, this.published.before) && sameRoutes(after, this.published.after))
            return;
        const previous = this.published;
        this.published = { before, after };
        try {
            this.publish(this.published);
        }
        catch (error) {
            this.published = previous;
            throw error;
        }
    }
}
