// Generated from runtime/alpha3/compat/llm/src/content.ts; edit the TypeScript source.
/** Content-block structure helpers. @module @deepseek-ai/dsh-llm/content */
import { assertNever } from '@deepseek-ai/dsh-util-values';
import { fileHandleText, textOnlyImageText } from './host-abi.js';
export { fileHandleText, offloadedImageText, requestImageHandleText, textOnlyImageText } from './host-abi.js';
/** Request material is already one owned immutable text block. Attachment
 * projection cannot replace its tuple, content hash or Native provenance. */
function isRequestMaterialText(message) {
    return message.source?.kind === 'request-material';
}
/**
 * Bridge one attachment provider's host object location into the mounted
 * tool execution world. The consumer supplies the current filesystem
 * provider's mapping without making attachment or LLM definitions depend on it.
 * @param attachments - provider that owns the normalized attachment object.
 * @param mapHostPath - map one absolute host path into the current tool execution world.
 * @param ref - durable normalized attachment reference.
 * @returns a read-only execution-world path, or undefined when either provider exposes no mapping.
 * @throws an attachment error when the durable reference is invalid.
 */
export function resolveImageAttachmentAccess(attachments, mapHostPath, ref) {
    const hostPath = attachments.imageHostPath(ref);
    if (hostPath === undefined)
        return undefined;
    const readonlyPath = mapHostPath(hostPath);
    return readonlyPath === undefined ? undefined : { readonlyPath };
}
/**
 * True when typed model content contains an image block. This is the one image
 * walk shared by every image policy (capability gating, text-only
 * serialization, compaction survey), so a consumer cannot silently diverge.
 * @param content - typed model content blocks.
 * @returns whether any block is an image.
 */
export function contentHasImage(content) {
    return content.some(block => block.type === 'image');
}
/**
 * True when typed model content contains a file block.
 * Reads current content on every call without retaining scan results.
 * @param content - typed model content blocks.
 * @returns whether any block is a file.
 */
export function contentHasFile(content) {
    for (const block of content) {
        if (block.type === 'file')
            return true;
    }
    return false;
}
/** Replace every file occurrence with handle text. */
function replaceFilesWithHandles(blocks, resolvePath) {
    let next;
    for (const [index, block] of blocks.entries()) {
        if (block.type === 'file') {
            next ??= blocks.slice(0, index);
            next.push({ type: 'text', text: fileHandleText(block.attachment, resolvePath(block.attachment)) });
            continue;
        }
        next?.push(block);
    }
    return next ?? blocks;
}
export function projectFilesToText(messages, resolvePath) {
    if (!messages.some(message => contentHasFile(message.content)))
        return messages;
    return messages.map((message) => {
        if (isRequestMaterialText(message))
            return message;
        const content = replaceFilesWithHandles(message.content, resolvePath);
        return content === message.content ? message : { ...message, content };
    });
}
export { requiredImageOffload, requestImageBudgetFailure, uniqueRequestImageRefs } from './request-images.js';
/** Replace every offloaded occurrence with its placeholder. */
function replaceOffloadedImages(blocks, placeholder) {
    let next;
    for (const [index, block] of blocks.entries()) {
        if (block.type === 'image' && block.offloaded === true) {
            next ??= blocks.slice(0, index);
            next.push({ type: 'text', text: placeholder(block.attachment) });
            continue;
        }
        next?.push(block);
    }
    return next ?? blocks;
}
export function projectOffloadedImages(messages, placeholder) {
    return messages.map((message) => {
        if (isRequestMaterialText(message))
            return message;
        const content = replaceOffloadedImages(message.content, placeholder);
        return content === message.content ? message : { ...message, content };
    });
}
/** Replace every image occurrence for a text-only model. */
function replaceImagesForTextModel(blocks) {
    let next;
    for (const [index, block] of blocks.entries()) {
        if (block.type === 'image') {
            next ??= blocks.slice(0, index);
            next.push({ type: 'text', text: textOnlyImageText(block.attachment) });
            continue;
        }
        next?.push(block);
    }
    return next ?? blocks;
}
export function projectImagesForTextModel(messages) {
    if (!messages.some(message => contentHasImage(message.content)))
        return messages;
    return messages.map((message) => {
        if (isRequestMaterialText(message))
            return message;
        const content = replaceImagesForTextModel(message.content);
        return content === message.content ? message : { ...message, content };
    });
}
function withoutDeveloperMessages(messages) {
    const retained = messages.filter(message => message.role !== 'developer');
    return retained.length === messages.length ? messages : retained;
}
function toolDeclarations(tools, mode, history) {
    const declarations = new Map(history.tools.map(tool => [tool.name, tool]));
    for (const update of history.updates) {
        for (const tool of update.additions) {
            if (!declarations.has(tool.name)) {
                // Later additions activate these definitions at their recorded position.
                declarations.set(tool.name, { ...tool, deferLoading: true });
            }
        }
    }
    switch (mode) {
        case 'in-history':
            // Removal blocks disable tools without discarding their historical definitions.
            return declarations;
        case 'addition-only': {
            // Without removal support, the declaration list must omit inactive tools.
            const activeNames = new Set(tools?.map(tool => tool.name));
            for (const name of declarations.keys()) {
                if (!activeNames.has(name))
                    declarations.delete(name);
            }
            return declarations;
        }
        /* v8 ignore next 2 -- closed-union exhaustiveness guard */
        default:
            return assertNever(mode);
    }
}
/**
 * Construct provider declarations from session-folded history without changing logged active tools.
 * Unsupported routes and incomplete history use current declarations without developer updates.
 * Explicitly deferred baseline tools become available only after their first retained addition.
 * @param messages - complete request inputs, or the prefix selected for an auxiliary call.
 * @param tools - currently active tool schemas.
 * @param toolUpdate - the resolved route's update mode.
 * @param history - immutable state folded from committed headers and developer messages.
 * @returns provider declarations and the corresponding filtered history.
 */
export function projectToolUpdates(messages, tools, toolUpdate, history) {
    if (toolUpdate === undefined) {
        // Unsupported routes need immediately available tools and no update messages.
        let immediateTools = tools;
        if (tools?.some(tool => tool.deferLoading === true)) {
            immediateTools = tools.map(({ deferLoading: _loading, ...tool }) => tool);
        }
        return { messages: withoutDeveloperMessages(messages), tools: immediateTools };
    }
    if (history === undefined) {
        // Current schemas alone cannot resolve definitions referenced by past updates.
        return { messages: withoutDeveloperMessages(messages), tools };
    }
    const messageIds = new Set(messages.flatMap(message => message.role === 'developer' ? [message.id] : []));
    if (history.updates.some(update => !messageIds.has(update.messageId))) {
        // An auxiliary prefix may omit updates needed to activate historical declarations.
        return { messages: withoutDeveloperMessages(messages), tools };
    }
    const declarations = toolDeclarations(tools, toolUpdate, history);
    const updateIds = new Set(history.updates.map(update => update.messageId));
    // Deferred baseline tools still need their first addition to become available.
    const offered = new Set(history.tools.filter(tool => !tool.deferLoading).map(tool => tool.name));
    const projectedMessages = [];
    for (const message of messages) {
        if (message.role !== 'developer') {
            projectedMessages.push(message);
            continue;
        }
        // Earlier declaration series do not govern the current tool set.
        if (!updateIds.has(message.id))
            continue;
        const content = message.content.filter((block) => {
            switch (block.type) {
                case 'tool-addition':
                    // Only declared tools that are not already available need activation.
                    if (!declarations.has(block.toolName) || offered.has(block.toolName))
                        return false;
                    offered.add(block.toolName);
                    return true;
                case 'tool-removal':
                    // Addition-only routes cannot deactivate a tool through history.
                    if (toolUpdate !== 'in-history')
                        return false;
                    return offered.delete(block.toolName);
                default:
                    // Other core and plugin-defined blocks retain their content and order.
                    return true;
            }
        });
        if (content.length === 0)
            continue;
        if (content.length === message.content.length) {
            projectedMessages.push(message);
        }
        else {
            projectedMessages.push({ ...message, content });
        }
    }
    const unchanged = projectedMessages.length === messages.length
        && projectedMessages.every((message, index) => message === messages[index]);
    return {
        messages: unchanged ? messages : projectedMessages,
        tools: [...declarations.values()],
    };
}
