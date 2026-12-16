import assert from 'node:assert/strict'
import {existsSync, readFileSync, readdirSync} from 'node:fs'
import {Module, registerHooks} from 'node:module'
import {join, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

// node tests/rc2-turn-smoke.mjs <extracted dsh root> [<candidate product root>]
// The optional product root is an unpacked package with its owned node_modules.
const [hostPath, candidatePath] = process.argv.slice(2)
assert(hostPath, 'Pass an extracted Harness runtime directory containing package.json and node_modules')
const coreModule = name => candidatePath
  ? pathToFileURL(resolve(candidatePath, 'lib/core', name))
  : new URL('../lib/core/' + name, import.meta.url)
const cardModule = coreModule('tavern-card.js')
const {decodeTavernCard, projectTavernCard} = await import(cardModule)
const host = resolve(hostPath)
const hostPackage = JSON.parse(readFileSync(join(host, 'package.json'), 'utf8'))
const hostAnchor = pathToFileURL(join(host, 'package.json')).href
const development = fileURLToPath(new URL('../development', import.meta.url))
const packagePaths = new Map(readdirSync(development, {withFileTypes: true})
  .filter(entry => entry.isDirectory() && existsSync(join(development, entry.name, 'package.json')))
  .map(({name}) => {
    const manifest = JSON.parse(readFileSync(join(development, name, 'package.json'), 'utf8'))
    return [manifest.name, join(development, name)]
  }))
process.env.NODE_PATH = join(host, 'node_modules')
Module._initPaths()
const hook = registerHooks({resolve(specifier, context, next) {
  if (specifier.startsWith('@deepseek-ai/') || ['zod', 'undici', 'eventsource-parser/stream'].includes(specifier))
    return next(specifier, {...context, parentURL: hostAnchor})
  const [name, ...subpath] = specifier.split('/')
  if (!packagePaths.has(name)) return next(specifier, context)
  if (candidatePath) {
    const parentURL = pathToFileURL(resolve(candidatePath, 'package.json')).href
    return next(specifier, {...context, parentURL})
  }
  const folder = packagePaths.get(name)
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  const key = subpath.length ? './' + subpath.join('/') : '.'
  const target = manifest.exports?.[key]
  return next(pathToFileURL(join(folder, target?.default ?? target ?? manifest.main)).href, context)
}})

const openingText = 'The bell rings at the silver quay.'
const firstInput = 'Consult the tide ledger.'
const secondInput = 'We will wait for the ferry.'
const cardText = 'Mira keeps the silver quay.'
const playerText = 'The player carries an amber lantern.'
const card = decodeTavernCard(Buffer.from(JSON.stringify({
  spec: 'chara_card_v3', spec_version: '3.0',
  data: {name: 'Mira', description: cardText, first_mes: openingText, extensions: {}},
})), '.json')
const cardProjection = projectTavernCard(card)

function stream(blocks, stopReason = 'end_turn') {
  const events = [
    {type: 'message_start', message: {usage: {input_tokens: 42, output_tokens: 0}}},
    ...blocks.flatMap((content_block, index) => [
      {type: 'content_block_start', index, content_block},
      {type: 'content_block_stop', index},
    ]),
    {type: 'message_delta', delta: {stop_reason: stopReason}, usage: {output_tokens: 4}},
    {type: 'message_stop'},
  ]
  return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''),
    {headers: {'content-type': 'text/event-stream'}})
}

async function run(mode) {
  const {Context} = await import('@deepseek-ai/cordis')
  const {default: Tools} = await import('@deepseek-ai/dsh-tools')
  const {NativeToolRegistry} = await import('@deepseek-ai/dsh-tools/pipeline')
  const {PtcToolRegistry} = await import('@deepseek-ai/dsh-tool-registry-ptc')
  const {default: Prompt} = await import('@deepseek-ai/dsh-system-prompt')
  const {default: Agents} = await import('@deepseek-ai/dsh-agent')
  const {default: Projections} = await import('@deepseek-ai/dsh-session-projection')
  const {SessionDataService} = await import('@deepseek-ai/dsh-session-data')
  const {default: Sessions} = await import('dsh-nexttavern-native-session')
  const {default: Llm, createUserMessage} = await import('dsh-nexttavern-native-llm')
  const {default: Loop, nativeInputSha256} = await import('dsh-nexttavern-native-agent-loop')
  const {DeepSeekAdapter, resolveAdapterOptions} = await import('dsh-nexttavern-native-llm-deepseek')
  const {createStableRoleplayFence} = await import(coreModule('roleplay-context.js'))
  const {produceRoleplayTavernLayoutV1, TAVERN_NATIVE_LAYOUT_SLOTS_V1,
    TAVERN_NATIVE_OWNED_SECTION_NAMES_V1} = await import(coreModule('roleplay-tavern-layout.js'))
  const sessionId = 'offline-tavern-turns'
  const author = {sessionId, includeCardStyle: false, cardsText: cardProjection.text,
    rulesText: 'Keep the port open until dusk.', rows: [], dataSha256: 'a'.repeat(64)}
  const fence = createStableRoleplayFence()
  const ctx = new Context()
  const requests = [], executions = [], captures = [], flushes = []
  const ptcBindings = []
  try {
    for (const [plugin, config] of [[SessionDataService], [Sessions], [Projections], [Prompt, {}],
      [Tools, {}], [Agents], [Llm], [Loop, {}]]) await ctx.plugin(plugin, config)
    if (mode === 'ptc') {
      ctx.provide('workingDirectory')
      ctx.set('workingDirectory', {ensure: async () => development})
      new PtcToolRegistry(ctx, {name: 'run_code', runtime: {
        language: 'typescript', programFormat: 'function-body',
        resolve: request => ({...request, timeoutMs: null}),
        async run({bindings}) {
          // Exercise host binding dispatch without evaluating generated code.
          const tools = bindings.find(binding => binding.global === 'tools').functions
          ptcBindings.push(Object.keys(tools))
          if (tools.tide_ledger) await tools.tide_ledger([{}])
          return {output: [{type: 'text', text: 'The tide program finished.'}]}
        },
      }}).mountRoot()
    } else {
      ctx.tools.setRoot(new NativeToolRegistry())
    }
    for (const name of ['tide_ledger', 'hidden_fixture']) {
      ctx.tools.register({
        name, description: name, parameters: {type: 'object', properties: {}, additionalProperties: false},
        output: {schema: {type: 'string'}, render: (_args, value) => [{type: 'text', text: value}]},
        async execute() { executions.push(name); return 'The tide is rising.' },
      })
    }
    let showTool = true
    ctx.on('nexttavern/project-step-tools', (_agent, initial) => showTool ? new Map([
      ['tide_ledger', {...initial.get('tide_ledger'), description: 'Read the projected tide ledger'}],
    ]) : new Map(), {global: true})
    ctx.on('session/flush', session => { flushes.push(session.snapshotEvents()) }, {global: true})
    const options = resolveAdapterOptions({baseURL: 'http://127.0.0.1:48999/anthropic'})
    ctx.llm.registerAdapter(['deepseek-account'], new DeepSeekAdapter({
      options: () => options,
      resolveUserId: () => 'offline-fixture',
      resolveAuth: async () => ({headers: {}}),
      prepareExtensions: async () => ({fields: {}, accept: async () => {}}),
      async fetch(input, init) {
        assert.equal(String(input), 'http://127.0.0.1:48999/anthropic/v1/messages')
        requests.push(JSON.parse(init.body))
        if (requests.length === 1) {
          return new Response(JSON.stringify({error: {type: 'overloaded_error', message: 'fixture retry'}}),
            {status: 529})
        }
        if (requests.length === 2) {
          const calls = mode === 'ptc' ? [
            {type: 'tool_use', id: 'call-ptc', name: 'run_code',
              input: {code: 'await tools.tide_ledger({})', description: 'Read the tide ledger'}},
          ] : [
            {type: 'tool_use', id: 'call-visible', name: 'tide_ledger', input: {}},
            {type: 'tool_use', id: 'call-hidden', name: 'hidden_fixture', input: {}},
          ]
          return stream(calls, 'tool_use')
        }
        const text = showTool ? 'Mira reads the ledger.' : 'Mira waits beside the amber lantern.'
        return stream([{type: 'text', text}])
      },
    }))
    ctx.systemPrompt.section({name: 'roleplay:cards', order: 150, text: fence(author.cardsText, 'card')})
    ctx.systemPrompt.section({name: 'roleplay:rules', order: 160, text: fence(author.rulesText, 'rules')})
    for (const slot of TAVERN_NATIVE_LAYOUT_SLOTS_V1) {
      ctx.systemPrompt.section({...slot, text: '', interpolate: false})
    }
    ctx.systemPrompt.section({name: 'fixture-player', order: 1, text: playerText})
    const agent = await ctx.agentLoop.create(sessionId, {
      provider: 'deepseek-account', model: 'deepseek-flash',
    })
    const opening = {
      operationId: 'fixture-opening-op', messageId: 'fixture-opening', text: openingText,
      source: {kind: 'programmatic', schemaVersion: 1, producer: 'dsh-nexttavern',
        origin: 'offline-fixture', operationId: 'fixture-opening-op'},
    }
    const committed = await agent.commitProgrammaticAssistant(opening)
    assert.equal(committed.kind, 'committed', JSON.stringify(committed))
    assert.deepEqual(await agent.commitProgrammaticAssistant(opening), committed)
    assert.equal(requests.length, 0)
    assert.equal(flushes.length, 2)

    let retryErrors = 0
    ctx.on('agent/request-error', () => {
      retryErrors++
      return requests.length === 1 ? {kind: 'retry'} : undefined
    }, {global: true})
    agent.registerInputAdmission({
      schemaVersion: 2,
      async admit() {
        return {kind: 'allow', identity: 'fixture', preparation: {schemaVersion: 1, namespace: 'fixture',
          preparationKeySha256: 'a'.repeat(64), credentialSha256: 'b'.repeat(64)}}
      },
      check() { return {kind: 'allow'} },
      async checkpoint() { return {kind: 'allow'} },
      requestMaterial: {
        schemaVersion: 1, sectionNames: TAVERN_NATIVE_OWNED_SECTION_NAMES_V1,
        async prepare(input) {
          captures.push({phase: 'prepare', sha: input.assemblySha256})
          assert.equal(Object.hasOwn(input.finalAssembly, 'systemUpdates'), false)
          assert(Object.isFrozen(input.finalAssembly.sections[0]))
          assert.match(JSON.stringify(input.finalAssembly.sections), /amber lantern/)
          const layoutInput = {native: input, original: author, residual: author,
            renderedAuthor: {...author, examplesText: ''}, finalLore: [],
            evaluation: {sessionId, branchId: sessionId, placements: []}}
          const layout = produceRoleplayTavernLayoutV1(layoutInput)
          const cardsSection = input.finalAssembly.sections.find(section => section.name === 'roleplay:cards')
          assert.equal(cardsSection.order, 150)
          assert.deepEqual(layout.requiredSections.find(row => row.name === 'roleplay:cards'),
            {name: 'roleplay:cards', sha256: nativeInputSha256(cardsSection)})
          if (captures.length === 1) {
            for (const change of [{order: 150.5}, {text: 'Changed author text'}]) {
              const finalAssembly = {...input.finalAssembly, sections: input.finalAssembly.sections.map(section =>
                section === cardsSection ? {...section, ...change} : section)}
              assert.throws(() => produceRoleplayTavernLayoutV1({...layoutInput, native: {...input, finalAssembly,
                assemblySha256: nativeInputSha256(finalAssembly)}}), /INPUT_MATERIAL_LAYOUT_SECTION_PREIMAGE/)
            }
          }
          return {kind: 'unchanged'}
        },
        transform(input) {
          captures.push({phase: input.firstAttempt, sha: input.assemblySha256})
          return {kind: 'unchanged'}
        },
        check() { return {kind: 'allow'} },
      },
    })

    async function send(text) {
      const end = Promise.withResolvers()
      const stop = ctx.on('session/event', (session, event) => {
        if (session === agent.session && event.type === 'turn/end') end.resolve(event.data.reason)
      }, {global: true})
      const timer = new AbortController()
      try {
        agent.send(createUserMessage({source: {kind: 'user'}, content: [{type: 'text', text}]}), 'next-turn', true)
        const reason = await Promise.race([end.promise, delay(8_000, undefined, {signal: timer.signal})
          .then(() => { throw Error('no turn/end for ' + text) })])
        assert.deepEqual(reason, {kind: 'completed'})
      } finally {
        timer.abort()
        stop()
      }
    }
    await send(firstInput)
    showTool = false
    await send(secondInput)

    assert.equal(retryErrors, 1)
    assert.deepEqual(requests[0], requests[1])
    assert.deepEqual(captures.slice(0, 3).map(({phase}) => phase), ['prepare', true, false])
    assert.equal(new Set(captures.slice(0, 3).map(({sha}) => sha)).size, 1)
    assert.deepEqual(requests[0].tools.map(({name}) => name), [mode === 'ptc' ? 'run_code' : 'tide_ledger'])
    const firstBody = JSON.stringify(requests[0])
    for (const expected of [cardText, playerText, openingText, firstInput]) assert(firstBody.includes(expected), expected)
    assert(!firstBody.includes('hidden_fixture'))
    assert.equal(requests.length, 4)
    assert.deepEqual(executions, ['tide_ledger'], JSON.stringify(requests[2].messages))
    const toolResults = requests[2].messages.flatMap(({content}) => content.filter(block => block.type === 'tool_result')
      .map(block => [block.tool_use_id, Boolean(block.is_error)]))
    if (mode === 'native') {
      assert.equal(requests[0].tools[0].description, 'Read the projected tide ledger')
      assert.deepEqual(toolResults, [
        ['call-visible', false], ['call-hidden', true],
      ])
      assert(!requests.at(-1).tools?.some(tool => tool.name === 'tide_ledger'))
    } else {
      assert.deepEqual(ptcBindings, [['tide_ledger']])
      assert.deepEqual(toolResults, [['call-ptc', false]])
      assert.match(firstBody, /tide_ledger/)
    }
    const finalBody = JSON.stringify(requests.at(-1))
    for (const expected of [firstInput, 'Mira reads the ledger.', secondInput]) assert(finalBody.includes(expected), expected)
    const events = agent.session.snapshotEvents()
    assert.equal(events.filter(event => event.type === 'turn/end').length, 3)
    const assistantText = events.filter(event => event.type === 'assistant/message')
      .flatMap(event => event.data.message.content.filter(block => block.type === 'text').map(block => block.text))
    assert.deepEqual(assistantText, [openingText, 'Mira reads the ledger.', 'Mira waits beside the amber lantern.'])
    assert.equal(events.filter(event => event.type === 'assistant/attempt').length, 1)
    console.log(`PASS Harness ${hostPackage.version} ${mode}: opening, two player turns, material callbacks, retry and Messages response`)
  } finally {
    await ctx.fiber.dispose()
  }
}

try {
  await run('native')
  await run('ptc')
} finally {
  hook.deregister()
}
