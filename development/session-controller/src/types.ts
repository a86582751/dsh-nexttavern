/** Keep the native wire vocabulary and projection augmentations on one shared owner. */
export * from '@deepseek-ai/dsh-api-session-controller/types'

import type {ContentBlock,MessageSource} from 'dsh-nexttavern-native-llm'
import type {NativeAuthorMessageDataV1, SessionId} from 'dsh-nexttavern-native-session/types'
import type {MessageSourceMaterialV1} from '../../llm/src/types.js'

export interface SessionMigrateLegacySessionRequest {
  readonly sessionId: SessionId
  readonly expectedRevision?: string
}

export type SessionMigrateLegacySessionValue =
  | {readonly status: 'current'}
  | {readonly status: 'migration-required'; readonly revision: string}

export interface SessionPurgeArchivedConversationRequest {
  readonly sessionId: SessionId
}

export interface SessionPurgeArchivedConversationValue {
  readonly ok: true
}

export interface TavernArchivePurgeService {
  assertNativeDeletionAllowed(sessionId: string): Promise<void>
  purge(sessionId: string): Promise<void>
  assertAvailable(sessionId: string): void
  withForkSource?<Result>(sessionId: string, work: () => Promise<Result>): Promise<Result>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    'session/migration-failed': {readonly sessionId: SessionId; readonly reason?: 'source-changed' | 'unavailable'}
    'session/purge-unavailable': Record<string, never>
    'session/purge-failed': { readonly reason?: string }
  }
}

export interface AuthorUserInput {
  readonly operationId:string
  readonly producer:string
  readonly origin:string
  readonly text:string
  readonly messageData?:NativeAuthorMessageDataV1
  assertCurrent():void
}

export interface UserSourceOperationInput {
  readonly content:readonly ContentBlock[]
  readonly source:MessageSource
  readonly isEdit:boolean
  readonly signal:AbortSignal
  /** Read inside the Source FIFO before processing a duplicate prompt RPC.
   * Final publication still performs its own synchronous duplicate check. */
  readonly alreadyAccepted?:()=>boolean
}
export interface UserSourceOperationResult {
  readonly content:readonly ContentBlock[]
  readonly material?:MessageSourceMaterialV1
}
/** The actual Source owner encloses publication in its existing FIFO. The
 * callback creates/persists Native identity only after preparation. An async
 * publication retains the Source FIFO until its Native flush finishes. */
export interface UserSourceOperation {
  admit(input:UserSourceOperationInput,publish:(result:UserSourceOperationResult)=>void|Promise<void>):Promise<void>
}
