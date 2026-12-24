/** Roleplay scopes project their registrations before the root declares direct
 * tools or renders the PTC SDK. The host owns step identity and dispatch. */
import type {Context} from '@deepseek-ai/cordis'
import {scopeOf, scopeTarget, type ScopeKey, type Scoped} from '@deepseek-ai/dsh-scope'
import {RUN_CODE_NAME, ToolArgsError, validateJsonSchemaValue, type ObjectJsonSchema, type ToolDefinition, type ToolRegistry} from '@deepseek-ai/dsh-tools'
import {NativeToolRegistry} from '@deepseek-ai/dsh-tools/pipeline'
import {PtcToolRegistry, type Config as PtcConfig} from '@deepseek-ai/dsh-tool-registry-ptc'

type Source = Pick<ToolRegistry,'get'|'getAll'>
type Variant = {description:string;parameters:ObjectJsonSchema & ToolDefinition['parameters']}
type Projection = (tool:ToolDefinition)=>ToolDefinition|Variant|undefined
declare module '@deepseek-ai/cordis' {
  interface Events {
    'nexttavern/project-step-tools'(this:Scoped<Context['tools']>,scope:ScopeKey):Projection|undefined
  }
}

/** The included source resolves shadowing, restrictions and removals each
 * time. Keep each original identity unless the task actually narrows it. */
function projected(ctx:Context, source:Source):Source {
  const variants=new WeakMap<ToolDefinition,WeakMap<Variant,ToolDefinition>>()
  function projection(scope?:ScopeKey) {
    const select=scope && ctx.bail(scopeTarget(ctx.tools,scope),'nexttavern/project-step-tools',scope)
    if(!select)return
    return (tool:ToolDefinition)=>{
      const entry=select(tool)
      if(!entry||'execute' in entry)return entry
      // Direct and PTC steps check exact identity again at dispatch. A new
      // registration or a different claim must not reuse the old identity.
      let cache=variants.get(tool)
      if(!cache){
        cache=new WeakMap()
        variants.set(tool,cache)
      }
      let variant=cache.get(entry)
      if(!variant){
        variant={...tool,...entry,async execute(args,exec){
          const violations=validateJsonSchemaValue(entry.parameters,args,'')
          if(violations.length)throw new ToolArgsError(violations)
          return tool.execute(args,exec)
        }}
        cache.set(entry,variant)
      }
      return variant
    }
  }
  return {
    get(name,scope) {
      const tool=source.get(name,scope)
      if(!tool)return
      const select=projection(scope)
      return select?select(tool):tool
    },
    getAll(scope) {
      const tools=source.getAll(scope)
      const select=projection(scope)
      if(!select)return tools
      const visible:ToolDefinition[]=[]
      for(const tool of tools) {
        const entry=select(tool)
        if(entry)visible.push(entry)
      }
      return visible
    },
  }
}

export const name='nexttavern-tool-registry'
export const inject=['tools','systemPrompt']
export interface Config {
  mode?:'native'|'ptc'
  ptc?:Partial<PtcConfig>
}

export function apply(ctx:Context,config:Config={}) {
  const scope=scopeOf(ctx)
  if(!scope)throw Error('NextTavern tool registry requires a preset scope')
  // Capture the inherited transport before selecting this scope's root.
  // A root cannot read ctx.tools inside its own lookup or inclusion.
  const mode=config.mode??(ctx.tools.get(RUN_CODE_NAME,scope)?'ptc':'native')
  if(mode==='ptc') {
    class RoleplayPrograms extends PtcToolRegistry {
      override include(source:Source){return super.include(projected(ctx,source))}
    }
    new RoleplayPrograms(ctx,{name:RUN_CODE_NAME,host:'bound',...config.ptc?{config:config.ptc}:{}}).mountRoot()
  } else {
    class RoleplayNative extends NativeToolRegistry {
      override include(source:Source){return super.include(projected(ctx,source))}
    }
    ctx.tools.setRoot(new RoleplayNative())
  }
}
