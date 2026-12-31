/** Discover inert audio references; selection owns embedded bytes and live URLs. */
import {htmlLiteralsV1,scriptLiteralsV1} from './roleplay-source-music-parser.mjs'
import {decodeEmbeddedMedia,visitCardMedia} from './roleplay-source-media.js'
import {libraryArchiveName} from './tavern-library-input.js'
import {recordSha256} from './roleplay-data.js'
import type {NextTavernCardData} from './nexttavern-card.js'
import type {TavernResource,createTavernLibrary} from './tavern-library.js'
import type {ResourceSession} from './roleplay-resource-bridge-types.js'

export interface SourceMusicDataV1 {
  sourceHash:string
  importId:string
  data:NextTavernCardData
}
export interface SourceMusicCandidateV1 {
  candidateId:string
  name:string
  type:string
  carrier:'asset'|'html'|'script'
  position:string
  storage:'embedded'|'remote'|'unresolved'
  reason?:string
}
export interface SourceRemoteAudioV1 {id:string;name:string;type:string;url:string}
interface LocatedMusic {
  candidate:SourceMusicCandidateV1
  uri:string
}
const audioData=/^data:(audio\/[a-z0-9.+-]+)((?:;[^,]*)?),(.*)$/is
const remoteAudioTypes:Readonly<Record<string,string>>={
  mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac',
  flac:'audio/flac',opus:'audio/ogg',webm:'audio/webm',
}
function discover(data:NextTavernCardData):LocatedMusic[] {
  const found:LocatedMusic[]=[]
  const add=(uri:string,carrier:SourceMusicCandidateV1['carrier'],position:string,name?:string,
    audioSink=false,hint?:string)=>{
    uri=uri.trim()
    const match=audioData.exec(uri)
    let remote=false,pathType:string|undefined
    if(!match)try {
      const url=new URL(uri)
      remote=/^https?:$/.test(url.protocol)&&!!url.hostname
      if(remote)pathType=remoteAudioTypes[url.pathname.split('.').at(-1)!.toLowerCase()]
    }catch {}
    const type=match?.[1]?.toLowerCase()??hint??pathType??(audioSink?'audio/unknown':undefined)
    if(!type)return
    const storage=match?'embedded':remote?'remote':'unresolved'
    found.push({uri,candidate:{candidateId:recordSha256([carrier,position]),
      name:name??`角色卡音频 ${found.length+1}`,type,carrier,position,storage,
      ...(storage==='unresolved'?{reason:'音频地址缺少可用的 HTTP/S、内嵌数据或资源映射；请在原卡中补全地址。'}:{})}})
  }
  const script=(source:string,position:string)=>{
    for(const literal of scriptLiteralsV1(source,position))add(literal.value,literal.carrier,literal.position,
      literal.name,literal.audioSink,literal.typeHint)
  }
  const html=(source:string,position:string)=>{
    for(const literal of htmlLiteralsV1(source,position))add(literal.value,literal.carrier,literal.position,
      literal.name,literal.audioSink,literal.typeHint)
  }
  visitCardMedia(data,{kind:'audio',extensions:remoteAudioTypes,text:html,script,
    asset:(uri,position,name,declared,hint)=>add(uri,'asset',position,name,declared,hint)})
  return found
}

export function createSourceMusicV1(deps:{
  read(session:ResourceSession):SourceMusicDataV1|null
  /** InputState owns the complete Source read and discovery lifetime. */
  capture<T>(session:ResourceSession,build:()=>T):T
  libraryFor(session:ResourceSession):ReturnType<typeof createTavernLibrary>
}) {
  const catalog=(session:ResourceSession)=>deps.capture(session,()=>{
    const source=deps.read(session)
    return source?{sourceHash:source.sourceHash,importId:source.importId,items:discover(source.data)}:null
  })
  return {
    list(session:ResourceSession) {
      const current=catalog(session)
      return {sourceHash:current?.sourceHash??null,candidates:current?.items.map(item=>item.candidate)??[]}
    },
    async select(session:ResourceSession,sourceHash:string,candidateId:string):Promise<TavernResource|SourceRemoteAudioV1> {
      const current=catalog(session)
      if(!current||current.sourceHash!==sourceHash)throw Error('角色卡来源已变化，请刷新音乐列表后重新选择。')
      const item=current.items.find(value=>value.candidate.candidateId===candidateId)
      if(!item)throw Error('角色卡音频已不存在，请刷新音乐列表。')
      if(item.candidate.storage==='unresolved')throw Error(item.candidate.reason!)
      if(item.candidate.storage==='remote')return {id:recordSha256([current.sourceHash,candidateId]),
        name:item.candidate.name,type:item.candidate.type,url:item.uri}
      const match=audioData.exec(item.uri)!
      const bytes=decodeEmbeddedMedia(match[2]!,match[3]!)
      const name=libraryArchiveName(item.candidate.name,'角色卡音频-'+candidateId.slice(0,16))
      return deps.libraryFor(session).archive({name,type:item.candidate.type,bytes,
        source:{kind:'source-media-v1',sessionId:session.id,importId:current.importId,
          sourceHash:current.sourceHash,candidateId}})
    },
  }
}
