// Generated from runtime/alpha3/compat/llm-pi-ai/src/context.ts; edit the TypeScript source.
/**
 * Harness request-history conversion into pi-ai's Context vocabulary.
 *
 * @module dsh-llm-pi-ai/context
 */
import { brandString } from '@deepseek-ai/dsh-brand';
import { contentHasImage, extractTextContent, LlmError, offloadedImageText, projectOffloadedImages, requestImageHandleText, requestImageBudgetFailure, uniqueRequestImageRefs, REQUEST_MATERIAL_ROLE_POSITION_REJECTED } from 'dsh-nexttavern-native-llm';
import { randomUUID } from 'node:crypto';
import { toPiAssistant, assertPiRequestProjectionV1 } from './replay.js';
import { requestImageDimensions } from '@deepseek-ai/dsh-attachment';
import { DEFAULT_REQUEST_IMAGE_MAX_BYTES, DEFAULT_REQUEST_IMAGE_MAX_HEIGHT, DEFAULT_REQUEST_IMAGE_MAX_WIDTH, DEFAULT_REQUEST_IMAGE_PIXEL_BUDGET, } from './config.js';
function textBlocks(content) {
    return content.filter((block) => block.type === 'text' && block.text.length > 0);
}
/** Pre-join system text with blank lines because pi-ai joins separate blocks with single newlines. */
function systemText(content) {
    return extractTextContent(content, { separator: '\n\n', trim: true });
}
/** Recover the pi-ai toolResult message for one harness tool-role message. */
function toolResultOf(message, toolNames, content) {
    return {
        role: 'toolResult',
        toolCallId: message.toolCallId,
        toolName: toolNames.get(message.toolCallId) ?? 'unknown',
        content: content.length > 0 ? content : [{ type: 'text', text: '(no output)' }],
        isError: message.isError ?? false,
        timestamp: 0,
    };
}
/** Reject misplaced tool-change blocks and unsupported image roles before replay or image offloading. */
function assertSupportedHistory(messages) {
    for (const message of messages) {
        assertPiRequestProjectionV1(message);
        if (message.role !== 'developer' && message.content.some(block => block.type === 'tool-addition' || block.type === 'tool-removal')) {
            throw new LlmError('Tool-change blocks require developer role', 'UNSUPPORTED_CONTENT');
        }
        if (message.role !== 'user' && message.role !== 'tool' && contentHasImage(message.content)) {
            throw new LlmError(`pi-ai cannot represent an image in an in-history ${message.role} message`, 'UNSUPPORTED_CONTENT');
        }
        if (message.role === 'system' && message.content.some(block => block.type !== 'text')) {
            throw new LlmError('pi-ai cannot represent non-text system messages', 'UNSUPPORTED_CONTENT');
        }
    }
}
function userContent(blocks, requestImages, resolveImageAccess) {
    const content = [];
    for (const block of blocks) {
        switch (block.type) {
            case 'text':
                if (block.text.length > 0)
                    content.push({ type: 'text', text: block.text });
                break;
            case 'image': {
                const version = requestImages.get(block.attachment.attachmentId);
                content.push({
                    type: 'text',
                    text: requestImageHandleText(block.attachment, version, resolveImageAccess(block.attachment)),
                });
                content.push({
                    type: 'image',
                    data: Buffer.from(version.data).toString('base64'),
                    mimeType: version.mediaType,
                });
                break;
            }
            default:
                // Other merge-extensible blocks are not user-input vocabulary for pi-ai.
                break;
        }
    }
    return content;
}
/** Convert a projected declaration without its harness-owned activation marker. */
function piTool(tool) {
    return { name: tool.name, description: tool.description, parameters: tool.parameters };
}
function toolsOf(options) {
    return options.tools?.filter(tool => !tool.deferLoading).map(piTool);
}
/** Combine request-level text and leading system history into the initial prompt. */
function splitSystemPrompt(options) {
    const text = [options.system];
    let end = 0;
    for (const message of options.messages) {
        if (message.role !== 'system' || message.source?.kind === 'request-material')
            break;
        text.push(systemText(message.content));
        end++;
    }
    const systemPrompt = text.filter(Boolean).join('\n\n');
    return { systemPrompt: systemPrompt || undefined, messages: options.messages.slice(end) };
}
/** Anthropic places leading instructions in `system` and only allows later
 * instructions at complete user-to-assistant boundaries on supported models. */
export function anthropicRequestSystemMessages(context, supportsMidConversation) {
    const { messages } = context;
    const prefix = context.systemPrompt ? [context.systemPrompt] : [];
    let first = 0;
    for (; first < messages.length; first++) {
        const message = messages[first];
        if (message.role !== 'system' || message.toolsAdded || message.toolsRemoved)
            break;
        const text = typeof message.content === 'string' ? message.content : message.content.map(part => part.text).join('\n');
        prefix.push(text);
    }
    let previous;
    for (let index = first; index < messages.length; index++) {
        const message = messages[index];
        if (message.role === 'system') {
            if (messages[index + 1]?.role === 'system')
                continue;
            const next = messages[index + 1]?.role;
            if (!supportsMidConversation || (previous !== 'user' && previous !== 'toolResult') || next !== undefined && next !== 'assistant') {
                throw new LlmError('Anthropic Messages cannot represent the selected system insertion position', REQUEST_MATERIAL_ROLE_POSITION_REJECTED);
            }
        }
        else
            previous = message.role;
    }
    if (first === 0)
        return context;
    return { ...context, systemPrompt: prefix.join('\n\n'), messages: messages.slice(first) };
}
function piContext(systemPrompt, options, messages, requestSystemMessages) {
    const tools = toolsOf(options);
    return {
        ...systemPrompt !== undefined ? { systemPrompt } : {},
        messages,
        ...requestSystemMessages?.size ? { requestSystemMessages } : {},
        ...tools !== undefined && tools.length > 0 ? { tools } : {},
    };
}
/** Keep one developer event in one system update, resolving its projected tool declarations. */
function appendDeveloper(message, options, messages) {
    const content = systemText(message.content);
    const toolsAdded = [];
    const toolsRemoved = [];
    for (const block of message.content) {
        switch (block.type) {
            case 'text':
                break;
            case 'tool-addition': {
                const tool = options.tools?.find(tool => tool.name === block.toolName);
                if (tool === undefined)
                    throw new LlmError(`pi-ai tool update references undeclared tool "${block.toolName}"`, 'INVALID_REQUEST');
                toolsAdded.push(piTool(tool));
                break;
            }
            case 'tool-removal':
                toolsRemoved.push({ name: block.toolName });
                break;
            default:
                throw new LlmError(`pi-ai cannot represent developer content ${block.type}`, 'UNSUPPORTED_CONTENT');
        }
    }
    if (content.length === 0 && toolsAdded.length === 0 && toolsRemoved.length === 0)
        return;
    messages.push({
        role: 'system',
        content,
        timestamp: 0,
        ...toolsAdded.length === 0 ? {} : { toolsAdded },
        ...toolsRemoved.length === 0 ? {} : { toolsRemoved },
    });
}
function appendAssistant(message, messages, toolNames, onReplayDegrade, prefixDigests) {
    const assistant = toPiAssistant(message, onReplayDegrade, prefixDigests);
    for (const block of assistant.content) {
        if (block.type === 'toolCall')
            toolNames.set(brandString(block.id), block.name);
    }
    messages.push(assistant);
}
/** Append shared system, developer, and assistant roles; true when consumed. */
function appendSharedHistory(message, options, messages, toolNames, supportsMidConvoSystemMessages, onReplayDegrade, prefixDigests, systemMode, requestSystemMessages) {
    if (message.role === 'developer') {
        appendDeveloper(message, options, messages);
        return true;
    }
    if (message.role === 'system') {
        if (message.source?.kind === 'request-material') {
            const text = extractTextContent(message.content);
            if (systemMode === 'native') {
                messages.push({ role: 'system', content: text, timestamp: 0 });
                return true;
            }
            if (!requestSystemMessages)
                throw new LlmError('The provider protocol has no system-message insertion mapping', REQUEST_MATERIAL_ROLE_POSITION_REJECTED);
            // The existing serializer owns replay and tool handling. The transport
            // hook replaces this opaque text before any model request may leave.
            const marker = `__nexttavern_system_${randomUUID()}__`;
            requestSystemMessages.set(marker, text);
            messages.push({ role: 'user', content: marker, timestamp: 0 });
            return true;
        }
        const content = systemText(message.content);
        if (content.length > 0) {
            if (supportsMidConvoSystemMessages) {
                messages.push({ role: 'system', content, timestamp: 0 });
            }
            else {
                const reminder = content.replaceAll('</system-reminder>', '<\\/system-reminder>');
                messages.push({ role: 'user', content: `<system-reminder>\n${reminder}\n</system-reminder>`, timestamp: 0 });
            }
        }
        return true;
    }
    if (message.role === 'assistant') {
        appendAssistant(message, messages, toolNames, onReplayDegrade, prefixDigests);
        return true;
    }
    return false;
}
/**
 * Resolve the request target for one source under the route budgets.
 * @param ref - normalized source image.
 * @param budget - resolved route pixel and byte limits.
 * @returns dimensions and byte target shared by serialization and screenshot coordinate mapping.
 */
export function requestImageTarget(ref, budget) {
    return {
        ...requestImageDimensions(ref.width, ref.height, budget.maxPixels, budget.maxWidth, budget.maxHeight),
        maxImageBytes: budget.maxImageBytes,
        imageTargetBytes: budget.maxImageBytes,
    };
}
export function toPiContext(options, images, onReplayDegrade, supportsMidConvoSystemMessages = false, prefixDigests, systemMode) {
    assertSupportedHistory(options.messages);
    const split = splitSystemPrompt(options);
    const toolNames = new Map();
    const requestSystemMessages = systemMode === 'messages' || systemMode === 'input' ? new Map() : undefined;
    function convert(history, versions) {
        const messages = [];
        for (const message of history) {
            if (appendSharedHistory(message, options, messages, toolNames, supportsMidConvoSystemMessages, onReplayDegrade, prefixDigests, systemMode, requestSystemMessages))
                continue;
            if (!images && contentHasImage(message.content)) {
                throw new LlmError('pi-ai image conversion requires the durable attachment service', 'UNSUPPORTED_CONTENT');
            }
            const content = versions && images
                ? userContent(message.content, versions, images.resolveImageAccess)
                : textBlocks(message.content);
            messages.push(message.role === 'tool'
                ? toolResultOf(message, toolNames, content)
                : { role: 'user', content, timestamp: 0 });
        }
        return piContext(split.systemPrompt, options, messages, requestSystemMessages);
    }
    return images
        ? prepareImageHistory(split.messages, options.signal, images).then(prepared => convert(prepared.messages, prepared.requestImages))
        : convert(split.messages);
}
/** OpenAI's wire accepts positioned system messages even when Pi's model catalog collapses them. */
export function positionRequestSystemMessages(payload, markers, field) {
    if (payload && typeof payload === 'object') {
        const collection = payload[field];
        if (!Array.isArray(collection))
            throw new LlmError('The provider serializer did not emit ' + field, 'REQUEST_MATERIAL_SERIALIZATION_UNAVAILABLE');
        const seen = new Set();
        const replace = (value) => {
            if (typeof value !== 'string' || !markers.has(value))
                return undefined;
            if (seen.has(value))
                throw new LlmError('The provider serializer duplicated a request message', 'REQUEST_MATERIAL_SERIALIZATION_UNAVAILABLE');
            seen.add(value);
            return markers.get(value);
        };
        const output = collection.flatMap((item) => {
            if (!item || typeof item !== 'object')
                return [item];
            const message = item;
            if (message.role !== 'user')
                return [message];
            const content = message.content;
            if (typeof content === 'string') {
                const text = replace(content);
                return [text === undefined ? message : { ...message, role: 'system', content: text }];
            }
            if (!Array.isArray(content))
                return [message];
            const ordered = [];
            let start = 0;
            for (const [index, part] of content.entries()) {
                const text = replace(part?.text);
                if (text === undefined)
                    continue;
                if (index > start)
                    ordered.push({ ...message, content: content.slice(start, index) });
                ordered.push({ ...message, role: 'system', content: [{ ...part, text }] });
                start = index + 1;
            }
            if (start === 0)
                return [message];
            if (start < content.length)
                ordered.push({ ...message, content: content.slice(start) });
            return ordered;
        });
        if (seen.size === markers.size)
            return { ...payload, [field]: output };
    }
    throw new LlmError('The provider serializer did not retain the history location of a system message', 'REQUEST_MATERIAL_SERIALIZATION_UNAVAILABLE');
}
/** Shared controlled image preparation. Each serializer keeps its own ordered
 * role grammar; this helper owns request versions, byte budgets and offloads. */
async function prepareImageHistory(messages, signal, images) {
    const { attachments, resolveImageAccess, maxRequestImageBytes, maxRequestImages, imageOffloadCountQuantum } = images;
    const requestImagePolicy = images.requestImagePolicy ?? {
        maxPixels: DEFAULT_REQUEST_IMAGE_PIXEL_BUDGET,
        maxWidth: DEFAULT_REQUEST_IMAGE_MAX_WIDTH,
        maxHeight: DEFAULT_REQUEST_IMAGE_MAX_HEIGHT,
        maxImageBytes: DEFAULT_REQUEST_IMAGE_MAX_BYTES,
    };
    const refs = uniqueRequestImageRefs(messages);
    const requestImages = new Map(await Promise.all(refs.map(async (ref) => {
        const version = await attachments.readImageRequest(ref, requestImageTarget(ref, requestImagePolicy), signal);
        return [ref.attachmentId, version];
    })));
    const failure = requestImageBudgetFailure(messages, requestImages, {
        representation: 'base64',
        ...maxRequestImageBytes === undefined ? {} : { maxBytes: maxRequestImageBytes },
        ...maxRequestImages === undefined ? {} : { maxImages: maxRequestImages },
        ...imageOffloadCountQuantum === undefined ? {} : { countQuantum: imageOffloadCountQuantum },
    }, 'pi-ai request images exceed the route image budget');
    if (failure !== undefined)
        throw LlmError.fromFailure(failure);
    const exactMessages = projectOffloadedImages(messages, ref => offloadedImageText(ref, resolveImageAccess(ref)));
    return { messages: exactMessages, requestImages };
}
/** The protocol-specific input preserves every surviving system position.
 * LLM has already projected files and tool registry updates before this call.
 * Signatures/reasoning and tool images are explicit unsupported domains. */
export async function toOrderedCompletionsInputV1(options, images, onReplayDegrade) {
    return toOrderedCompletionsInput(options, 1, images, onReplayDegrade);
}
/** V2 carries the durable reasoning text alongside each assistant boundary;
 * it does not convert reasoning into visible text or reconstruct missing text. */
export async function toOrderedCompletionsInputV2(options, images, onReplayDegrade) {
    return toOrderedCompletionsInput(options, 2, images, onReplayDegrade);
}
async function toOrderedCompletionsInput(options, version, images, onReplayDegrade) {
    if (options.system !== undefined && options.messages.some(message => message.source?.kind === 'request-material')) {
        throw new LlmError('ordered material requires the Native ordered system history', 'UNSUPPORTED_OPTION');
    }
    assertSupportedHistory(options.messages);
    for (const message of options.messages) {
        if (message.role === 'tool' && contentHasImage(message.content)) {
            throw new LlmError('ordered chat cannot move tool images into another message', 'UNSUPPORTED_CONTENT');
        }
    }
    let history = options.messages;
    let versions = new Map();
    if (images) {
        const prepared = await prepareImageHistory(history, options.signal, images);
        history = prepared.messages;
        versions = prepared.requestImages;
    }
    else if (history.some(message => contentHasImage(message.content))) {
        throw new LlmError('ordered chat images require the durable attachment service', 'UNSUPPORTED_CONTENT');
    }
    const messages = [];
    if (options.system !== undefined && options.system.length > 0) {
        // One-shot callers own a separate system slot. Place that slot first while
        // retaining the existing explicit-slot projection below. Native material
        // uses its branded history and does not manufacture this separate slot.
        const keys = new Set(history.map((message, index) => message.id === undefined ? `request-user-${index}` : String(message.id)));
        let index = 0;
        while (keys.has(`request-system-${index}`))
            index++;
        messages.push({ key: `request-system-${index}`, origin: 'durable', role: 'system',
            content: [{ type: 'text', text: options.system }] });
    }
    for (const [index, message] of history.entries()) {
        const key = message.id === undefined ? `request-user-${index}` : String(message.id);
        const origin = message.source?.kind === 'request-material' ? 'request-material' : 'durable';
        if (origin === 'request-material') {
            const part = message.content[0];
            if (message.role === 'tool' || message.role === 'developer' || message.content.length !== 1 || part?.type !== 'text'
                || !part.text.trim() || !part.text.isWellFormed()) {
                throw new LlmError('ordered material requires one unchanged scalar text block', 'UNSUPPORTED_CONTENT');
            }
            messages.push({ key, origin, role: message.role, content: [{ type: 'text', text: part.text }] });
            continue;
        }
        if (message.role === 'assistant') {
            const replay = toPiAssistant(message, onReplayDegrade);
            if (replay.content.some(part => part.type === 'thinking' && (version === 1 || part.thinkingSignature !== undefined
                && part.thinkingSignature !== 'reasoning_content' || part.redacted === true)
                || part.type === 'text' && part.textSignature !== undefined
                || part.type === 'toolCall' && part.thoughtSignature !== undefined)) {
                throw new LlmError('ordered chat cannot discard signed or reasoning assistant history', 'UNSUPPORTED_CONTENT');
            }
            const content = [];
            const reasoning = [];
            for (const part of message.content) {
                if (part.type === 'text')
                    content.push({ type: 'text', text: part.text });
                else if (part.type === 'tool-call')
                    content.push({ type: 'tool-call', id: String(part.id), name: part.name, arguments: part.arguments });
                else if (part.type === 'reasoning' && version === 2)
                    reasoning.push(part.text);
                else
                    throw new LlmError('ordered chat cannot represent this assistant block', 'UNSUPPORTED_CONTENT');
            }
            messages.push({ key, origin: 'durable', role: 'assistant', content,
                ...reasoning.length ? { reasoningContent: reasoning.join('') } : {} });
            continue;
        }
        if (message.role === 'user') {
            const prepared = images ? userContent(message.content, versions, images.resolveImageAccess) : textBlocks(message.content);
            const content = [];
            for (const part of prepared) {
                if (part.type === 'text')
                    content.push({ type: 'text', text: part.text });
                else {
                    const mime = part.mimeType;
                    if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp' && mime !== 'image/gif') {
                        throw new LlmError('ordered chat cannot represent this prepared image type', 'UNSUPPORTED_CONTENT');
                    }
                    content.push({ type: 'image', data: part.data, mimeType: mime });
                }
            }
            if (message.content.some(part => part.type !== 'text' && part.type !== 'image')) {
                throw new LlmError('ordered chat cannot discard an unprojected user block', 'UNSUPPORTED_CONTENT');
            }
            messages.push({ key, origin: 'durable', role: 'user', content });
            continue;
        }
        if (message.role === 'system' || message.role === 'tool') {
            if (message.content.some(part => part.type !== 'text')) {
                throw new LlmError('ordered system/tool history requires text', 'UNSUPPORTED_CONTENT');
            }
            const content = message.content.map(part => ({ type: 'text', text: part.type === 'text' ? part.text : '' }));
            if (message.role === 'system')
                messages.push({ key, origin: 'durable',
                    role: options.system === undefined ? 'system' : 'user', content });
            else
                messages.push({ key, origin: 'durable', role: 'tool', toolCallId: String(message.toolCallId), content });
            continue;
        }
        throw new LlmError('ordered chat requires projected developer history', 'UNSUPPORTED_CONTENT');
    }
    const tools = toolsOf(options);
    return version === 1
        ? { schemaVersion: 1, encoding: 'nexttavern-ordered-chat-completions-v1', messages,
            ...tools === undefined ? {} : { tools } }
        : { schemaVersion: 2, encoding: 'nexttavern-ordered-chat-completions-v2', messages,
            ...tools === undefined ? {} : { tools } };
}
