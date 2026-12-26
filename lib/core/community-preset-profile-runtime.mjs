// Generated from runtime/alpha3/src/core/community-preset-profile-runtime.mts; edit the TypeScript source.
import { posix } from 'node:path';
import { TEMPLATE_LIMITS_V1 as limits } from './tavern-template-data.mjs';
/** One fresh realm and one budget per command. Only explicit configuration
 * modules have a loader. A condition can read its detached chat via a getter. */
function withProfileRealm(quickjs, input, evaluate, modules) {
    const runtime = quickjs.newRuntime();
    runtime.setMemoryLimit(limits.vmMemoryBytes);
    runtime.setMaxStackSize(limits.vmStackBytes);
    const deadline = performance.now() + limits.vmDeadlineMs;
    runtime.setInterruptHandler(() => performance.now() >= deadline);
    if (modules)
        runtime.setModuleLoader(name => {
            const source = Object.hasOwn(modules, name) ? modules[name] : undefined;
            if (source === undefined)
                throw Error('COMMUNITY_PROFILE_IMPORT_UNAVAILABLE');
            return source;
        }, (base, name) => name.startsWith('.') ? posix.normalize(posix.join(posix.dirname(base), name)) : name);
    const context = runtime.newContext();
    const checked = (result) => {
        if (result.error) {
            const error = context.dump(result.error);
            result.error.dispose();
            throw Error('COMMUNITY_PROFILE_MODULE_FAILED', { cause: error });
        }
        return result.value;
    };
    let jobs = 0;
    const settle = (handle) => {
        while (runtime.hasPendingJob()) {
            if (++jobs > limits.promiseJobs)
                throw Error('COMMUNITY_PROFILE_MODULE_JOB_LIMIT');
            const job = runtime.executePendingJobs(1);
            if (job.error) {
                job.dispose();
                throw Error('COMMUNITY_PROFILE_MODULE_FAILED');
            }
            job.dispose();
        }
        if (performance.now() >= deadline)
            throw Error('TEMPLATE_VM_TIMEOUT');
        const state = context.getPromiseState(handle);
        if (state.type === 'pending')
            throw Error('COMMUNITY_PROFILE_MODULE_UNSETTLED');
        if (state.type === 'rejected') {
            const error = context.dump(state.error);
            state.error.dispose();
            throw Error('COMMUNITY_PROFILE_MODULE_FAILED', { cause: error });
        }
        try {
            if (context.eq(state.value, context.true))
                return true;
            if (context.eq(state.value, context.false))
                return false;
        }
        finally {
            if (!state.notAPromise)
                state.value.dispose();
        }
    };
    try {
        const setup = checked(context.evalCode(`(() => {
      const OriginalDate=Date,clock=${JSON.stringify(input.clockEpochMs)};
      function FixedDate(...args) {
        if(!new.target)return new OriginalDate(clock).toString();
        return Reflect.construct(OriginalDate,args.length?args:[clock],new.target);
      }
      FixedDate.prototype=OriginalDate.prototype;
      Object.defineProperty(OriginalDate.prototype,'constructor',{value:FixedDate});
      FixedDate.parse=OriginalDate.parse;FixedDate.UTC=OriginalDate.UTC;
      FixedDate.now=()=>clock;
      globalThis.Date=FixedDate;
      let seed=2166136261;
      for(const char of ${JSON.stringify(input.randomSeed)})seed=Math.imul(seed^char.charCodeAt(0),16777619)>>>0;
      Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
    })();`, 'profile-basis.js'));
        setup.dispose();
        return evaluate({ context, checked, settle });
    }
    finally {
        context.dispose();
        runtime.dispose();
    }
}
export function evaluateCommunityProfileModuleV1(quickjs, input) {
    return withProfileRealm(quickjs, input, ({ context, checked, settle }) => {
        const execution = checked(context.evalCode(`import configuration from ${JSON.stringify(input.entry)};
      const predicates=[];
      const answers=JSON.parse(${JSON.stringify(JSON.stringify(input.answers ?? null))});
      const materialize=answers===null;
      function data(value,key) {
        if(typeof value==='function') {
          if(key!=='when')throw Error('COMMUNITY_PROFILE_CONFIGURATION_INVALID');
          const index=predicates.push(value)-1;
          return materialize?{schemaVersion:1,kind:'module-predicate',index}:undefined;
        }
        if(Array.isArray(value)) {
          const result=materialize?new Array(value.length):undefined;
          value.forEach((item,index)=>{const resolved=data(item);if(result)result[index]=resolved;});
          return result;
        }
        if(value&&typeof value==='object') {
          const result=materialize?Object.create(null):undefined;
          for(const [name,item] of Object.entries(value)) {
            const resolved=data(item,name);
            if(result)result[name]=resolved;
          }
          return result;
        }
        return value;
      }
      const resolved=data(await configuration);
      const results=answers===null?[]:await Promise.all(predicates.map(async predicate=>{
        const result=await predicate(answers);
        if(typeof result!=='boolean')throw Error('COMMUNITY_PROFILE_PREDICATE_INVALID');
        return result;
      }));
      globalThis.__profileResult=JSON.stringify(materialize
        ?{configuration:resolved,predicates:results}:{predicates:results});
    `, 'nexttavern-profile-evaluation.mjs', { type: 'module' }));
        try {
            settle(execution);
        }
        finally {
            execution.dispose();
        }
        const result = context.getProp(context.global, '__profileResult');
        try {
            return JSON.parse(context.getString(result));
        }
        finally {
            result.dispose();
        }
    }, input.modules);
}
// The compiler and context factory below exist only inside QuickJS. Keep
// history as one wire value until a condition actually asks for its own copy.
const conditionRunner = String.raw `(() => {
  const parse=JSON.parse, compile=Function, silent=()=>{};
  let chatText,chatError;
  function loadChat(readChat) {
    // A failed capture belongs to this immutable history cut too.
    if(chatError)throw chatError;
    try {return parse(chatText??=readChat());}
    catch(error) {chatError=error;throw error;}
  }
  return async (wire,providerText,readChat,type)=>{
    const entry=parse(wire),provider=parse(providerText);
    let messages;
    try {
      const source=String(entry.spreset_condition_script??'').trim().replace(/;+\s*$/,'');
      const test=compile('console','"use strict"; return (\n'+source+'\n);')({
        log:silent,debug:silent,info:silent,warn:silent,error:silent
      });
      return await test({model:provider.model,source:provider.source,provider,type,entry,
        get chat(){return messages??=loadChat(readChat);}});
    } catch {return null;}
  };
})()`;
export function evaluateCommunityPresetConditionsV1(quickjs, input, readChat) {
    return withProfileRealm(quickjs, input, ({ context, checked, settle }) => {
        const decisions = Object.create(null), errors = [];
        const run = checked(context.evalCode(conditionRunner, 'preset-conditions.js'));
        const provider = context.newString(JSON.stringify(input.provider));
        const chat = context.newFunction('readPresetChat', () => context.newString(readChat()));
        const type = context.newString(input.type || 'normal');
        try {
            for (const entry of input.entries) {
                const id = String(entry.identifier), wire = context.newString(JSON.stringify(entry));
                try {
                    const promise = checked(context.callFunction(run, context.undefined, wire, provider, chat, type));
                    try {
                        const decision = settle(promise);
                        if (decision === undefined)
                            errors.push(id);
                        decisions[id] = decision === true;
                    }
                    finally {
                        promise.dispose();
                    }
                }
                finally {
                    wire.dispose();
                }
            }
            return { decisions, errors };
        }
        finally {
            type.dispose();
            chat.dispose();
            provider.dispose();
            run.dispose();
        }
    });
}
