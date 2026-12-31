// Generated from runtime/alpha3/compat/presets/src/tool-registry.ts; edit the TypeScript source.
import { scopeOf, scopeTarget } from '@deepseek-ai/dsh-scope';
import { RUN_CODE_NAME, ToolArgsError, validateJsonSchemaValue } from '@deepseek-ai/dsh-tools';
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline';
import { PtcToolRegistry } from '@deepseek-ai/dsh-tool-registry-ptc';
/** The included source resolves shadowing, restrictions and removals each
 * time. Keep each original identity unless the task actually narrows it. */
function projected(ctx, source) {
    const variants = new WeakMap();
    function projection(scope) {
        const select = scope && ctx.bail(scopeTarget(ctx.tools, scope), 'nexttavern/project-step-tools', scope);
        if (!select)
            return;
        return (tool) => {
            const entry = select(tool);
            if (!entry || 'execute' in entry)
                return entry;
            // Direct and PTC steps check exact identity again at dispatch. A new
            // registration or a different claim must not reuse the old identity.
            let cache = variants.get(tool);
            if (!cache) {
                cache = new WeakMap();
                variants.set(tool, cache);
            }
            let variant = cache.get(entry);
            if (!variant) {
                variant = { ...tool, ...entry, async execute(args, exec) {
                        const violations = validateJsonSchemaValue(entry.parameters, args, '');
                        if (violations.length)
                            throw new ToolArgsError(violations);
                        return tool.execute(args, exec);
                    } };
                cache.set(entry, variant);
            }
            return variant;
        };
    }
    return {
        get(name, scope) {
            const tool = source.get(name, scope);
            if (!tool)
                return;
            const select = projection(scope);
            return select ? select(tool) : tool;
        },
        getAll(scope) {
            const tools = source.getAll(scope);
            const select = projection(scope);
            if (!select)
                return tools;
            const visible = [];
            for (const tool of tools) {
                const entry = select(tool);
                if (entry)
                    visible.push(entry);
            }
            return visible;
        },
    };
}
export const name = 'nexttavern-tool-registry';
export const inject = ['tools', 'systemPrompt'];
export function apply(ctx, config = {}) {
    const scope = scopeOf(ctx);
    if (!scope)
        throw Error('NextTavern tool registry requires a preset scope');
    // Capture the inherited transport before selecting this scope's root.
    // A root cannot read ctx.tools inside its own lookup or inclusion.
    const mode = config.mode ?? (ctx.tools.get(RUN_CODE_NAME, scope) ? 'ptc' : 'native');
    if (mode === 'ptc') {
        class RoleplayPrograms extends PtcToolRegistry {
            include(source) { return super.include(projected(ctx, source)); }
        }
        new RoleplayPrograms(ctx, { name: RUN_CODE_NAME, host: 'bound', ...config.ptc ? { config: config.ptc } : {} }).mountRoot();
    }
    else {
        class RoleplayNative extends NativeToolRegistry {
            include(source) { return super.include(projected(ctx, source)); }
        }
        ctx.tools.setRoot(new RoleplayNative());
    }
}
