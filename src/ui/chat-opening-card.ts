import type * as ReactAPI from 'react'
import {createOpeningPanel} from './opening-panel.js'
import type {OpeningSourceView} from './opening-panel.js'
import type {PrepareOpeningSource} from './reader-submission-handoff.js'

interface ChatOpeningCardDependencies {
  React:typeof ReactAPI
  jsonFetch<T>(url:string,init?:RequestInit):Promise<T>
  toast(text:string):void
  invalidateState(sessionId:string):void
  prepareSource?:PrepareOpeningSource
}
export function createChatOpeningCard({React,jsonFetch,toast,invalidateState,prepareSource}:ChatOpeningCardDependencies) {
  const Opening = createOpeningPanel({React,jsonFetch,toast,prepareSource})
  return function ChatOpeningCard({sessionId,openingSource,refreshToken}:{
    sessionId:string | null;openingSource:OpeningSourceView | null;refreshToken:number
  }) {
    const [dismissed,setDismissed] = React.useState('')
    React.useEffect(() => {
      setDismissed('')
      const restore = () => setDismissed('')
      window.addEventListener('dsh-roleplay-view-activated',restore)
      return () => window.removeEventListener('dsh-roleplay-view-activated',restore)
    },[sessionId])
    if (!sessionId || !openingSource) return null
    const key=JSON.stringify([sessionId,openingSource.importId,openingSource.rawSha256,openingSource.transactionId])
    if(dismissed===key)return null
    return React.createElement('div',{className:'dsh-rp-chat-opening-window'},
      React.createElement(Opening,{key,sessionId,refreshToken,
        presentation:'card',expectedSource:openingSource,onDismiss:() => setDismissed(key),
        onCompleted:() => {setDismissed(key);invalidateState(sessionId)}}))
  }
}
