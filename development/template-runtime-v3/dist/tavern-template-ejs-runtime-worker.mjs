import{parentPort,workerData,receiveMessageOnPort}from"node:worker_threads";import{createRequire}from"node:module";import{readFileSync}from"node:fs";function appendStableJson(item,write,objectField=false,writeEncoded){if(item===void 0){write("null");return}if(item===null||typeof item!=="object"){const scalar=JSON.stringify(item);write(scalar===void 0?objectField?"undefined":"":scalar);return}if(writeEncoded?.(item))return;if(Array.isArray(item)){write("[");const length=item.length;for(let index=0;index<length;index++){if(index)write(",");if(index in item)appendStableJson(item[index],write,false,writeEncoded)}write("]");return}const record=item;const keys=Object.keys(record);if(keys.length>32)keys.sort();else for(let index=1;index<keys.length;index++){const key=keys[index];let slot=index;while(slot&&keys[slot-1]>key){keys[slot]=keys[slot-1];slot--}keys[slot]=key}write("{");let first=true;for(const key of keys){const value=record[key];if(value===void 0)continue;if(!first)write(",");first=false;write(JSON.stringify(key));write(":");appendStableJson(value,write,true,writeEncoded)}write("}")}function stableJson(value){if(value===void 0)return"null";if(value===null||typeof value!=="object")return JSON.stringify(value);const chunks=[];appendStableJson(value,fragment=>{chunks.push(fragment)});return chunks.join("")}import{createHash,randomUUID}from"node:crypto";function sha256(text){const hash=createHash("sha256");return(Buffer.isBuffer(text)?hash.update(text):hash.update(String(text??""),"utf8")).digest("hex")}function recordSha256(value){return hashRecord(value)}function hashRecord(value,encoded,measured){if(measured)measured.bytes=0;if(value===void 0)return"missing";const hash=createHash("sha256");const update=part=>{if(measured)measured.bytes+=Buffer.byteLength(part);hash.update(part)};const fragments=[];let length=0,used=0;const flush=()=>{if(!length)return;fragments.length=used;update(fragments.join(""));used=0;length=0};appendStableJson(value,fragment=>{if(fragment.length>=65536){flush();update(fragment);return}if(length+fragment.length>65536)flush();fragments[used++]=fragment;length+=fragment.length},false,encoded&&(item=>{const bytes2=encoded(item);if(!bytes2)return false;flush();update(bytes2);return true}));flush();return hash.digest("hex")}import{createHash as createHash2}from"node:crypto";import{types}from"node:util";var MVU_SCHEMA_BOUNDS=Object.freeze({sourceBytes:1048576,programBytes:4194304,scripts:64,syntaxTokens:64e3,syntaxDepth:128,inputBytes:8388608,outputBytes:2097152,valuesBytes:1048576,dataNodes:32e3,dataDepth:32,arrayLength:4096,evaluationNodes:131072,evaluationDepth:66,traceSteps:64,vmMemoryBytes:134217728,vmStackBytes:1048576,vmDeadlineMs:2e3,parentDeadlineMs:5e3});var MVU_SCHEMA_LIBRARY_PINS=Object.freeze({zod:{packageName:"zod",version:"4.4.3",globalName:"z"},lodash:{packageName:"lodash",version:"4.18.1",globalName:"_"},"mvu-201":{packageName:"nexttavern-mvu-201-core",version:"0.201.0-008f1551",globalName:"NextTavernMvu201"},"mvu-196":{packageName:"nexttavern-mvu-196-core",version:"0.196.0-d03b7dc8",globalName:"NextTavernMvu196"}});var own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);function fail(code){throw Error(code)}var object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);var executionCloneBounds=Object.freeze({bytes:16777216,nodes:MVU_SCHEMA_BOUNDS.evaluationNodes,depth:MVU_SCHEMA_BOUNDS.evaluationDepth,arrayLength:MVU_SCHEMA_BOUNDS.arrayLength});var sourceMaterialBounds=Object.freeze({bytes:67108864,nodes:524288,depth:96,arrayLength:MVU_SCHEMA_BOUNDS.arrayLength});var descriptorCloneBounds=Object.freeze({...sourceMaterialBounds,nodes:1048576,arrayLength:131072});function cloneBudget(maxBytes,recordBounds,maximum){const depth=recordBounds?.depth??64,nodes=recordBounds?.nodes??64e3,arrayLength=recordBounds?.arrayLength??MVU_SCHEMA_BOUNDS.arrayLength;if(!Number.isSafeInteger(depth)||depth<1||depth>maximum.depth||!Number.isSafeInteger(nodes)||nodes<1||nodes>maximum.nodes||!Number.isSafeInteger(arrayLength)||arrayLength<1||arrayLength>maximum.arrayLength||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>maximum.bytes)fail("SCHEMA_DATA_LIMIT");return{depth,nodes,arrayLength}}var codeSourceEncoding=new Set(["native-mvu-author-compilation-input-v2","native-mvu-author-schema-program-v2"]);function sourceSlot(record,key){return key==="source"&&codeSourceEncoding.has(Object.getOwnPropertyDescriptor(record,"encoding")?.value)}function materialSlot(record,source){if(source||Object.getOwnPropertyDescriptor(record,"encoding")?.value==="native-mvu-schema-story-source-frame-v1")return true;if(!own(record,"ownerSessionId")||!own(record,"sourceNativeCutSha256"))return false;if(Object.getOwnPropertyDescriptor(record,"schemaVersion")?.value===4&&own(record,"values")&&own(record,"context"))return true;const input=Object.getOwnPropertyDescriptor(record,"input")?.value;if(input&&typeof input==="object"&&!types.isProxy(input)){const encoding=Object.getOwnPropertyDescriptor(input,"encoding")?.value;return encoding==="native-mvu-author-schema-phase-input-v4"||encoding==="native-mvu-author-schema-phase-input-v4-scope-ref-v2"}return false}var authorDataSlots=new Set(["values","context","variables","commands","operations"]);function authorDataSlot(key){return authorDataSlots.has(key)}function measureText(value){let raw=value.length,extra=2;for(let index=0;index<value.length;index++){const code=value.charCodeAt(index);if(code<128){if(code===34||code===92)extra++;else if(code<32)extra+=code===8||code===9||code===10||code===12||code===13?1:5}else if(code<2048)raw++;else{raw+=2;if(code>=55296&&code<=57343){const low=value.charCodeAt(index+1);if(code<=56319&&low>=56320&&low<=57343)index++;else extra+=3}}}return{raw,extra}}function clone(input,maxBytes,maxDepth,maxNodes,materials,capture,maxArrayLength=MVU_SCHEMA_BOUNDS.arrayLength,measured){const ancestors=new Set;let nodes=0,bytes2=0,syntax=0;const count=value=>{if(capture)bytes2+=Buffer.byteLength(value,"utf8");else{const reusable=value.length>=256?measured?.longText:void 0;let size=reusable?.get(value);if(!size){size=measureText(value);reusable?.set(value,size)}bytes2+=size.raw;syntax+=size.extra}if(bytes2>maxBytes)fail("SCHEMA_DATA_BYTE_LIMIT")};function visit(value,depth,source=false,sourceData=true,prior){if(++nodes>maxNodes)fail("SCHEMA_DATA_NODE_LIMIT");if(depth>maxDepth)fail("SCHEMA_DATA_DEPTH_LIMIT");if(value===null||typeof value==="boolean"){if(!capture)syntax+=value===false?5:4;return value}if(typeof value==="string"){count(value);return value}if(typeof value==="number"){if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)fail("SCHEMA_NUMBER_LIMIT");if(!capture)syntax+=String(value).length;return Object.is(value,-0)?0:value}if(typeof value!=="object")fail("SCHEMA_NON_JSON_VALUE");if(types.isProxy(value))fail("SCHEMA_PROXY_VALUE");if(ancestors.has(value))fail("SCHEMA_CYCLIC_VALUE");const array=Array.isArray(value),prototype=Object.getPrototypeOf(value);if(array?prototype!==Array.prototype:prototype!==Object.prototype&&prototype!==null)fail("SCHEMA_OBJECT_PROTOTYPE");const keys=Object.getOwnPropertyNames(value);if(keys.length>maxNodes-nodes+1)fail("SCHEMA_DATA_NODE_LIMIT");if(Object.getOwnPropertySymbols(value).length)fail("SCHEMA_NON_JSON_VALUE");ancestors.add(value);let result2;if(!capture){const length=array?value.length:keys.length;syntax+=2+Math.max(0,length-1);if(!array)syntax+=length}if(array){const length=value.length;if(length>maxArrayLength)fail("SCHEMA_ARRAY_LIMIT");if(keys.some(key=>key!=="length"&&(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=length)))fail("SCHEMA_ARRAY_PROPERTY");const base=Array.isArray(prior)&&prior.length===length?prior:void 0;result2=base??[];for(let index=0;index<length;index++){const descriptor=Object.getOwnPropertyDescriptor(value,index);if(!descriptor||!own(descriptor,"value")||!descriptor.enumerable)fail("SCHEMA_NON_JSON_VALUE");const child=visit(descriptor.value,depth+1,false,sourceData,base?.[index]);if(result2===base){if(child===base[index])continue;result2=base.slice(0,index)}result2.push(child)}}else{if(keys.length>1)capture?.keyOrder?.push(keys);const priorKeys=object(prior)?Object.keys(prior):void 0;const base=priorKeys?.length===keys.length&&keys.every((key,i)=>key===priorKeys[i])?prior:void 0;result2=base??{};for(const key of keys){count(key);const descriptor=Object.getOwnPropertyDescriptor(value,key);if(!own(descriptor,"value")||!descriptor.enumerable)fail("SCHEMA_NON_JSON_VALUE");let child;if(sourceData&&materials&&key==="material"&&materialSlot(value,source)){child=materials.replace(descriptor.value);syntax+=child.length+2}else{child=visit(descriptor.value,depth+1,sourceData&&materials!==void 0&&sourceSlot(value,key),sourceData&&(materials===void 0||!authorDataSlot(key)),base?.[key])}if(result2===base){if(child===base[key])continue;result2={...base}}Object.defineProperty(result2,key,{value:child,enumerable:true,writable:true,configurable:true})}}ancestors.delete(value);if(capture&&result2!==prior)Object.freeze(result2);return result2}const result=visit(input,0,false,true,capture?.previous);if(capture)capture.nodes=nodes;else{const wireBytes=bytes2+syntax;if(wireBytes>maxBytes)fail("SCHEMA_DATA_BYTE_LIMIT");if(measured)measured.bytes=wireBytes}return result}function cloneSchemaData(input,maxBytes,recordBounds){const{depth,nodes,arrayLength}=cloneBudget(maxBytes,recordBounds,executionCloneBounds);return clone(input,maxBytes,depth,nodes,void 0,void 0,arrayLength)}function schemaTextSha256(text){if(typeof text!=="string")fail("SCHEMA_TEXT_REQUIRED");return createHash2("sha256").update(text,"utf8").digest("hex")}var TEMPLATE_LIMITS_V1=Object.freeze({sourceChars:16384,outputChars:65536,snapshotBytes:4194304,snapshotNodes:65536,snapshotDepth:32,workerInputBytes:8388608,workerInputNodes:131072,workerInputDepth:48,outputBytes:262144,dataArrayElements:4096,vmMemoryBytes:16*1024*1024,vmStackBytes:512*1024,vmDeadlineMs:250,parentDeadlineMs:1500,readDependencies:128,activationProposals:64,helperCalls:4096,randomCalls:4096,loreBindings:4096,variablePathBytes:4096,variablePathDepth:48,helperArgumentBytes:65536,promiseJobs:4096,templateEvaluations:128,cumulativeSourceBytes:262144,cumulativeCompiledBytes:262144,cumulativeOutputBytes:262144,injectionScheduleActions:128,injectionHandles:256,injectionEffects:512,injectionInputBytes:67108864,injectionPromptChars:16384,injectionIds:128});var TemplateRefusalV1=class extends Error{constructor(diagnostic){super(diagnostic.code);this.diagnostic=diagnostic}};function templateFail(code,pointer2=null,limit=null){throw new TemplateRefusalV1({schemaVersion:1,code,sourcePointer:pointer2,limit})}var templateObject=value=>!!value&&typeof value==="object"&&!Array.isArray(value);var templateHash=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);var templateId=value=>typeof value==="string"&&value.length>0&&Buffer.byteLength(value,"utf8")<=256;function templateExact(value,keys){if(!templateObject(value)||Object.keys(value).length!==keys.length||Object.keys(value).some(key=>!keys.includes(key))){templateFail("TEMPLATE_RECORD_SHAPE")}}function freezeTemplateData(value){if(value&&typeof value==="object"){for(const child of Object.values(value))freezeTemplateData(child);Object.freeze(value)}return value}function cloneTemplateEnvelopeV1(input,fields){try{return cloneSchemaData(input,TEMPLATE_LIMITS_V1[fields.bytes],{nodes:TEMPLATE_LIMITS_V1[fields.nodes],depth:TEMPLATE_LIMITS_V1[fields.depth]})}catch(error){const code=error instanceof Error?error.message:"";const field=code==="SCHEMA_DATA_BYTE_LIMIT"?fields.bytes:code==="SCHEMA_DATA_NODE_LIMIT"?fields.nodes:code==="SCHEMA_DATA_DEPTH_LIMIT"?fields.depth:code==="SCHEMA_ARRAY_LIMIT"?"dataArrayElements":void 0;if(field)templateFail("TEMPLATE_INPUT_LIMIT",null,{field,observed:null,maximum:TEMPLATE_LIMITS_V1[field]});templateFail("TEMPLATE_INPUT_INVALID")}}var scopes=["card","chat","message","script","global","initial","cache","preset"];var integer=value=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0;var pointer=value=>typeof value==="string"&&value.startsWith("/")&&Buffer.byteLength(value,"utf8")<=4096&&!/~(?![01])/.test(value);function createTemplateLoreHashesV1(lore){const bytes2=Buffer.from(stableJson(lore));return{loreSha256:sha256(bytes2),snapshotSha256:body=>hashRecord(body,value=>value===lore?bytes2:void 0)}}function readSnapshotData(input){const value=cloneTemplateEnvelopeV1(input,{bytes:"snapshotBytes",nodes:"snapshotNodes",depth:"snapshotDepth"});templateExact(value,["schemaVersion","encoding","authority","sessionId","branchId","revision","turnId","attemptId","packageSha256","sourceSnapshotSha256","stateSnapshotSha256","defaultVariableScope","scopes","scopesSha256","lore","loreSha256","clockEpochMs","randomSeed","randomSeedSha256","snapshotSha256",...templateObject(value)&&Object.hasOwn(value,"worldInfo")?["worldInfo"]:[]]);if(value.schemaVersion!==1||value.encoding!=="owned-template-frozen-snapshot-v1"||value.authority!=="consumer-data-only"||!integer(value.revision))templateFail("TEMPLATE_SNAPSHOT_INVALID");for(const key of["sessionId","branchId","turnId","attemptId"])if(!templateId(value[key]))templateFail("TEMPLATE_SNAPSHOT_INVALID");for(const key of["packageSha256","sourceSnapshotSha256","stateSnapshotSha256","scopesSha256","loreSha256","randomSeedSha256","snapshotSha256"])if(!templateHash(value[key]))templateFail("TEMPLATE_SNAPSHOT_HASH");if(!scopes.includes(value.defaultVariableScope)||!Array.isArray(value.scopes))templateFail("TEMPLATE_SCOPE_INVALID");const known=new Set;for(const row of value.scopes){templateExact(row,["scope","ownerId","versionSha256","values","valuesSha256"]);if(!scopes.includes(row.scope)||known.has(String(row.scope))||!templateId(row.ownerId)||!templateHash(row.versionSha256)||!templateObject(row.values)||!templateHash(row.valuesSha256)||recordSha256(row.values)!==row.valuesSha256)templateFail("TEMPLATE_SCOPE_INVALID");known.add(String(row.scope))}if(!Array.isArray(value.lore)||value.lore.length>TEMPLATE_LIMITS_V1.loreBindings)templateFail("TEMPLATE_LORE_LIMIT");const keys=new Set,entries=new Set;for(const row of value.lore){const hasLookup=templateObject(row)&&Object.hasOwn(row,"lookup");const hasDiagnostic=templateObject(row)&&Object.hasOwn(row,"readDiagnostic");const hasWorldInfo=templateObject(row)&&Object.hasOwn(row,"worldInfo");templateExact(row,["key","bookId","entryId","sourcePointer","sourceSnapshotSha256","content","contentSha256","activationAllowed",...hasLookup?["lookup"]:[],...hasDiagnostic?["readDiagnostic"]:[],...hasWorldInfo?["worldInfo"]:[]]);if(!templateId(row.key)||row.key.startsWith("missing-query-")||keys.has(row.key)||!templateId(row.bookId)||!templateHash(row.entryId)||entries.has(row.entryId)||!pointer(row.sourcePointer)||row.sourceSnapshotSha256!==value.sourceSnapshotSha256||typeof row.content!=="string"||!templateHash(row.contentSha256)||schemaTextSha256(row.content)!==row.contentSha256||typeof row.activationAllowed!=="boolean")templateFail("TEMPLATE_LORE_INVALID");keys.add(row.key);entries.add(row.entryId);if(hasLookup){templateExact(row.lookup,["world","title","uid"]);if(typeof row.lookup.world!=="string"||Buffer.byteLength(row.lookup.world,"utf8")>512||typeof row.lookup.title!=="string"||Buffer.byteLength(row.lookup.title,"utf8")>4096||row.lookup.uid!==null&&!integer(row.lookup.uid))templateFail("TEMPLATE_LORE_LOOKUP_INVALID")}if(hasDiagnostic){templateExact(row.readDiagnostic,["code","projectionSha256"]);if(typeof row.readDiagnostic.code!=="string"||!/^[A-Z][A-Z0-9_]{0,95}$/.test(row.readDiagnostic.code)||!templateHash(row.readDiagnostic.projectionSha256))templateFail("TEMPLATE_LORE_DIAGNOSTIC_INVALID")}if(hasWorldInfo){const entry=row.worldInfo;if(!templateObject(entry)||!integer(entry.uid)||typeof entry.world!=="string"||typeof entry.comment!=="string"||entry.content!==null&&typeof entry.content!=="string"||!Array.isArray(entry.decorators)||!Array.isArray(entry.key)||!Array.isArray(entry.keysecondary)||typeof entry.order!=="number"||typeof entry.position!=="number"||typeof entry.depth!=="number"||typeof entry.disable!=="boolean"||typeof entry.constant!=="boolean"||typeof entry.vectorized!=="boolean")templateFail("TEMPLATE_WORLD_INFO_INVALID")}}if(Object.hasOwn(value,"worldInfo")){const catalog=value.worldInfo;templateExact(catalog,["schemaVersion","encoding","books","bindings","defaultBookId","authorsNoteDepth"]);if(catalog.schemaVersion!==1||catalog.encoding!=="source-world-info-catalog-v1"||!Array.isArray(catalog.books)||catalog.defaultBookId!==null&&!templateId(catalog.defaultBookId)||!integer(catalog.authorsNoteDepth))templateFail("TEMPLATE_WORLD_INFO_CATALOG_INVALID");for(const book of catalog.books){templateExact(book,["bookId","world"]);if(!templateId(book.bookId)||typeof book.world!=="string")templateFail("TEMPLATE_WORLD_INFO_CATALOG_INVALID")}const bindings=catalog.bindings;templateExact(bindings,["character","global","persona","characterExtra","chat"]);for(const key of["character","global","characterExtra"])if(!Array.isArray(bindings[key])||!bindings[key].every(templateId))templateFail("TEMPLATE_WORLD_INFO_CATALOG_INVALID");for(const key of["persona","chat"])if(bindings[key]!==null&&!templateId(bindings[key]))templateFail("TEMPLATE_WORLD_INFO_CATALOG_INVALID")}if(typeof value.clockEpochMs!=="number"||!Number.isSafeInteger(value.clockEpochMs)||Math.abs(value.clockEpochMs)>864e13||!templateId(value.randomSeed)||schemaTextSha256(value.randomSeed)!==value.randomSeedSha256){templateFail("TEMPLATE_DETERMINISM_INVALID")}return value}function validateTemplateSnapshotV1(input){const snapshot=readSnapshotData(input);if(recordSha256(snapshot.scopes)!==snapshot.scopesSha256)templateFail("TEMPLATE_SNAPSHOT_COMPONENT_HASH");const hashes=createTemplateLoreHashesV1(snapshot.lore);if(hashes.loreSha256!==snapshot.loreSha256)templateFail("TEMPLATE_SNAPSHOT_COMPONENT_HASH");const{snapshotSha256,...body}=snapshot;if(hashes.snapshotSha256(body)!==snapshotSha256)templateFail("TEMPLATE_SNAPSHOT_HASH");return freezeTemplateData(snapshot)}var lookups=new WeakMap;function templateLookups(snapshot){const old=lookups.get(snapshot);if(old)return old;const data={lore:new Map(snapshot.lore.map(row=>[row.key,row])),scopes:new Map(snapshot.scopes.map(row=>[row.scope,row]))};if(Object.isFrozen(snapshot)&&Object.isFrozen(snapshot.lore)&&Object.isFrozen(snapshot.scopes))lookups.set(snapshot,data);return data}function templateLoreBindingV1(snapshot,key){return templateLookups(snapshot).lore.get(key)}var forbiddenVariableKeys=new Set(["__proto__","prototype","constructor"]);var templateVariableKeyV1=key=>key===null||typeof key==="string"&&Buffer.byteLength(key,"utf8")<=TEMPLATE_LIMITS_V1.variablePathBytes;function variablePath(key){if(!templateVariableKeyV1(key))templateFail("TEMPLATE_VARIABLE_PATH_INVALID");const parts=[];let index=0,expectName=true;const add=part=>{if(forbiddenVariableKeys.has(part)||parts.length>=TEMPLATE_LIMITS_V1.variablePathDepth)templateFail("TEMPLATE_VARIABLE_PATH_INVALID");parts.push(part)};while(index<key.length){if(key[index]==="."){if(expectName)add("");index++;expectName=true;if(index===key.length)add("");continue}if(key[index]==="["){index++;const quote=key[index];let part="";if(quote==='"'||quote==="'"){index++;let closed=false;while(index<key.length){const char=key[index++];if(char===quote){closed=true;break}if(char==="\\"){if(index>=key.length)templateFail("TEMPLATE_VARIABLE_PATH_INVALID");part+=key[index++]}else part+=char}if(!closed)templateFail("TEMPLATE_VARIABLE_PATH_INVALID")}else{const start3=index;while(index<key.length&&key[index]!=="]")index++;part=key.slice(start3,index);if(part!==""&&!/^-?\d+(?:\.\d+)?$/.test(part))templateFail("TEMPLATE_VARIABLE_PATH_INVALID")}if(key[index++]!=="]")templateFail("TEMPLATE_VARIABLE_PATH_INVALID");add(part);expectName=false;if(index<key.length&&key[index]!=="."&&key[index]!=="[")templateFail("TEMPLATE_VARIABLE_PATH_INVALID");continue}const start2=index;while(index<key.length&&key[index]!=="."&&key[index]!=="["){if(key[index]==="]")templateFail("TEMPLATE_VARIABLE_PATH_INVALID");index++}add(key.slice(start2,index));expectName=false}return parts}function templateVariableValueV1(snapshot,key,scope){const row=templateLookups(snapshot).scopes.get(scope??"");if(!row)templateFail("TEMPLATE_SCOPE_UNAVAILABLE");if(!templateVariableKeyV1(key))templateFail("TEMPLATE_VARIABLE_PATH_INVALID");if(key===null)return{present:true,value:row.values};if(forbiddenVariableKeys.has(key))templateFail("TEMPLATE_VARIABLE_PATH_INVALID");if(Object.hasOwn(row.values,key))return{present:true,value:row.values[key]};const parts=variablePath(key);let value=row.values;if(!parts.length)return{present:false,value:null};for(const part of parts){if(value===null||typeof value!=="object"||!Object.hasOwn(value,part))return{present:false,value:null};value=value[part]}return{present:true,value}}function templateReadV1(snapshot,kind,key,scope,purpose){if(kind==="variable"){const row2=templateLookups(snapshot).scopes.get(scope??"");if(!row2)templateFail("TEMPLATE_SCOPE_UNAVAILABLE");const result=templateVariableValueV1(snapshot,key,scope);return{kind,purpose,scope:row2.scope,ownerId:row2.ownerId,key,present:result.present,versionSha256:row2.versionSha256,valueSha256:result.present?recordSha256(result.value):null,entryId:null,sourcePointer:null}}if(key===null){if(purpose!=="metadata-read")templateFail("TEMPLATE_LORE_INVALID");return{kind,purpose,scope:null,ownerId:null,key,present:true,versionSha256:snapshot.sourceSnapshotSha256,valueSha256:snapshot.sourceSnapshotSha256,entryId:null,sourcePointer:null}}const row=templateLoreBindingV1(snapshot,key);return{kind,purpose,scope:null,ownerId:null,key,present:!!row,versionSha256:snapshot.sourceSnapshotSha256,valueSha256:row?purpose==="metadata-read"?snapshot.sourceSnapshotSha256:row.contentSha256:null,entryId:row?.entryId??null,sourcePointer:row?.sourcePointer??null}}function templateActivationV1(snapshot,key,mode){const row=templateLoreBindingV1(snapshot,key);if(!row||(mode?!row.worldInfo:!row.activationAllowed))return null;return{schemaVersion:1,kind:"activate-lore-entry",entryId:row.entryId,bookId:row.bookId,sourcePointer:row.sourcePointer,contentSha256:row.contentSha256,sourceSnapshotSha256:row.sourceSnapshotSha256,baseSnapshotSha256:snapshot.snapshotSha256,branchId:snapshot.branchId,turnId:snapshot.turnId,attemptId:snapshot.attemptId,...mode?{mode}:{}}}function validateTemplateInjectionEffectsV1(input){if(!Array.isArray(input)||!input.length||input.length>TEMPLATE_LIMITS_V1.injectionEffects){templateFail("TEMPLATE_INJECTION_EFFECT_INVALID")}let last=-1;for(const item of input){if(!templateObject(item)||!integer(item.ordinal)||item.ordinal<=last||item.ordinal>=TEMPLATE_LIMITS_V1.injectionEffects)templateFail("TEMPLATE_INJECTION_EFFECT_INVALID");last=item.ordinal;if(item.kind==="named-upsert"){templateExact(item,["ordinal","kind","key","uid","prompt","order","sticky"]);if(typeof item.key!=="string"||item.key.length>256||!templateId(item.uid)||typeof item.prompt!=="string"||item.prompt.length>TEMPLATE_LIMITS_V1.injectionPromptChars||typeof item.order!=="number"||!Number.isFinite(item.order)||typeof item.sticky!=="number"||!Number.isFinite(item.sticky))templateFail("TEMPLATE_INJECTION_EFFECT_INVALID")}else if(item.kind==="batch-created"){templateExact(item,["ordinal","kind","batchOrdinal","once","ids"]);if(!integer(item.batchOrdinal)||item.batchOrdinal>=TEMPLATE_LIMITS_V1.injectionHandles||typeof item.once!=="boolean"||!Array.isArray(item.ids)||item.ids.length>TEMPLATE_LIMITS_V1.injectionIds||item.ids.some(id=>!templateId(id)))templateFail("TEMPLATE_INJECTION_EFFECT_INVALID")}else if(item.kind==="register"){templateExact(item,["ordinal","kind","prompt"]);templateExact(item.prompt,["id","position","depth","role","content","should_scan","once","batchOrdinal","callbackOrdinal"]);const row=item.prompt;if(!templateId(row.id)||!["in_chat","none"].includes(String(row.position))||!integer(row.depth)||row.depth>65536||!["system","user","assistant"].includes(String(row.role))||typeof row.content!=="string"||row.content.length>TEMPLATE_LIMITS_V1.injectionPromptChars||typeof row.should_scan!=="boolean"||typeof row.once!=="boolean"||!integer(row.batchOrdinal)||row.batchOrdinal>=TEMPLATE_LIMITS_V1.injectionHandles||row.callbackOrdinal!==null&&(!integer(row.callbackOrdinal)||row.callbackOrdinal>=TEMPLATE_LIMITS_V1.injectionHandles)){templateFail("TEMPLATE_INJECTION_PROMPT_INVALID")}}else if(item.kind==="remove-ids"){templateExact(item,["ordinal","kind","ids","batchOrdinal"]);if(!Array.isArray(item.ids)||item.ids.length>TEMPLATE_LIMITS_V1.injectionIds||item.ids.some(id=>!templateId(id))||item.batchOrdinal!==null&&(!integer(item.batchOrdinal)||item.batchOrdinal>=TEMPLATE_LIMITS_V1.injectionHandles)){templateFail("TEMPLATE_INJECTION_EFFECT_INVALID")}}else templateFail("TEMPLATE_INJECTION_EFFECT_INVALID")}return input}import{createHash as createHash4}from"node:crypto";import lodash from"nexttavern-mvu-lodash";var version="7.0.2";var TAVERN_EJS_COMPILER_PROFILE=Object.freeze({encoding:`st-template-ejs-${version}-source-v1`,version,async:true,client:true,_with:true,localsName:"locals",outputFunctionName:"print",compileDebug:true,rmWhitespace:false,delimiter:"%",openDelimiter:"<",closeDelimiter:">"});var TavernEjsCompileError=class extends Error{code="TEMPLATE_EJS_COMPILE_FAILED";sourcePointer;constructor(sourcePointer){super("TEMPLATE_EJS_COMPILE_FAILED");this.name="TavernEjsCompileError";this.sourcePointer=sourcePointer}};function createTavernEjsSourceCompiler(library){const Template=library.Template;return(template,sourcePointer)=>{let generator;try{generator=new Template(template,TAVERN_EJS_COMPILER_PROFILE);generator.generateSource()}catch{throw new TavernEjsCompileError(sourcePointer)}const functionSource=`(async function(locals,rethrow,include){
var __line=1,__output='';
function __append(value){if(value!==undefined&&value!==null)__output+=value}
function escapeFn(value){return value}
var print=__append;
try { with(locals || {}) {
${generator.source}
} return __output; } catch(error){rethrow(error,${JSON.stringify(sourcePointer)},__line)}
})`;return{profile:TAVERN_EJS_COMPILER_PROFILE,sourcePointer,functionSource}}}var TAVERN_EJS_HOST_GUEST=String.raw`(function(read,open,activate,emit,write,named,regex,fail,captureJSON){
  'use strict';
  const parse=JSON.parse,encode=JSON.stringify,evaluate=eval,apply=Reflect.apply;
  const create=Object.create,freeze=Object.freeze,assign=Object.assign,keys=Reflect.ownKeys;
  const define=Object.defineProperty,defineAll=Object.defineProperties,same=Object.is;
  const descriptors=Object.getOwnPropertyDescriptors,prototype=Object.getPrototypeOf,own=Object.hasOwn;
  const setPrototype=Object.setPrototypeOf,array=Array.isArray,SafeInteger=Number.isSafeInteger;
  const Finite=Number.isFinite,ToNumber=Number,NotANumber=Number.isNaN;
  const Failure=Error,ToString=String,Expression=RegExp,GuestProxy=Proxy;
  const match=RegExp.prototype[Symbol.match];
  const replaceText=String.prototype.replace,functionSource=Function.prototype.toString;
  const expressionSource=Object.getOwnPropertyDescriptor(RegExp.prototype,'source').get;
  const expressionFlags=Object.getOwnPropertyDescriptor(RegExp.prototype,'flags').get;
  const objectPrototype=Object.prototype,arrayPrototype=Array.prototype;
  const capture=parse(captureJSON);
  let effectConsumer=capture.consumer;
  let readerFrame=null;
  let catalog=capture.snapshot.lore;
  let worldInfoAvailable=capture.snapshot.worldInfoAvailable,worldInfoCatalog,worldInfoSettings,worldInfoEntries=create(null);
  let namedWorldInfo=create(null);
  let characterDirectory;
  let presetCatalog=capture.presetCatalog,localsMerge;
  let chatRows=capture.chatRows;
  const chat=()=>{if(chatRows===undefined)reject('TEMPLATE_CHAT_CAPTURE_REQUIRED');return chatRows};
  const roleMatches=(row,role)=>!role||role==='user'&&row.isUser||role==='system'&&row.isSystem
    ||role==='assistant'&&!row.isUser&&!row.isSystem;
  const processedMessage=row=>row===undefined?'':parse(open('chat-message',ToString(row.index)));
  function getChatMessage(index,role){
    const selected=chat().filter(row=>roleMatches(row,role));
    return processedMessage(selected[index>-1?index:selected.length+index]);
  }
  function getChatMessages(startOrCount=chat().length,endOrRole,role){
    let selected=chat();
    if(endOrRole==null)return startOrCount>0?selected.slice(0,startOrCount).map(processedMessage):
      startOrCount<0?selected.slice(startOrCount).map(processedMessage):[];
    if(typeof endOrRole==='string'){
      selected=selected.filter(row=>endOrRole!==''&&roleMatches(row,endOrRole));
      return startOrCount>0?selected.slice(0,startOrCount).map(processedMessage):
        startOrCount<0?selected.slice(startOrCount).map(processedMessage):[];
    }
    if(typeof endOrRole==='number'&&(startOrCount>0||startOrCount<0))
      return selected.filter(row=>roleMatches(row,role)).slice(startOrCount,endOrRole).map(processedMessage);
    return [];
  }
  function matchChatMessages(pattern,options={}){
    const messages=getChatMessages(options.start??-2,options.end,options.role),patterns=array(pattern)?pattern:[pattern];
    return messages.some(text=>options.and?patterns.every(item=>apply(String.prototype.match,text,[item])):
      patterns.some(item=>apply(String.prototype.match,text,[item])));
  }
  function selectCharacter(name){
    if(!name)return {characterId:null,data:parse(open('current-character',''))};
    characterDirectory??=parse(open('character-directory',''));
    const entries=characterDirectory.entries;
    const indexed=entries[name],selected=indexed&&typeof indexed==='object'?indexed:
      entries.find(row=>row.name===name||apply(String.prototype.match,row.name,[name]));
    if(!selected)return null;
    const current=selected.characterId===characterDirectory.currentCharacterId;
    return {characterId:current?null:selected.characterId,
      data:parse(open(current?'current-character':'character-data',selected.characterId))};
  }
  function getCharacterData(name){return selectCharacter(name)?.data??null}
  function getCharacterDefine(name){
    const selected=selectCharacter(name);
    if(!selected)return null;
    const char=selected.data;
    let example=char.mes_example.trim();
    if(example&&example.startsWith('<START>'))example=example.slice(7).trim();
    example=example.replace('<START>','\x60\x60\x60\n\x60\x60\x60');
    if(example&&example.includes('\x60\x60\x60'))example+='\n\x60\x60\x60';
    return {characterId:selected.characterId,data:{name:char.name,description:char.description,personality:char.personality,scenario:char.scenario,
      first_message:char.first_mes,message_example:example,creator_notes:char.data.creator_notes,
      creatorcomment:char.creatorcomment,system_prompt:char.data.system_prompt,
      post_history_instructions:char.data.post_history_instructions,alternate_greetings:char.data.alternate_greetings,
      depth_prompt:char.data.depth_prompt,creator:char.data.creator}};
  }
  const defaultCharacterTemplate='<% if (name) { %><<%- name %>>\n'
    +'<% if (system_prompt) { %>System: <%- system_prompt %>\n<% } %>name: <%- name %>\n'
    +'<% if (personality) { %>personality: <%- personality %>\n<% } %>'
    +'<% if (description) { %>description: <%- description %>\n<% } %>'
    +'<% if (message_example) { %>example:\n<%- message_example %>\n<% } %>'
    +'<% if (depth_prompt) { %>System: <%- depth_prompt %>\n<% } %></<%- name %>><% } %>';
  const presetRows=()=>{
    if(presetCatalog===undefined)reject('TEMPLATE_PRESET_CAPTURE_REQUIRED');
    return presetCatalog.prompts;
  };
  function* getPresetPrompts(){for(const row of presetRows())yield row.name}
  const presetIndex=name=>{
    for(const row of presetRows())if(row.name===name||apply(String.prototype.match,row.name,argumentsList(name)))return row.index;
    return -1;
  };
  const presetContent=index=>index<0?null:parse(open('preset-content',ToString(index)));
  const getPresetPromptsContent=name=>presetContent(presetIndex(name));
  const callbacks=create(null),batches=create(null);
  // Injection filters and regex rules have independent handle sequences. An
  // activation between two filters must not create a gap in their registry.
  const regexCallbacks=create(null);
  let nextRegexCallback=0,nextRegexEffect=0;
  let nextBatch=0,nextCallback=0,nextEffect=0,activeRoot=null,lastPointer='';
  let variablesCache,variableMemo=create(null);
  function argumentsList(...values){setPrototype(values,null);return values}
  function reject(code,pointer,line,helper){fail(code,pointer===undefined?lastPointer:pointer,line,helper);throw new Failure(code)}
  function refuseEffect(helper){
    if(effectConsumer==='reader-regex-phase-v1'&&helper==='activateRegex')return;
    if(effectConsumer)reject('READER_TEMPLATE_EFFECT_UNSUPPORTED',
      readerFrame?readerFrame.pointer:lastPointer,undefined,helper);
  }
  function unsupportedEffect(helper){return function(){refuseEffect(helper);unsupported();}}
  function immutable(value){
    if(value&&typeof value==='object'){
      const names=keys(value);for(let i=0;i<names.length;i++)immutable(value[names[i]]);freeze(value);
    }return value;
  }
  immutable(capture);
  function plain(value,names){
    if(!value||typeof value!=='object'||array(value))reject('TEMPLATE_HELPER_ARGUMENT');
    const base=prototype(value);if(base!==objectPrototype&&base!==null)reject('TEMPLATE_HELPER_ARGUMENT');
    const props=descriptors(value),found=keys(props),result=create(null);
    for(let i=0;i<found.length;i++){
      const name=found[i];let allowed=false;
      for(let j=0;j<names.length;j++)if(name===names[j])allowed=true;
      const prop=props[name];
      if(typeof name!=='string'||!allowed||!own(prop,'value')||!prop.enumerable)reject('TEMPLATE_HELPER_ARGUMENT');
      result[name]=prop.value;
    }return result;
  }
  function list(value,maximum){
    if(!array(value)||prototype(value)!==arrayPrototype)reject('TEMPLATE_INJECTION_ARGUMENT');
    const props=descriptors(value),names=keys(props),length=props.length.value;
    if(!SafeInteger(length)||length<0||length>maximum||names.length!==length+1)reject('TEMPLATE_INJECTION_ARGUMENT');
    const result=[];setPrototype(result,null);
    for(let i=0;i<length;i++){
      const prop=props[ToString(i)];
      if(!prop||!own(prop,'value')||!prop.enumerable)reject('TEMPLATE_INJECTION_ARGUMENT');
      result[i]=prop.value;
    }return result;
  }
  function id(value){
    if(typeof value!=='string'||!value.length||value.length>256)reject('TEMPLATE_INJECTION_ARGUMENT');return value;
  }
  function wire(value){
    if(value&&typeof value==='object'){
      setPrototype(value,null);const names=keys(value);
      for(let i=0;i<names.length;i++)if(names[i]!=='length')wire(value[names[i]]);
    }return value;
  }
  function effect(body){
    if(nextEffect>=512)reject('TEMPLATE_INJECTION_RESTORE_LIMIT');
    body=wire(body);body.ordinal=nextEffect++;emit(encode(body));
  }
  function remove(ids,batchOrdinal){effect({kind:'remove-ids',ids,batchOrdinal})}
  function uninjectPrompts(ids){
    refuseEffect('uninjectPrompts');
    if(arguments.length!==1)reject('TEMPLATE_HELPER_ARITY');
    const selected=list(ids,128);for(let i=0;i<selected.length;i++)selected[i]=id(selected[i]);
    remove(selected,null);
  }
  function injectPrompts(prompts,options){
    refuseEffect('injectPrompts');
    if(arguments.length<1||arguments.length>2)reject('TEMPLATE_HELPER_ARITY');
    const selected=list(prompts,128),settings=options===undefined?create(null):plain(options,['once']);
    const once=settings.once===undefined?false:settings.once;
    if(typeof once!=='boolean')reject('TEMPLATE_INJECTION_ARGUMENT');
    if(nextBatch>=256)reject('TEMPLATE_INJECTION_RESTORE_LIMIT');
    const batchOrdinal=nextBatch++,ids=[],rows=[];setPrototype(ids,null);setPrototype(rows,null);
    for(let i=0;i<selected.length;i++){
      const row=plain(selected[i],['id','position','depth','role','content','should_scan','filter']);
      const promptId=id(row.id),scan=row.should_scan===undefined?false:row.should_scan;
      if(row.position!=='in_chat'&&row.position!=='none'||!SafeInteger(row.depth)||row.depth<0||row.depth>65536
        ||row.role!=='system'&&row.role!=='user'&&row.role!=='assistant'
        ||typeof row.content!=='string'||row.content.length>16384||typeof scan!=='boolean'
        ||row.filter!==undefined&&typeof row.filter!=='function')reject('TEMPLATE_INJECTION_ARGUMENT');
      let callbackOrdinal=null;
      if(row.filter!==undefined){
        if(nextCallback>=256)reject('TEMPLATE_INJECTION_RESTORE_LIMIT');
        callbackOrdinal=nextCallback++;callbacks[callbackOrdinal]=row.filter;
      }
      ids[i]=promptId;rows[i]={id:promptId,position:row.position,depth:row.depth,role:row.role,content:row.content,
        should_scan:scan,once,batchOrdinal,callbackOrdinal};
    }
    let deleted=false;
    const uninject=()=>{if(deleted)return;deleted=true;remove(ids,batchOrdinal)};
    batches[batchOrdinal]=uninject;
    effect({kind:'batch-created',batchOrdinal,once,ids});
    for(let i=0;i<rows.length;i++)effect({kind:'register',prompt:rows[i]});
    return freeze({uninject});
  }
  function variableOptions(options){
    if(options===undefined)return create(null);
    if(typeof options==='boolean'){const selected=create(null);selected.dryRun=options;return selected}
    if(typeof options==='string'){
      const selected=create(null);
      if(options==='old'||options==='new'||options==='fullcache')selected.results=options;
      else if(options==='nx'||options==='xx'||options==='n'||options==='nxs'||options==='xxs')selected.flags=options;
      else if(options==='cache'||options==='global'||options==='local'||options==='chat'||options==='message'||options==='initial')
        selected.scope=options;
      else reject('TEMPLATE_HELPER_UNSUPPORTED');
      return selected;
    }
    if(!options||typeof options!=='object'||array(options))reject('TEMPLATE_HELPER_UNSUPPORTED');
    return options;
  }
  function messageSelector(value){
    if(!value||typeof value!=='object'||array(value))reject('TEMPLATE_HELPER_UNSUPPORTED');
    const result=create(null),names=keys(value);
    for(let i=0;i<names.length;i++){
      const name=names[i],item=value[name];
      if(name==='role'){
        if(item!=='user'&&item!=='assistant'&&item!=='system'&&item!=='any')reject('TEMPLATE_HELPER_UNSUPPORTED');
      }else if(name==='id'||name==='swipe_id'){
        if(typeof item!=='number'||!Finite(item)||Math.floor(item)!==item)reject('TEMPLATE_HELPER_UNSUPPORTED');
      }else reject('TEMPLATE_HELPER_UNSUPPORTED');
      result[name]=item;
    }
    return result;
  }
  function namedKey(key){
    if(typeof key!=='string'||key.length>256)reject('TEMPLATE_INJECTION_ARGUMENT');return key;
  }
  function injectPrompt(key,prompt,order=100,sticky=0,uid=''){
    refuseEffect('injectPrompt');namedKey(key);
    if(typeof prompt!=='string'||prompt.length>16384||typeof order!=='number'||!Finite(order)
      ||typeof sticky!=='number'||!Finite(sticky)||typeof uid!=='string'||uid.length>256)
      reject('TEMPLATE_INJECTION_ARGUMENT');
    if(!uid)uid=named('uid',encode([key,prompt]));
    effect({kind:'named-upsert',key,uid,prompt,order,sticky});
  }
  function getPromptsInjected(key,postprocess=[],outlet=false){
    namedKey(key);const changes=list(postprocess,128);
    // Even deferred reads require a real captured queue capability.
    let text=named('get',key);
    if(outlet&&changes.length===0)return '{{outletPromptsInjected:'+key+'}}';
    for(let i=0;i<changes.length;i++){
      const change=plain(changes[i],['search','replace']);
      if(typeof change.replace!=='string')reject('TEMPLATE_INJECTION_ARGUMENT');
      text=text.replace(change.search,change.replace);
    }
    return text;
  }
  function regexFlag(value,fallback){
    if(value==null)return fallback;
    if(typeof value!=='boolean')reject('TEMPLATE_REGEX_ARGUMENT');
    return value;
  }
  function regexNumber(value,fallback){
    if(value==null)return fallback;
    if(typeof value!=='number'||!Finite(value))reject('TEMPLATE_REGEX_ARGUMENT');
    return value;
  }
  function activateRegex(pattern,replacement,options){
    refuseEffect('activateRegex');
    if(arguments.length<2||arguments.length>3)reject('TEMPLATE_HELPER_ARITY');
    let patternIdentity;
    if(typeof pattern==='string')patternIdentity=pattern;
    else {
      try{patternIdentity='/'+apply(expressionSource,pattern,argumentsList())+'/'+
        apply(expressionFlags,pattern,argumentsList())}
      catch{reject('TEMPLATE_REGEX_ARGUMENT')}
    }
    if(typeof replacement!=='string'&&typeof replacement!=='function')reject('TEMPLATE_REGEX_ARGUMENT');
    const settings=options===undefined?create(null):plain(options,['uuid','basic','generate','message','order','sticky',
      'user','assistant','system','worldinfo','reasoning','minDepth','maxDepth','before','after','html']);
    const basic=regexFlag(settings.basic,settings.generate==null&&settings.message==null),
      generate=regexFlag(settings.generate,false),message=regexFlag(settings.message,false);
    if(basic&&typeof replacement!=='string')reject('TEMPLATE_REGEX_BASIC_REPLACEMENT');
    if(!basic&&!generate&&!message)return;
    let uid=settings.uuid;
    if(uid==null||uid==='')uid=regex('uid',encode([patternIdentity,typeof replacement==='string'?replacement:
      apply(functionSource,replacement,argumentsList())]));
    else uid=id(uid);
    const order=regexNumber(settings.order,100),sticky=regexNumber(settings.sticky,0),
      user=regexFlag(settings.user,true),assistant=regexFlag(settings.assistant,true),
      system=regexFlag(settings.system,true),worldinfo=regexFlag(settings.worldinfo,false),
      minDepth=regexNumber(settings.minDepth,null),maxDepth=regexNumber(settings.maxDepth,null),
      before=regexFlag(settings.before,settings.after==null&&settings.html==null),
      after=regexFlag(settings.after,false),html=regexFlag(settings.html,false);
    if(nextRegexCallback>=256)reject('TEMPLATE_INJECTION_RESTORE_LIMIT');
    const callbackOrdinal=nextRegexCallback++;
    regexCallbacks[callbackOrdinal]={pattern,replacement};
    const register=(mode)=>{
      if(nextRegexEffect>=512)reject('TEMPLATE_INJECTION_RESTORE_LIMIT');
      const reasoning=regexFlag(settings.reasoning,mode==='basic');
      regex('upsert',encode(wire({kind:'upsert',ordinal:nextRegexEffect++,uid,mode,callbackOrdinal,order,sticky,
        user,assistant,system,worldinfo,reasoning,minDepth,maxDepth,before,after,html})));
    };
    if(basic)register('basic');
    if(generate)register('generate');
    if(message)register('message');
  }
  function getvar(key,options){
    if(arguments.length<1||arguments.length>2)reject('TEMPLATE_HELPER_ARITY');
    if(key!==null&&typeof key!=='string')reject('TEMPLATE_HELPER_ARGUMENT');
    const settings=variableOptions(options),forward=create(null);
    // Defaults stay as real guest values, including functions and closures.
    // Neither stringify nor freeze the caller's fallback object.
    const fallback=settings.defaults,clone=!!settings.clone,scope=settings.scope,index=settings.index;
    if(scope!==undefined){
      if(typeof scope!=='string')reject('TEMPLATE_HELPER_UNSUPPORTED');
      forward.scope=scope;
    }
    if(index!==undefined&&index!==null){
      const converted=ToNumber(index);
      // Numeric keys remain literal keys, including fractions and infinities.
      // Preserve a nonnumeric path separately; ST's cache fallback coerces it
      // to NaN, whereas explicit global/local/message/initial retains it.
      if(NotANumber(converted)){forward.index=ToString(index);forward.indexPath=true}
      else forward.index=same(converted,-0)?'-0':ToString(converted);
    }
    if(settings.noCache)forward.noCache=true;
    if(scope==='message'&&settings.withMsg)forward.withMsg=messageSelector(settings.withMsg);
    const packet=parse(read(key,encode(forward)));
    if(!packet.present)return fallback;
    return clone?packet.value:immutable(packet.value);
  }
  function invalidateVariables(){variablesCache=undefined;variableMemo=create(null)}
  function variablePacket(prop,presenceOnly=false){
    const previous=variableMemo[prop];
    if(previous&&(presenceOnly||previous.loaded))return previous;
    const packet=parse(read(prop,presenceOnly
      ?'{"scope":"cache","literalOnly":true,"presenceOnly":true}'
      :'{"scope":"cache","literalOnly":true}'));
    if(!presenceOnly&&packet.present)packet.value=immutable(packet.value);
    packet.loaded=!presenceOnly||!packet.present;variableMemo[prop]=packet;return packet;
  }
  function allVariables(){
    if(variablesCache===undefined){
      const values=getvar(null,{scope:'cache',clone:true}),names=keys(values);
      for(let i=0;i<names.length;i++){
        const name=names[i],previous=variableMemo[name];
        values[name]=previous&&previous.loaded&&previous.present?previous.value:immutable(values[name]);
      }
      // Memo values are already immutable. Keep their actual identity when
      // the complete map is first requested; freeze each new subtree once.
      variablesCache=freeze(values);variableMemo=create(null);
    }
    return variablesCache;
  }
  // A property lookup has the dependency/cost of that key only. Enumeration
  // materializes one readonly cache copy for this invocation, not each get.
  const variables=new GuestProxy(create(null),{
    get(_target,prop){
      if(typeof prop!=='string')return undefined;
      if(variablesCache!==undefined)return own(variablesCache,prop)?variablesCache[prop]:undefined;
      const packet=variablePacket(prop);return packet.present?packet.value:undefined;
    },
    has(_target,prop){
      return typeof prop==='string'&&(variablesCache!==undefined?own(variablesCache,prop):variablePacket(prop,true).present);
    },
    ownKeys(){return keys(allVariables())},
    getOwnPropertyDescriptor(_target,prop){
      if(typeof prop!=='string')return undefined;
      let present,value;
      if(variablesCache!==undefined){present=own(variablesCache,prop);value=present?variablesCache[prop]:undefined}
      else {const packet=variablePacket(prop);present=packet.present;value=packet.value}
      return present?{value,enumerable:true,writable:false,configurable:true}:undefined;
    },
    set(){refuseEffect('variables');reject('TEMPLATE_HELPER_UNSUPPORTED')},
    deleteProperty(){refuseEffect('variables');reject('TEMPLATE_HELPER_UNSUPPORTED')},
    defineProperty(){refuseEffect('variables');reject('TEMPLATE_HELPER_UNSUPPORTED')},
    setPrototypeOf(){refuseEffect('variables');reject('TEMPLATE_HELPER_UNSUPPORTED')},
    preventExtensions(){refuseEffect('variables');reject('TEMPLATE_HELPER_UNSUPPORTED')}
  });
  function setvar(key,value,options){
    refuseEffect('setvar');
    if(arguments.length<2||arguments.length>3)reject('TEMPLATE_HELPER_ARITY');
    if(typeof key!=='string')reject('TEMPLATE_HELPER_ARGUMENT');
    const settings=variableOptions(options),forward=create(null),names=keys(settings);
    for(let i=0;i<names.length;i++){
      const name=names[i];
      if(name!=='scope'&&name!=='results'&&name!=='withMsg'&&name!=='noCache'&&name!=='index'
        &&name!=='flags'&&name!=='merge'&&name!=='dryRun')reject('TEMPLATE_HELPER_UNSUPPORTED');
      if(name==='withMsg'){
        if((settings.scope===undefined||settings.scope==='message')&&settings.withMsg)forward.withMsg=messageSelector(settings.withMsg)
      }
      else if(name==='noCache')forward.noCache=!!settings.noCache;
      else if(name==='merge'||name==='dryRun')forward[name]=!!settings[name];
      else if(name==='index'){
        if(settings.index!==undefined&&settings.index!==null){
          const converted=ToNumber(settings.index);
          if(NotANumber(converted)){forward.index=ToString(settings.index);forward.indexPath=true}
          else forward.index=same(converted,-0)?'-0':ToString(converted);
        }
      }
      else {
        if(name==='scope'&&settings.scope!==undefined&&typeof settings.scope!=='string')reject('TEMPLATE_HELPER_UNSUPPORTED');
        if(name==='results'&&settings.results!==undefined&&settings.results!=='old'&&settings.results!=='new'&&settings.results!=='fullcache')
          reject('TEMPLATE_HELPER_UNSUPPORTED');
        if(name==='flags'&&settings.flags!==undefined&&settings.flags!=='nx'&&settings.flags!=='xx'
          &&settings.flags!=='n'&&settings.flags!=='nxs'&&settings.flags!=='xxs')reject('TEMPLATE_HELPER_UNSUPPORTED');
        forward[name]=settings[name];
      }
    }
    if(value===undefined)forward.operation='delete';
    // This is the guest-to-JSON boundary, not a second State validator. Reject
    // values that JSON would silently drop or replace before the owner sees it.
    const valueJSON=value===undefined?'null':encode(value,(_key,current)=>{
      const kind=typeof current;
      if(kind==='undefined'||kind==='function'||kind==='symbol'||kind==='bigint'
        ||kind==='number'&&!Finite(current))reject('TEMPLATE_VARIABLE_VALUE_UNSUPPORTED');
      return current;
    });
    const result=parse(write(key,valueJSON,encode(forward)));
    invalidateVariables();return result.present?result.value:undefined;
  }
  // Fixed EJS arithmetic reads inscope and writes outscope. A simple scope
  // string selects both, while an object containing only scope does neither.
  function incvar(key,value=1,options){
    const settings=variableOptions(options),simpleScope=typeof options==='string'?settings.scope:undefined;
    const inscope=settings.inscope===undefined?simpleScope:settings.inscope,
      outscope=settings.outscope===undefined?simpleScope:settings.outscope,flags=settings.flags;
    let cached;
    if(settings.noCache||flags==='nx'||flags==='xx')cached=getvar(key,{scope:'cache',noCache:settings.noCache});
    const selected={index:settings.index,withMsg:settings.withMsg,scope:inscope};
    if(flags==='nx'&&cached!==undefined||flags==='xx'&&cached===undefined
      ||flags==='nxs'&&getvar(key,selected)!==undefined||flags==='xxs'&&getvar(key,selected)===undefined)return undefined;
    if(flags!==undefined&&flags!=='n'&&flags!=='nx'&&flags!=='xx'&&flags!=='nxs'&&flags!=='xxs')return undefined;
    let next=getvar(key,assign({},selected,{defaults:settings.defaults||0}))+value;
    if(settings.min!=null)next=Math.max(next,settings.min);
    if(settings.max!=null)next=Math.min(next,settings.max);
    return setvar(key,next,{index:settings.index,results:settings.results,withMsg:settings.withMsg,
      dryRun:settings.dryRun,scope:outscope,flags:'n'});
  }
  function decvar(key,value=1,options){return incvar(key,-value,options)}
  function setterOptions(settings){
    const result=create(null),names=['scope','results','withMsg','noCache','index','flags','merge','dryRun'];
    for(let i=0;i<names.length;i++)if(own(settings,names[i]))result[names[i]]=settings[names[i]];
    return result;
  }
  function delvar(key,index,options){
    const settings=variableOptions(options),writeOptions=setterOptions(settings);
    if(index==null)return setvar(key,undefined,writeOptions);
    const variable=getvar(key,assign({},settings,{clone:true}));
    if(array(variable)){
      const position=variable.indexOf(index);
      if(position<0)return undefined;
      variable.splice(position,1);
      return setvar(key,variable,writeOptions);
    }
    if(variable&&typeof variable==='object'){
      delete variable[ToString(index)];
      return setvar(key,variable,writeOptions);
    }
    if(typeof variable==='string'&&typeof index==='string'){
      const position=variable.indexOf(index);
      if(position>=0)return setvar(key,variable.slice(0,position)+variable.slice(position+index.length),writeOptions);
    }
    return undefined;
  }
  function insvar(key,value,index,options){
    const settings=variableOptions(options),writeOptions=setterOptions(settings),
      variable=getvar(key,assign({},settings,{clone:true}));
    if(array(variable)){
      if(index==null)variable.push(value);
      else {const position=ToNumber(index);variable.splice(position<0?variable.length+position:position,0,value)}
      return setvar(key,variable,writeOptions);
    }
    if(variable&&typeof variable==='object'&&index!=null){
      const name=ToString(index),exists=own(variable,name);
      if(settings.flags&&settings.flags.includes('nx')&&exists
        ||settings.flags&&settings.flags.includes('xx')&&!exists)return undefined;
      variable[name]=value;
      return setvar(key,variable,writeOptions);
    }
    if(typeof variable==='string'){
      const text=value.toString();
      if(index==null)return setvar(key,variable+text,writeOptions);
      let position=typeof index==='string'?variable.indexOf(index):ToNumber(index),remove=typeof index==='string'?text.length:0;
      if(typeof index==='string'&&position<0)return setvar(key,variable,writeOptions);
      if(position<0)position=variable.length+position;
      position=Math.max(0,Math.min(variable.length,Math.trunc(position)||0));
      return setvar(key,variable.slice(0,position)+text+variable.slice(position+remove),writeOptions);
    }
    return undefined;
  }
  function worldInfoFacts(){
    if(!worldInfoCatalog)worldInfoCatalog=parse(open('world-info-catalog',''));
    return worldInfoCatalog;
  }
  function enabledWorldInfoBooks(chara=true,global=true,persona=true,charaExtra=true,chat=true){
    const facts=worldInfoFacts(),bindings=facts.bindings,ids=[];
    if(chara)for(const id of bindings.character)if(!bindings.global.includes(id))ids.push(id);
    if(global)ids.push(...bindings.global);
    if(persona&&bindings.persona!==null&&bindings.persona!==bindings.chat
      &&!bindings.global.includes(bindings.persona))ids.push(bindings.persona);
    if(charaExtra)for(const id of bindings.characterExtra)
      if(!bindings.character.includes(id)&&!bindings.global.includes(id))ids.push(id);
    if(chat&&bindings.chat!==null&&!bindings.global.includes(bindings.chat))ids.push(bindings.chat);
    return ids.flatMap(id=>facts.books.filter(book=>book.bookId===id));
  }
  function getEnabledLoreBooks(...args){return enabledWorldInfoBooks(...args).map(book=>book.world)}
  function sortWorldInfoRows(rows,pick=row=>row.worldInfo){
    if(rows.some(row=>!pick(row)))return rows;
    const top=Math.max(0,...rows.map(row=>pick(row).position===4?pick(row).depth:0)),
      noteDepth=worldInfoFacts().authorsNoteDepth;
    const depth=row=>{
      const info=pick(row);
      if(info.position===2||info.position===3)return noteDepth+info.depth;
      const offset=info.position===0?4:info.position===1?3:info.position===5?2:info.position===6?1:undefined;
      return offset===undefined?info.depth:top+offset;
    };
    return rows.sort((a,b)=>depth(b)-depth(a)||pick(a).order-pick(b).order||pick(b).uid-pick(a).uid);
  }
  function worldInfoRows(name){
    const facts=worldInfoAvailable?worldInfoFacts():null,book=name?facts?.books.find(row=>row.world===name):
      facts?.books.find(row=>row.bookId===facts.defaultBookId);
    if(name&&!book){
      const existing=catalog.filter(row=>row.lookup?.world===name);
      if(existing.length){namedWorldInfo[name]=existing;return sortWorldInfoRows(existing)}
      if(!own(namedWorldInfo,name))namedWorldInfo[name]=parse(open('named-world-info',name));
      return sortWorldInfoRows(namedWorldInfo[name].slice());
    }
    if(!facts&&!name)worldInfoFacts();
    return book?sortWorldInfoRows(catalog.filter(row=>row.bookId===book.bookId)):[];
  }
  function worldInfoEntry(key){
    if(!own(worldInfoEntries,key))worldInfoEntries[key]=parse(open('world-info-entry',key));
    return parse(encode(worldInfoEntries[key]));
  }
  async function getWorldInfoData(name){return worldInfoRows(name).map(row=>worldInfoEntry(row.key))}
  async function getEnabledWorldInfoEntries(...args){
    const rows=enabledWorldInfoBooks(...args).flatMap(book=>catalog.filter(row=>row.bookId===book.bookId));
    return sortWorldInfoRows(rows).map(row=>worldInfoEntry(row.key));
  }
  function inheritedWorldInfoSetting(entry,name){
    if(entry[name]!=null)return entry[name];
    if(!worldInfoSettings)worldInfoSettings=parse(open('world-info-settings',''));
    return worldInfoSettings[name];
  }
  function worldInfoKeyMatch(haystack,needle,entry){
    if(needle.startsWith('/')){
      const end=needle.lastIndexOf('/');
      if(end>0)try{return new Expression(needle.slice(1,end),needle.slice(end+1)).test(haystack)}catch{}
    }
    const sensitive=inheritedWorldInfoSetting(entry,'caseSensitive'),
      text=sensitive?haystack:haystack.toLowerCase(),key=sensitive?needle:needle.toLowerCase();
    if(!inheritedWorldInfoSetting(entry,'matchWholeWords'))return text.includes(key);
    if(key.split(/\s+/).length>1)return text.includes(key);
    let escaped='';
    for(const character of key){if('\\^$.*+?()[]{}|'.includes(character))escaped+='\\';escaped+=character}
    return new Expression('(?:^|\\W)('+escaped+')(?:$|\\W)').test(text);
  }
  const worldInfoMacro=text=>parse(open('world-info-macro',text));
  function worldInfoGroupScore(trigger,entry){
    const primary=entry.key.filter(key=>worldInfoKeyMatch(trigger,key,entry)).length;
    if(!entry.key.length)return 0;
    const secondary=entry.keysecondary.filter(key=>worldInfoKeyMatch(trigger,key,entry)).length;
    if(entry.keysecondary.length&&entry.selectiveLogic===0)return primary+secondary;
    if(entry.keysecondary.length&&entry.selectiveLogic===3)return secondary===entry.keysecondary.length?primary+secondary:primary;
    return primary;
  }
  function worldInfoRoll(min,max){
    const low=Math.min(min,max),high=Math.max(min,max);
    return Math.floor(Math.random()*(high-low+1))+low;
  }
  function selectActivatedEntries(entries,keywords,condition={}){
    const trigger=(array(keywords)?keywords:[keywords]).join('\n\n'),activated=new Set();
    for(const entry of entries){
      if(condition.constant!=null&&entry.constant!==condition.constant
        ||condition.disabled!=null&&entry.disable!==condition.disabled
        ||condition.vectorized!=null&&entry.vectorized!==condition.vectorized)continue;
      if(entry.useProbability&&entry.probability<worldInfoRoll(1,100))continue;
      if(entry.constant||entry.decorators.includes('@@activate')){activated.add(entry);continue}
      if(entry.decorators.includes('@@dont_activate')||entry.decorators.includes('@@only_preload'))continue;
      if(!entry.key.map(worldInfoMacro).some(key=>!!key&&worldInfoKeyMatch(trigger,key,entry)))continue;
      if(!entry.selective||!entry.keysecondary.length){activated.add(entry);continue}
      const secondary=entry.keysecondary.map(key=>worldInfoMacro(key)).map(key=>!!key&&worldInfoKeyMatch(trigger,key.trim(),entry)),
        logic=entry.selectiveLogic??0;
      if(logic===0&&secondary.some(Boolean)||logic===1&&secondary.some(value=>!value)
        ||logic===2&&!secondary.some(Boolean)||logic===3&&secondary.every(Boolean))activated.add(entry);
    }
    const groups=new Map();
    for(const entry of activated){const group=entry.group||'',rows=groups.get(group)||[];rows.push(entry);groups.set(group,rows)}
    const selected=groups.get('')||[];
    for(const [group,rows] of groups){
      if(!group)continue;
      if(rows.length===1){selected.push(rows[0]);continue}
      if(rows.some(row=>row.groupOverride)){
        const top=Math.min(...rows.map(row=>row.order));
        if(top){selected.push(rows[Math.max(0,rows.findIndex(row=>row.order<=top))]);continue}
      }
      if(rows.some(row=>inheritedWorldInfoSetting(row,'useGroupScoring'))){
        const scores=rows.map(row=>worldInfoGroupScore(trigger,row)),top=Math.max(...scores);
        if(top){selected.push(rows[Math.max(0,scores.findIndex(score=>score>=top))]);continue}
      }
      if(rows.some(row=>!row.groupOverride&&!row.useGroupScoring)){
        let roll=worldInfoRoll(1,rows.reduce((sum,row)=>sum+(row.groupWeight??100),0));
        const winner=rows.findIndex(row=>(roll-=row.groupWeight??100)<=0);
        if(winner>=0)selected.push(rows[winner]);
      }
    }
    return sortWorldInfoRows(selected,row=>row);
  }
  async function getWorldInfoActivatedData(name,keywords,condition={}){
    return selectActivatedEntries(await getWorldInfoData(name),keywords,condition);
  }
  async function activateWorldInfoByKeywords(keywords,condition={}){
    const activated=selectActivatedEntries(await getEnabledWorldInfoEntries(),keywords,condition);
    for(const entry of activated)await activateWorldInfo(entry.world,entry.uid,condition.force);
    return activated;
  }
  function query(args){
    if(args.length<1||args.length>2)reject('TEMPLATE_HELPER_ARITY');
    let title=args[0],world=null;
    if(args.length===2){world=args[0];title=args[1];if(world!==null&&typeof world!=='string')reject('TEMPLATE_LORE_QUERY_INVALID')}
    let expression;
    if(typeof title!=='string'&&typeof title!=='number'){
      try{apply(expressionSource,title,argumentsList());expression=title}catch{reject('TEMPLATE_LORE_QUERY_INVALID')}
    }
    if(typeof title==='number'&&(!SafeInteger(title)||title<0))reject('TEMPLATE_LORE_QUERY_INVALID');
    function find(rows){
      for(let i=0;i<rows.length;i++){
        const row=rows[i],lookup=worldInfoAvailable?row.worldInfo?{title:row.worldInfo.comment,uid:row.worldInfo.uid}:row.lookup:row.lookup;
        if(!worldInfoAvailable&&world!==null&&(!lookup||row.lookup.world!==world))continue;
        if(!lookup){if(world===null&&row.key===title)return {key:row.key,metadata:row.worldInfo!==undefined};continue}
        if(lookup.title===title||lookup.uid!==null&&lookup.uid===title)return {key:row.key,metadata:row.worldInfo!==undefined};
        if(!expression)try{expression=new Expression(ToString(title))}catch{reject('TEMPLATE_LORE_QUERY_INVALID')}
        if(apply(match,expression,argumentsList(lookup.title)))return {key:row.key,metadata:row.worldInfo!==undefined};
      }
    }
    const primary=world!==null||worldInfoAvailable?worldInfoRows(world):catalog,found=find(primary);
    if(found)return {...found,named:world!==null&&own(namedWorldInfo,world)};
    if(worldInfoAvailable&&!world&&typeof title!=='number')for(const book of enabledWorldInfoBooks()){
      if(book.bookId===worldInfoFacts().defaultBookId)continue;
      const matched=find(worldInfoRows(book.world));if(matched)return matched;
    }
    const selected=typeof title==='string'||typeof title==='number'?title:
      wire({source:apply(expressionSource,title,argumentsList()),flags:apply(expressionFlags,title,argumentsList())});
    return {missing:encode(wire({world,title:selected})),named:world!==null&&own(namedWorldInfo,world)};
  }
  async function activateWorldInfo(...args){
    refuseEffect('activateWorldInfo');
    let selection,force;
    if(args.length===1||args.length===2&&typeof args[1]==='boolean'){
      selection=query([args[0]]);force=args[1];
    }else if(args.length===2||args.length===3){selection=query([args[0],args[1]]);force=args[2]}
    else reject('TEMPLATE_HELPER_ARITY');
    if(selection.missing!==undefined)return null;
    const original=worldInfoEntry(selection.key);
    activate(selection.key,force?'force-world-info':'world-info');
    return original;
  }
  function unsupported(){reject('TEMPLATE_HELPER_UNSUPPORTED')}
  function mergeLocals(locals,...values){
    if(!localsMerge){
      evaluate(parse(open('preset-merge-library','')));
      localsMerge=globalThis._.merge;
    }
    return localsMerge(locals,...values);
  }
  function parentFrame(frame){return frame.closed?activeRoot:frame}
  async function child(kind,key,frame,locals,includeData){
    const parent=parentFrame(frame);
    if(!parent)reject('TEMPLATE_FRAME_INVALID');
    const raw=open(kind,key,parent.pointer),descriptor=parse(raw);
    if(descriptor===null){if(kind==='lore')return '';reject('TEMPLATE_INCLUDE_UNAVAILABLE',parent.pointer)}
    if(parent.depth>=16)reject('TEMPLATE_NESTED_LIMIT',parent.pointer);
    // A declared EJS partial may recurse over finite includeData (trees, lists).
    // The depth/deadline/memory limits bound it. WI cycle policy stays separate
    // until its existing recursion owner supplies a different contract.
    if(kind==='lore'){
      let ancestor=parent;
      while(ancestor){
        if(ancestor.identity===descriptor.identity||ancestor.pointer===descriptor.sourcePointer)
          reject('TEMPLATE_NESTED_CYCLE',descriptor.sourcePointer);
        ancestor=ancestor.parent;
      }
    }
    const nested={pointer:descriptor.sourcePointer,identity:descriptor.identity,parent,depth:parent.depth+1,pending:0,closed:false};
    parent.pending++;
    try{return await execute(nested,descriptor.functionSource,locals,includeData)}finally{parent.pending--}
  }
  async function execute(frame,source,parentLocals,includeData){
    // Preserve the variables accessor without eagerly reading the cache during
    // every include/getwi. The parent's helper bindings remain guest values.
    const locals=parentLocals?defineAll(create(null),descriptors(parentLocals)):assign(create(null),capture.context);
    const getwi=async function(...args){
      if(args.length<1||args.length>3)reject('TEMPLATE_HELPER_ARITY');
      const entryOrData=args[1],isLocalData=entryOrData===undefined||entryOrData!==null
        &&typeof entryOrData==='object'&&(prototype(entryOrData)===objectPrototype||prototype(entryOrData)===null);
      const selected=query(isLocalData?[args[0]]:[args[0],entryOrData]);
      if(selected.missing!==undefined){
        const parent=parentFrame(frame);if(!parent)reject('TEMPLATE_FRAME_INVALID');
        open(selected.named?'missing-named-lore':'missing-lore',selected.missing,parent.pointer);return '';
      }
      const data=isLocalData?entryOrData:args[2];
      if(data!==undefined||selected.metadata){
        // The fixed helper merges into its bound caller context. Keep author
        // closures and existing nested object identities inside this VM.
        mergeLocals(locals,data,selected.metadata?{world_info:worldInfoEntry(selected.key)}:{});
      }
      return await child('lore',selected.key,frame,locals);
    };
    const include=async function(key,data){
      if(arguments.length<1||arguments.length>2||typeof key!=='string')reject('TEMPLATE_HELPER_ARGUMENT',frame.pointer);
      if(data!==undefined&&(data===null||typeof data!=='object'||array(data)))reject('TEMPLATE_HELPER_ARGUMENT',frame.pointer);
      return await child('include',key,frame,locals,data);
    };
    const getpreset=async function(name,data={}){
      const index=presetIndex(name);
      if(index<0||presetContent(index)===null)return '';
      if(data===null||typeof data!=='object'||array(data))reject('TEMPLATE_HELPER_ARGUMENT',frame.pointer);
      // Use the pinned library inside this VM: data may contain real author
      // closures and object identities that must never be serialized to Node.
      mergeLocals(locals,data,{prompt_name:name});
      const text=await child('preset',ToString(index),frame,locals),parent=parentFrame(frame);
      return parse(open('preset-result',encode(wire({index,text})),parent.pointer));
    };
    const getchr=async function(name,template=defaultCharacterTemplate,data={}){
      const selected=getCharacterDefine(name);
      if(!selected)return '';
      const defs=selected.data;
      mergeLocals(locals,data,defs,{chara_name:defs.name});
      const text=await child('character-template',template,frame,locals),parent=parentFrame(frame);
      return parse(open('character-result',encode(wire({characterId:selected.characterId,name:defs.name,text})),parent.pointer));
    };
    const activation=(...args)=>{
      refuseEffect('activateWI');
      const selected=query(args);
      if(selected.missing!==undefined)reject('TEMPLATE_ACTIVATION_NOT_ALLOWED',frame.pointer);
      return activate(selected.key);
    };
    assign(locals,{getvar,getwi,getWorldInfo:getwi,getWorldInfoData,getEnabledWorldInfoEntries,getEnabledLoreBooks,
      getChatMessage,getChatMessages,matchChatMessages,getCharaData:getCharacterData,getCharData:getCharacterData,
      getchr,getchar:getchr,getChara:getchr,
      activewi:activateWorldInfo,activateWorldInfo,getWorldInfoActivatedData,selectActivatedEntries,activateWorldInfoByKeywords,
      getPresetPrompts,getPresetPromptsContent,
      getprp:getpreset,getpreset,getPresetPrompt:getpreset,activateWI:activation,activateRegex,injectPrompts,uninjectPrompts,
      setvar,incvar,decvar,delvar,insvar,
      getLocalVar:(key,options={})=>getvar(key,assign({},options,{scope:'local'})),
      getGlobalVar:(key,options={})=>getvar(key,assign({},options,{scope:'global'})),
      getMessageVar:(key,options={})=>getvar(key,assign({},options,{scope:'message'})),
      setLocalVar:(key,value,options={})=>setvar(key,value,assign({},options,{scope:'local'})),
      setGlobalVar:(key,value,options={})=>setvar(key,value,assign({},options,{scope:'global'})),
      setMessageVar:(key,value,options={})=>setvar(key,value,assign({},options,{scope:'message'})),
      incLocalVar:(key,value=1,options={})=>incvar(key,value,assign({},options,{outscope:'local'})),
      incGlobalVar:(key,value=1,options={})=>incvar(key,value,assign({},options,{outscope:'global'})),
      incMessageVar:(key,value=1,options={})=>incvar(key,value,assign({},options,{outscope:'message'})),
      decLocalVar:(key,value=1,options={})=>decvar(key,value,assign({},options,{outscope:'local'})),
      decGlobalVar:(key,value=1,options={})=>decvar(key,value,assign({},options,{outscope:'global'})),
      decMessageVar:(key,value=1,options={})=>decvar(key,value,assign({},options,{outscope:'message'})),
      delLocalVar:(key,options={})=>delvar(key,undefined,assign({},options,{scope:'local'})),
      delGlobalVar:(key,options={})=>delvar(key,undefined,assign({},options,{scope:'global'})),
      delMessageVar:(key,options={})=>delvar(key,undefined,assign({},options,{scope:'message'})),
      insertLocalVar:(key,value,index,options={})=>insvar(key,value,index,assign({},options,{scope:'local'})),
      insertGlobalVar:(key,value,index,options={})=>insvar(key,value,index,assign({},options,{scope:'global'})),
      insertMessageVar:(key,value,index,options={})=>insvar(key,value,index,assign({},options,{scope:'message'})),
      setVariables:unsupportedEffect('setVariables'),replaceVariables:unsupportedEffect('replaceVariables'),
      updateVariables:unsupportedEffect('updateVariables'),
      getVariables:unsupported,getMvuData:unsupported,getMvuVariable:unsupported,setMvuData:unsupportedEffect('setMvuData'),
      updateMvuData:unsupportedEffect('updateMvuData'),setMvuVariable:unsupportedEffect('setMvuVariable'),
      initializeMvuData:unsupportedEffect('initializeMvuData'),registerMvuSchema:unsupportedEffect('registerMvuSchema'),
      injectPrompt,getPromptsInjected,runSlashCommand:unsupported,executeSlashCommands:unsupported});
    define(locals,'variables',{get:()=>variables,enumerable:true,configurable:true});
    if(includeData!==undefined)defineAll(locals,descriptors(assign(create(null),includeData)));
    const rethrow=(_error,pointer,line)=>reject('TEMPLATE_EJS_GUEST_ERROR',pointer,line);
    if(!own(locals,'model'))define(locals,'model',{enumerable:true,get(){
      if(!capture.generationModel)reject('TEMPLATE_MODEL_CAPTURE_REQUIRED');
      return capture.generationModel.model;
    }});
    // This eval alias is deliberately indirect: EJS default with must parse
    // as sloppy code, while execution still stays entirely in this QuickJS VM.
    const render=evaluate(source);
    const previousReaderFrame=readerFrame;readerFrame=frame;
    try{
      const value=await apply(render,locals,argumentsList(locals,rethrow,include));
      if(frame.pending)reject('TEMPLATE_NESTED_NOT_AWAITED',frame.pointer);
      if(typeof value!=='string')reject('TEMPLATE_EJS_RETURN_TYPE',frame.pointer);
      return value;
    }finally{readerFrame=previousReaderFrame;frame.closed=true}
  }
  async function run(pointer,source){
    invalidateVariables();
    lastPointer=pointer;
    const root={pointer,identity:pointer,parent:null,depth:0,pending:0,closed:false};activeRoot=root;
    return await execute(root,source);
  }
  async function invoke(actionJSON,nextCaptureJSON){
    invalidateVariables();
    const action=parse(actionJSON);
    const previousConsumer=effectConsumer;
    // A previously strict Reader program cannot be widened by an action.
    effectConsumer=capture.consumer==='reader-render-v1'?capture.consumer:
      action.kind==='regex'?(action.consumer??capture.consumer):capture.consumer;
    if(nextCaptureJSON!==undefined){
      const nextCapture=parse(nextCaptureJSON);
      if(nextCapture!==null){
        immutable(nextCapture);catalog=nextCapture.snapshot.lore;presetCatalog=nextCapture.presetCatalog;
        chatRows=nextCapture.chatRows;
        worldInfoAvailable=nextCapture.snapshot.worldInfoAvailable;worldInfoCatalog=undefined;
        namedWorldInfo=create(null);
        characterDirectory=undefined;
        worldInfoSettings=undefined;worldInfoEntries=create(null);
      }
    }
    // Keep actual callback closures and their original captured context objects.
    // Only dynamic helper lookup adopts the new phase: read/open/activate are
    // backed by Node's current capture, while getwi selects from this catalog.
    const root={pointer:lastPointer,identity:lastPointer,parent:null,depth:0,pending:0,closed:false};activeRoot=root;
    let accepted=null,regexResults;
    try{
      if(action.kind==='filter'){
        const callback=callbacks[action.callbackOrdinal];
        if(typeof callback!=='function')reject('TEMPLATE_INJECTION_HANDLE_MISSING');
        accepted=await apply(callback,undefined,argumentsList());
        if(typeof accepted!=='boolean')reject('TEMPLATE_INJECTION_FILTER_BOOLEAN');
      }else if(action.kind==='dispose'){
        const disposer=batches[action.batchOrdinal];
        if(typeof disposer!=='function')reject('TEMPLATE_INJECTION_HANDLE_MISSING');
        apply(disposer,undefined,argumentsList());
      }else if(action.kind==='regex'){
        const rule=regexCallbacks[action.callbackOrdinal];
        if(!rule)reject('TEMPLATE_REGEX_HANDLE_MISSING');
        regexResults=[];
        for(let i=0;i<action.inputs.length;i++){
          const input=action.inputs[i],env=assign(create(null),capture.context,input.env);
          // All matches execute in this realm. The actual RegExp, string
          // search, lexical callback and native replacement arguments stay
          // here; the owner receives one ordered batch of final strings.
          const replacement=typeof rule.replacement==='function'?function(...args){
            return apply(rule.replacement,env,args);
          }:rule.replacement;
          const text=apply(replaceText,input.text,argumentsList(rule.pattern,replacement));
          regexResults.push({id:input.id,text:ToString(text)});
        }
      }else reject('TEMPLATE_INJECTION_ARGUMENT');
      if(root.pending)reject('TEMPLATE_NESTED_NOT_AWAITED');
      return encode(wire(regexResults===undefined?{accepted}:{accepted,regexResults}));
    }finally{root.closed=true;effectConsumer=previousConsumer}
  }
  return freeze({run,invoke});
})`;function createTavernPromptTextKernelV1(services){const legacyAliases=[["<USER>","user"],["<BOT>","char"],["<CHAR>","char"],["<CHARIFNOTGROUP>","group"],["<GROUP>","group"]];const aliasSyntax=new RegExp(legacyAliases.map(([pattern])=>pattern).join("|"),"i");function hasTavernPromptMacroSyntaxV12(text){return text.includes("{{")||aliasSyntax.test(text)}function projectLegacyIdentityV1(text,names){if(!text.includes("<"))return text;let result=text;for(const[pattern,key]of legacyAliases){const name=names[key].value;if(name!==null)result=result.replace(new RegExp(pattern,"gi"),()=>name)}return result}function tavernPromptRegexAppliesToChannelV12(rule,channel){return channel==="display"?rule.markdownOnly:channel==="prompt"?rule.promptOnly:!rule.markdownOnly&&!rule.promptOnly}const escape=text=>text.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");function createTavernPromptMacroProjectorV12(macro,deps){const{issue,recordRead,budget}=deps,{job,work}=budget;const random=macro.random?services.createRandom(macro.random.seed,macro.random.pickSeed):null;const namedOutletsDeferred=macro.deferredMacroFamilies?.includes("ejs-named-queue-outlet")===true;const collect=binding=>{if(binding.key==="model"&&binding.value===null)issue("PROMPT_TRANSFORM_BINDING_MISSING","model");recordRead(binding.read);return binding.value??""};const helperScope=scopeName=>macro.variableScopes?.[scopeName]??null;const helperVariable=(scopeName,path,token)=>{const scope=helperScope(scopeName);if(!scope){issue("PROMPT_TRANSFORM_BINDING_MISSING",token);return null}const entities={"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&#39;":"'"};const key=path.replace(/&(?:amp|lt|gt|quot|#39);/g,entity=>entities[entity]);const parts=[];if(Object.hasOwn(scope.values,key))parts.push(key);else{if(key.startsWith("."))parts.push("");key.replace(/[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g,(part,number,quote,quoted)=>{parts.push(quote?quoted.replace(/\\(\\)?/g,"$1"):number??part);return part})}let value=parts.length?scope.values:null,present=parts.length>0;for(const part of parts){if(value===null||!Object.hasOwn(Object(value),part)){present=false;value=null;break}value=Object(value)[part]}recordRead({kind:"variable",purpose:"read",scope:scope.scope,ownerId:scope.ownerId,key,present,versionSha256:scope.versionSha256,valueSha256:present?services.recordSha256(value):null,entryId:null,sourcePointer:null});const withoutPrivate=item=>{if(Array.isArray(item))return item.map(withoutPrivate);if(item&&typeof item==="object")return Object.fromEntries(Object.entries(item).filter(([name])=>!name.startsWith("$")).map(([name,child])=>[name,withoutPrivate(child)]));return item};return withoutPrivate(value)};const env=override=>{const values=[];const merge=binding=>{const index=values.findIndex(v=>v.key===binding.key);if(index<0)values.push(binding);else values[index]=binding};if(macro.card)for(const name of services.cardOrder)merge(macro.card.find(b=>b.key===name));const n=override??macro.names;for(const name of["user","char","charIfNotGroup","group","groupNotMuted","notChar","model"])merge(n[name]);for(const row of macro.dynamic)merge(row);for(const row of macro.registered)merge(row);return values};const baseEnv=env(null);const advance=(regex,text)=>{const i=regex.lastIndex;regex.lastIndex=i+(regex.unicode&&i<text.length&&(text.codePointAt(i)??0)>65535?2:1)};const replace=(text,regex,callback,untrusted=false,lastStart=Infinity)=>{work(text.length);regex.lastIndex=0;let cursor=0,size=0;const parts=[];const add=part=>{size+=part.length;budget.output(size);work(part.length);parts.push(part)};for(;;){let m;if(regex.lastIndex>lastStart){regex.lastIndex=0;m=null}else m=regex.exec(text);if(!m){if(parts.length===0){budget.output(text.length);return text}break}job();if(untrusted)budget.match();add(text.slice(cursor,m.index));add(callback(m));cursor=m.index+m[0].length;if(!regex.global)break;if(!m[0].length)advance(regex,text)}add(text.slice(cursor));return parts.join("")};const recognized=(token,environment)=>{const name=token.toLowerCase();return environment.some(b=>b.key.toLowerCase()===name)||services.postOrder.some(n=>n.toLowerCase()===name)||services.instructOrder.some(n=>n.toLowerCase().split("|").includes(name))||["newline","trim","noop","space","input"].includes(name)||/^(getvar|getglobalvar|outlet)::.+$/.test(name)||/^reverse:.+$/.test(name)||name.startsWith("//")||/^(get|format)_(message|chat|character|preset|global)_variable::/.test(name)};const macros=(text,override=null,post2=value=>value,trace)=>{let offset=0;let spans=trace?trace.parts.filter(part=>part.text.length||part.origin.kind!=="literal").map(part=>{const span={length:part.text.length,source:0,offset,display:part.origin};offset+=part.text.length;return span}):[{length:text.length,source:0,offset:0}];const finish=value=>{if(trace){let cursor=0;const parts=[];for(const span of spans){const origin=span.display,text2=value.slice(cursor,cursor+span.length);cursor+=span.length;const part=origin.kind==="macro"?{...origin,text:text2}:{kind:origin.kind,text:text2};const prior=parts.at(-1);if(prior&&prior.kind===part.kind&&(part.kind!=="macro"||prior.kind==="macro"&&prior.sourceSpan.start===part.sourceSpan.start&&prior.sourceSpan.end===part.sourceSpan.end))parts[parts.length-1]={...prior,text:prior.text+text2};else parts.push(part)}trace.complete(parts)}return value};if(!text)return finish("");if(macro.engine!=="legacy"){issue("PROMPT_TRANSFORM_MACRO_ENGINE_UNSUPPORTED","experimental");return finish(text)}if(!text.includes("<")&&!text.includes("{{"))return finish(text);const environment=override?env(override):baseEnv;const get=key=>environment.find(b=>b.key===key);let result=text;let matchedOrigin=0;const substitute=(current,regex,callback)=>{if(!random&&!trace)return replace(current,regex,callback);const next=[];let cursor=0,index=0,start2=0,changed=false;const append=span=>{if(!span.length&&(!trace||span.display?.kind==="literal"))return;const previous=next.at(-1);if(!trace&&previous&&previous.source===span.source&&previous.offset+previous.length===span.offset)previous.length+=span.length;else next.push(span)};const consume=(end,copy,boundary=true)=>{while(cursor<end||boundary&&spans[index]?.length===0){const span=spans[index],inside=cursor-start2,length=Math.min(end-cursor,span.length-inside);if(copy||span.length===0)append({length,source:span.source,offset:span.offset+inside,...trace?{display:span.display.kind==="literal"?{kind:"literal",start:span.display.start+inside}:span.display}:{}});cursor+=length;if(cursor===start2+span.length){start2=cursor;index++}}};const output=replace(current,regex,m=>{changed=true;consume(m.index,true);const span=spans[index],inside=m.index-start2;matchedOrigin=typeof span.source==="number"?span.source+span.offset+inside:[...span.source,span.offset+inside];let display;if(trace){let position=m.index,partIndex=index,partStart=start2,sourceStart,sourceEnd=0;let root2,captured=false;while(position<m.index+m[0].length){const part=spans[partIndex],origin=part.display,within=position-partStart,length=Math.min(m.index+m[0].length-position,part.length-within);if(!part.length){captured=true;partIndex++;continue}if(origin.kind==="capture")captured=true;else if(origin.kind==="macro"){if(sourceStart!==void 0||root2&&root2!==origin)captured=true;root2=origin}else{const from=origin.start+within;if(root2||sourceStart!==void 0&&from!==sourceEnd)captured=true;sourceStart??=from;sourceEnd=from+length}position+=length;partStart+=part.length;partIndex++}if(captured||sourceStart===void 0&&!root2)display={kind:"capture"};else if(root2)display=root2;else{const tokenStart=m[0].indexOf("{{"),tokenEnd=m[0].lastIndexOf("}}");const from=sourceStart+(tokenStart<0?0:tokenStart),end=tokenStart<0?sourceEnd:sourceStart+tokenEnd+2;display={kind:"macro",sourceText:trace.sourceText.slice(from,end),sourceSpan:{start:from,end}}}}const replacement=callback(m);const copiedStart=next.length;consume(m.index+m[0].length,replacement===m[0],false);if(trace&&replacement===m[0]){for(let i=copiedStart;i<next.length;i++)if(next[i].length)next[i].display=display}if(replacement!==m[0])append({length:replacement.length,source:typeof matchedOrigin==="number"?[matchedOrigin]:matchedOrigin,offset:0,...trace?{display}:{}});return replacement});if(changed){consume(current.length,true);spans=next}return output};const fixed=(current,regex,binding,post3,token)=>substitute(current,regex,m=>{if(!binding){issue("PROMPT_TRANSFORM_BINDING_MISSING",token);return m[0]}return post3(collect(binding))});let literalSource,literalText="";const hasLiteral=tokens=>{if(literalSource!==result){literalSource=result;literalText=result.toLowerCase()}return tokens.some(token=>literalText.includes(token.toLowerCase()))};for(const[pattern,key]of legacyAliases){if(hasLiteral([pattern]))result=fixed(result,new RegExp(pattern,"gi"),get(key),post2,key)}if(!result.includes("{{"))return finish(result);if(result.includes("{{"))result=substitute(result,/{{roll[ : ]([^}]+)}}/gi,m=>{if(!random){issue("PROMPT_TRANSFORM_MACRO_UNSUPPORTED",m[0]);return m[0]}try{return post2(random.roll(m[1]))}catch{issue("PROMPT_TRANSFORM_MACRO_UNSUPPORTED",m[0]);return m[0]}});for(const key of services.instructOrder){if(!result.includes("{{"))break;if(!hasLiteral(key.split("|").map(alias=>`{{${alias}}}`)))continue;result=fixed(result,new RegExp("{{("+key+")}}","gi"),macro.instruct.find(b=>b.key===key),post2,key)}if(result.includes("{{"))replace(result,/{{(?:setvar|addvar|incvar|decvar|setglobalvar|addglobalvar|incglobalvar|decglobalvar)::[^}]*}}/gi,m=>{issue("PROMPT_TRANSFORM_MACRO_UNSUPPORTED",m[0]);return m[0]});for(const[name,bindings]of[["getvar",macro.localVariables],["getglobalvar",macro.globalVariables]]){if(result.includes("{{"))result=substitute(result,new RegExp("{{"+name+"::([^}]+)}}","gi"),m=>{const key=m[1].trim(),resolved=deps.variable?.(name==="getvar"?"chat":"global",key);if(resolved!==void 0)return post2(resolved.value);const binding=bindings.find(b=>b.key===key);if(!binding){issue("PROMPT_TRANSFORM_BINDING_MISSING",m[0]);return m[0]}return post2(collect(binding))})}if(result.includes("{{"))result=substitute(result,/{{(?:newline|space)}}/gi,m=>post2(services.literal(m[0].slice(2,-2))));if(result.includes("{{"))result=substitute(result,/(?:\r?\n)*{{trim}}(?:\r?\n)*/gi,()=>post2(""));if(result.includes("{{"))result=substitute(result,/{{noop}}/gi,m=>post2(services.literal(m[0].slice(2,-2))));if(hasLiteral(["{{input}}"]))result=fixed(result,/{{input}}/gi,macro.input,post2,"input");for(const row of environment){if(!result.includes("{{"))break;if(!/[^\x00-\x7f]/.test(row.key)&&!hasLiteral([`{{${row.key}}}`]))continue;result=fixed(result,new RegExp("{{"+escape(row.key)+"}}","gi"),row,post2,row.key)}const postValue=name=>{if(hasLiteral([`{{${name}}}`]))result=fixed(result,new RegExp("{{"+name+"}}","gi"),macro.post.find(b=>b.key===name),post2,name)};for(const name of services.postOrder.slice(0,15))postValue(name);if(result.includes("{{"))result=substitute(result,/{{reverse:(.+?)}}/gi,m=>post2(services.literal(m[0].slice(2,-2))));if(result.includes("{{"))result=substitute(result,/\{\{\/\/([\s\S]*?)\}\}/gm,()=>post2(""));for(const name of services.postOrder.slice(15))postValue(name);if(result.includes("{{"))result=substitute(result,/{{outlet::(.+?)}}/gi,m=>{const binding=macro.outlets.find(b=>b.key===m[1].trim());if(!binding){issue("PROMPT_TRANSFORM_BINDING_MISSING",m[0]);return m[0]}return post2(collect(binding))});for(const name of["random","pick"]){if(!hasLiteral(["{{"+name]))continue;if(result.includes("{{"))result=substitute(result,new RegExp("{{"+name+"\\s?::?([^}]+)}}","gi"),m=>{if(!random){issue("PROMPT_TRANSFORM_MACRO_UNSUPPORTED",m[0]);return m[0]}return post2(random.choose(m[1],text,matchedOrigin,name==="pick"))})}if(result.includes("{{"))result=substitute(result,/{{get_(message|chat|character|preset|global)_variable::(.*?)}}/gi,m=>{const scope=m[1].toLowerCase();const value=helperVariable(scope,m[2],m[0]);return post2(typeof value==="string"?value:JSON.stringify(value))});if(result.includes("{{")){const before=result;let previousEnd=0,prefix=deps.formatPrefix??"";result=substitute(before,/{{format_(message|chat|character|preset|global)_variable::(.*?)}}/gi,m=>{const gap=before.slice(previousEnd,m.index),lineStart=Math.max(gap.lastIndexOf("\n"),gap.lastIndexOf("\r"),gap.lastIndexOf("\u2028"),gap.lastIndexOf("\u2029"))+1;prefix=lineStart?gap.slice(lineStart):prefix+gap;const scope=m[1].toLowerCase();const value=helperVariable(scope,m[2],m[0]),formatted=typeof value==="string"?value:services.stringifyYaml(value,{blockQuote:"literal"}).trimEnd();const replacement=formatted.replaceAll("\n","\n"+" ".repeat(prefix.length));prefix+=replacement;previousEnd=m.index+m[0].length;return post2(replacement)})}if(result.includes("{{"))replace(result,/{{([\s\S]*?)}}/g,m=>{if(!macro.preserveUnknownMacros&&!recognized(m[1],environment)&&!(namedOutletsDeferred&&/^outletPromptsInjected:[^{}]+$/.test(m[1])))issue("PROMPT_TRANSFORM_MACRO_UNSUPPORTED",m[0]);return m[0]});return finish(result)};return{project:macros,replace}}function sanitizeRegexMacro(text){return text.replace(/[\n\r\t\v\f\0.^$*+?{}[\]\\/|()]/gs,character=>{const controls={"\n":"\\n","\r":"\\r","	":"\\t","\v":"\\v","\f":"\\f","\0":"\\0"};return controls[character]??"\\"+character})}function compileRegex(source){try{const match=source.match(/(\/?)(.+)\1([a-z]*)/i);if(!match)return null;if(match[3]&&!/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(match[3]))return new RegExp(source);return new RegExp(match[2],match[3])}catch{return null}}function regexSkipReason(current,text,entry,regexDisabled=false){if(regexDisabled)return"regex-disabled";if(!current.allowed)return"not-allowed";if(current.disabled)return"disabled";if(!text)return"empty-input";if(!tavernPromptRegexAppliesToChannelV12(current,entry.channel))return"channel";if(entry.isEdit&&!current.runOnEdit)return"edit";if(entry.depth!==null){if(current.minDepth!==null&&current.minDepth>=-1&&entry.depth<current.minDepth)return"min-depth";if(current.maxDepth!==null&&current.maxDepth>=0&&entry.depth>current.maxDepth)return"max-depth"}if(!current.placement.includes(entry.placement))return"placement";return current.findRegex?null:"empty-find"}function trimCapture(text,current,project,replace,job){let result=text;for(const trim of current.trimStrings){job();const sub=project(trim);if(sub)result=replace(result,new RegExp(escape(sub),"g"),()=>"")}return result}function captureValue(token,match,input,filter,issue){let capture;if(token[1]){const index=Number(token[1]);if(index<match.length)capture=match[index];else if(index===match.length)capture=match.index;else if(index===match.length+1)capture=input;else if(index===match.length+2&&match.groups)capture=match.groups}else capture=match.groups?.[token[2]];if(!capture)return"";if(typeof capture==="string")return filter?filter(capture):capture;if(typeof capture==="number"&&!filter)return String(capture);issue("PROMPT_TRANSFORM_CAPTURE_UNSUPPORTED",token[0]);return token[0]}function format(text,rules,macro,entry,deps,regexDisabled=false,options={}){let issueCount=0;const issue=(code,token)=>{issueCount++;deps.issue(code,token)},projector=createTavernPromptMacroProjectorV12(macro,{...deps,issue}),{project,replace}=projector,override=entry.characterOverride===null?null:macro.characterOverrides.find(row=>row.name===entry.characterOverride)?.names??null;let result=text;for(const rule of rules){deps.budget.job();if(regexSkipReason(rule,result,entry,regexDisabled))continue;const before=issueCount,source=rule.substituteRegex===0?rule.findRegex:project(rule.findRegex,null,rule.substituteRegex===2?sanitizeRegexMacro:void 0);deps.pattern(source.length);const regex=issueCount===before?(options.compileRegex??compileRegex)(source):null;if(!regex){if(issueCount===before)issue("PROMPT_TRANSFORM_REGEX_INVALID");continue}let replacement;const original=result,filter=rule.trimStrings.length?capture=>trimCapture(capture,rule,value=>project(value,override),replace,deps.budget.job):void 0;result=replace(original,regex,match=>{if(replacement===void 0){deps.replacement(rule.replaceString.length);replacement=rule.replaceString.replace(/{{match}}/gi,"$0")}const substituted=replace(replacement,/\$(\d+)|\$<([^>]+)>/g,token=>captureValue(token,match,original,filter,issue));return project(substituted)},true)}return project(result,options.finalNames==="default"?null:override)}return{createMacroProjector:createTavernPromptMacroProjectorV12,hasMacroSyntax:hasTavernPromptMacroSyntaxV12,projectLegacyIdentity:projectLegacyIdentityV1,appliesToChannel:tavernPromptRegexAppliesToChannelV12,sanitizeRegexMacro,compileRegex,regexSkipReason,trimCapture,captureValue,format,recordSha256:services.recordSha256}}function createTavernPromptMacroPrimitivesV1(hashText){const digestDraw=text=>{const bytes2=hashText(text);const value=(bytes2[0]|bytes2[1]<<8|bytes2[2]<<16|bytes2[3]<<24)>>>0;return value/4294967296};function communityMacroLiteral2(body){const name=body.toLowerCase();if(name==="noop"||name==="trim")return"";if(name==="newline")return"\n";if(name==="space")return" ";if(name.startsWith("reverse:"))return Array.from(body.slice(body[8]===":"?9:8)).reverse().join("");return void 0}function communityMacroChoices2(source){return source.includes("::")?source.split("::"):source.replace(/\\,/g,"\0").split(",").map(value=>value.trim().replaceAll("\0",","))}function createCommunityMacroRandom2(seed,pickSeed=seed){let ordinal=0;const random=()=>digestDraw(`${seed}:${ordinal++}`);return{random,range(lower,upper){if(lower>upper)[lower,upper]=[upper,lower];const draw=random();return lower%1||upper%1?Math.min(lower+draw*(upper-lower+Number.parseFloat("1e-"+(String(draw).length-1))),upper):lower+Math.floor(draw*(upper-lower+1))},choose(source,rawText,offset,pick){const values=communityMacroChoices2(source);const draw=pick?digestDraw(JSON.stringify([pickSeed,rawText,offset])):random();return values[Math.floor(draw*values.length)]??""},roll(source){let formula=source.trim().replace(/^::?/,"").trim();if(/^\d+$/.test(formula))formula=`1d${formula}`;const dice=/^(?:(\d+)\s*)?d\s*(\d+)(?:\s*([+-])\s*(\d+))?$/i.exec(formula);if(!dice)throw Error(`\u4E0D\u652F\u6301\u7684\u9AB0\u5B50\u8868\u8FBE\u5F0F\uFF1A${formula}`);const count=Number(dice[1]||1),sides=Number(dice[2]);if(!Number.isSafeInteger(count)||count<1||count>1e4||!Number.isSafeInteger(sides)||sides<1)throw Error("\u9AB0\u5B50\u6570\u91CF\u6216\u9762\u6570\u65E0\u6548");let sum=0;for(let index=0;index<count;index++)sum+=Math.floor(random()*sides)+1;if(dice[3])sum+=(dice[3]==="-"?-1:1)*Number(dice[4]);return String(sum)},get draws(){return ordinal}}}return{literal:communityMacroLiteral2,choices:communityMacroChoices2,createRandom:createCommunityMacroRandom2}}import{stringify as stringifyYaml}from"yaml";import{createHash as createHash3}from"node:crypto";var macroPrimitives=createTavernPromptMacroPrimitivesV1(text=>createHash3("sha256").update(text).digest());var communityMacroLiteral=macroPrimitives.literal;var communityMacroChoices=macroPrimitives.choices;var createCommunityMacroRandom=macroPrimitives.createRandom;var TAVERN_PROMPT_TRANSFORM_LIMITS_V1=Object.freeze({entries:4096,rules:256,bindings:4096,inputChars:8e6,outputChars:2e6,workChars:16e6,jobs:1e6,matches:2e4,patternChars:4096,receipts:65536,receiptChars:8e6,replacementChars:65536,deadlineMs:250,concurrentWorkers:4});var TAVERN_PROMPT_CARD_ORDER_V1=Object.freeze(["charPrompt","charJailbreak","charInstruction","description","personality","scenario","persona","mesExamples","mesExamplesRaw","charVersion","char_version","charDepthPrompt","creatorNotes"]);var TAVERN_PROMPT_POST_ORDER_V1=Object.freeze(["maxPrompt","maxPromptTokens","maxContext","maxContextTokens","maxResponse","maxResponseTokens","lastMessage","lastMessageId","lastUserMessage","lastCharMessage","firstIncludedMessageId","firstDisplayedMessageId","lastSwipeId","currentSwipeId","allChatRange","time","date","weekday","isotime","isodate","idle_duration"]);var TAVERN_PROMPT_INSTRUCT_ORDER_V1=Object.freeze(["instructStoryStringPrefix","instructStoryStringSuffix","instructInput|instructUserPrefix","instructUserSuffix","instructOutput|instructAssistantPrefix","instructSeparator|instructAssistantSuffix","instructSystemPrefix","instructSystemSuffix","instructFirstOutput|instructFirstAssistantPrefix","instructLastOutput|instructLastAssistantPrefix","instructStop","instructUserFiller","instructSystemInstructionPrefix","instructFirstInput|instructFirstUserPrefix","instructLastInput|instructLastUserPrefix","systemPrompt","defaultSystemPrompt|instructSystem|instructSystemPrompt","chatSeparator","chatStart"]);var TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1=Object.freeze(["message","chat","character","preset","global"]);var TAVERN_PROMPT_TRANSFORM_POLICY_V1=Object.freeze({schemaVersion:1,encoding:"owned-st-legacy-prompt-transform-policy-v1",upstreamCommit:"06bde939fb1e9c4c8d8641d810f0a916b5bce127",unit:"utf16-code-units",limits:TAVERN_PROMPT_TRANSFORM_LIMITS_V1,macroEngine:"legacy-frozen-read-only",random:"captured-attempt-sha256-stream; pick-chat-content-offset; no-ambient-entropy",scriptOrder:Object.freeze(["global","preset","scoped"]),capture:"st-callback-full-numeric-and-named-trim-macro",unknown:"selected-refusal-catalog-deferred",outlet:"explicit-read-only-macro-consumption",messageHelpers:Object.freeze({upstreamCommit:"519599bc68247d8e759cc844a983f8f5252941a8",scopes:TAVERN_PROMPT_HELPER_VARIABLE_SCOPES_V1,macros:Object.freeze(["get_message_variable","format_message_variable","get_chat_variable","format_chat_variable","get_character_variable","format_character_variable","get_preset_variable","format_preset_variable","get_global_variable","format_global_variable"]),values:"owned-captured-scopes; path-read; omit-private-subtree",format:"literal-block-YAML; expanded-inline-prefix-indentation"}),pipelines:Object.freeze(["macro-only","regex-only","macro-then-regex","regex-then-macro"]),authority:"consumer-data-only",additionalModelRequests:Object.freeze({normal:0,retry:0,fallback:0})});var textKernel=createTavernPromptTextKernelV1({recordSha256,stringifyYaml,createRandom:createCommunityMacroRandom,literal:communityMacroLiteral,cardOrder:TAVERN_PROMPT_CARD_ORDER_V1,postOrder:TAVERN_PROMPT_POST_ORDER_V1,instructOrder:TAVERN_PROMPT_INSTRUCT_ORDER_V1});var hasTavernPromptMacroSyntaxV1=textKernel.hasMacroSyntax;var projectLegacyTavernIdentityV1=textKernel.projectLegacyIdentity;var tavernPromptRegexAppliesToChannelV1=textKernel.appliesToChannel;var tavernPromptRegexSkipReasonV1=textKernel.regexSkipReason;var createTavernPromptMacroProjectorV1=textKernel.createMacroProjector;var formatTavernPromptTextV1=textKernel.format;var compileTavernPromptRegexV1=textKernel.compileRegex;function captureTavernMessageMacrosV1(macros,message){const fallback=message.nameSource==="user"?macros.names.user:message.nameSource==="character"?macros.names.char:void 0,read=fallback?.read??{kind:"variable",purpose:"read",scope:"message",ownerId:message.messageId,key:"name",present:true,versionSha256:message.messageVersionSha256,valueSha256:recordSha256(message.name),entryId:null,sourcePointer:null},name={key:"char",value:message.name,valueSha256:sha256(message.name),read};return{...macros,characterOverrides:[{name:message.name,names:{...macros.names,char:name}}]}}var EJS_READER_RENDER_POLICY_V1=Object.freeze({id:"reader-render-v1",sourceBytes:2e6,cumulativeSourceBytes:TEMPLATE_LIMITS_V1.workerInputBytes,cumulativeCompiledBytes:TEMPLATE_LIMITS_V1.workerInputBytes,htmlBytes:8*1048576,packetBytes:TEMPLATE_LIMITS_V1.workerInputBytes,effects:"refused"});var EJS_READER_RENDER_POLICY_SHA256=recordSha256(EJS_READER_RENDER_POLICY_V1);var EJS_READER_REGEX_PHASE_POLICY_V1=Object.freeze({...EJS_READER_RENDER_POLICY_V1,id:"reader-regex-phase-v1",effects:"regex-only"});var EJS_READER_REGEX_PHASE_POLICY_SHA256=recordSha256(EJS_READER_REGEX_PHASE_POLICY_V1);var EJS_RUNTIME_POLICY=Object.freeze({schemaVersion:1,factory:"template-ejs-v1",compiler:"ejs-"+TAVERN_EJS_COMPILER_PROFILE.version,quickjs:"0.32.0",execution:"retained-actor-realms",maxActors:4,actorOldGenerationMiB:128,programCapacity:"registry-owner",replay:"creation-and-ordered-action-deltas",publication:"consumer-data-only"});function createTavernEjsHost(deps,capture,consumer){if(consumer!==void 0&&consumer!=="reader-render-v1"&&consumer!=="reader-regex-phase-v1"){throw Error("TEMPLATE_CONSUMER_UNSUPPORTED")}const reader=consumer!==void 0,policy=consumer==="reader-regex-phase-v1"?EJS_READER_REGEX_PHASE_POLICY_V1:EJS_READER_RENDER_POLICY_V1;let effectConsumer=consumer;const consumerPolicy=()=>effectConsumer==="reader-regex-phase-v1"?{id:EJS_READER_REGEX_PHASE_POLICY_V1.id,sha256:EJS_READER_REGEX_PHASE_POLICY_SHA256}:effectConsumer==="reader-render-v1"?{id:EJS_READER_RENDER_POLICY_V1.id,sha256:EJS_READER_RENDER_POLICY_SHA256}:void 0;const limits=reader?{...TEMPLATE_LIMITS_V1,cumulativeSourceBytes:policy.cumulativeSourceBytes,cumulativeCompiledBytes:policy.cumulativeCompiledBytes,cumulativeOutputBytes:policy.htmlBytes,outputBytes:policy.packetBytes}:TEMPLATE_LIMITS_V1;let snapshot=validateTemplateSnapshotV1(capture.snapshot);const sourceBasis={sessionId:snapshot.sessionId,branchId:snapshot.branchId,packageSha256:snapshot.packageSha256};const compile=createTavernEjsSourceCompiler(deps.compiler);let resources=new Map(capture.resources.map(row=>[row.id,{...row}]));let lore=new Map(snapshot.lore.map(row=>[row.key,row])),worldInfoSettings=capture.worldInfoSettings;const privateLore=new Map;const privateResources=new Map;const namedBooks=new Map;let characterDirectory;const characters=new Map;let ordinary=capture.ordinaryNamespace?structuredClone(capture.ordinaryNamespace):void 0;let messageView=capture.ordinaryMessageView?structuredClone(capture.ordinaryMessageView):void 0;let presetCatalog=capture.presetCatalog;let helperMessages=capture.helperMessages,currentCharacterReference=capture.currentCharacterReference;let currentCharacter;const chatRegexes=new Map;const presetHashes=new Map;const namedCapture=queues=>queues===void 0?void 0:new Map(queues.map(queue=>[queue.key,new Map(queue.entries.map(entry=>[entry.uid,{...entry}]))]));let namedQueues=namedCapture(capture.namedPromptQueues);const requireNamed=()=>{if(!namedQueues)throw Error("TEMPLATE_NAMED_QUEUE_CAPTURE_REQUIRED");return namedQueues};let macros=capture.macros,macroProjector;let macroPointer="",macroJobs=0,macroWorkChars=0,macroMatches=0;const overlay=new Map;const globalOverlay=new Map;const initialOverlay=new Map;let initialBinding=capture.initialBinding??snapshot.scopes.find(row=>row.scope==="initial");let stagedInitial=capture.initialBinding!==void 0;const deleted=Symbol("ordinary-deleted"),cacheOverlay=new Map,messageOverlay=new Map;let cacheRebuilt=stagedInitial&&initialBinding?.valuesSha256!==snapshot.scopes.find(row=>row.scope==="initial")?.valuesSha256;let cacheValues,previousMessageIndex;const targetKey=target=>JSON.stringify(target.identity);let messageCaptures=new Map;const indexMessages=()=>{previousMessageIndex=void 0;messageCaptures=new Map((messageView?.captures??[]).flatMap(row=>row.root.namespace.target?[[targetKey(row.root.namespace.target),row]]:[]))};indexMessages();const messageAt=(index,swipe)=>{const row=messageView?.messages[index],targets=row?.ordinary?.variants??[],selected=row?.ordinary?.selectedTarget,selectedIndex=selected?targets.findIndex(target2=>targetKey(target2)===targetKey(selected)):0,page=swipe===void 0?Math.max(0,selectedIndex):swipe<0?targets.length+swipe:swipe,target=targets[page],captured=target?messageCaptures.get(targetKey(target)):void 0,base=page===selectedIndex&&row?.variables.kind==="available"?row.variables.variables:row?.variantVariables?.[page]??void 0,changes=target?messageOverlay.get(targetKey(target)):void 0,exists=captured?.exists===true||changes!==void 0||row?.variantVariables?.[page]!=null||page===selectedIndex&&row?.variables.kind==="available"&&row.variables.provenance.kind!=="initialized-empty";const literal=key=>{if(key==="stat_data")return base&&Object.hasOwn(base,key)?{present:true,value:base[key]}:{present:false,value:null};if(changes?.has(key)){const value=changes.get(key);return value===deleted?{present:false,value:null}:{present:true,value}}if(captured&&Object.hasOwn(captured.values,key))return{present:true,value:captured.values[key]};if(captured?.deletedKeys?.includes(key))return{present:false,value:null};return base&&Object.hasOwn(base,key)?{present:true,value:base[key]}:{present:false,value:null}};return{row,target,captured,exists,literal,get values(){const values={...base,...captured?.values};for(const key of captured?.deletedKeys??[])delete values[key];for(const[key,value]of changes??[]){if(value===deleted)delete values[key];else values[key]=value}if(base&&Object.hasOwn(base,"stat_data"))values.stat_data=base.stat_data;else delete values.stat_data;return values}}};const previousInitializedMessageIndex=()=>{if(previousMessageIndex!==void 0)return previousMessageIndex;const rows=messageView?.messages??[],last=Math.min(messageView?.current?.message_id??rows.length-1,rows.length-1);previousMessageIndex=-1;for(let index=last;index>=0;index--)if(messageAt(index).exists){previousMessageIndex=index;break}return previousMessageIndex};const selectMessage=(selector,getter)=>{if(!messageView)throw Error("TEMPLATE_MESSAGE_SELECTOR_UNAVAILABLE");const rows=messageView.messages,current=messageView.current;let index;if(selector?.id!==void 0)index=selector.id<0?rows.length+selector.id:selector.id;else if(selector?.role!==void 0)index=rows.findLastIndex((row,position)=>(selector.role==="any"||row.role===selector.role)&&(!getter||messageAt(position).exists));else if(getter)index=previousInitializedMessageIndex();else index=current?.message_id??-1;return messageAt(index,selector?.swipe_id??current?.swipe_id)};const assignOverlay=(values,changes)=>{for(const[key,value]of changes){if(value===deleted)delete values[key];else values[key]=value}return values};const globalBinding=()=>macros.variableScopes?.global??snapshot.scopes.find(row=>row.scope==="global");const globalValues=()=>assignOverlay({...globalBinding()?.values},globalOverlay);const initialValues=()=>assignOverlay({...initialBinding?.values},initialOverlay);const rebuildCache=()=>{if(cacheValues)return cacheValues;const values=Object.create(null),cache=snapshot.scopes.find(row=>row.scope==="cache")?.values;if(cacheRebuilt&&(messageView?.current||globalOverlay.size||initialOverlay.size||stagedInitial)){Object.assign(values,globalValues());Object.assign(values,initialValues(),snapshot.scopes.find(row=>row.scope==="chat")?.values);Object.assign(values,ordinary?.values);assignOverlay(values,overlay);if(messageView)Object.assign(values,messageAt(previousInitializedMessageIndex()).values);else Object.assign(values,snapshot.scopes.find(row=>row.scope==="message")?.values);for(const key of["_trace_id","_modify_id"])if(cache&&Object.hasOwn(cache,key))values[key]=cache[key];if(cache&&Object.hasOwn(cache,"stat_data"))values.stat_data=cache.stat_data}else{Object.assign(values,globalBinding()?.values,cache,ordinary?.values);assignOverlay(values,overlay)}return cacheValues=assignOverlay(values,cacheOverlay)};const resetCache=()=>{if(cacheOverlay.size||!cacheRebuilt)cacheValues=void 0;cacheOverlay.clear();cacheRebuilt=true};const compiled=new Map;const runtime=deps.quickjs.newRuntime();runtime.setMemoryLimit(limits.vmMemoryBytes);runtime.setMaxStackSize(limits.vmStackBytes);let deadline=0,disposed=false,fault,pointer2="";let calls=0,sourceBytes=0,compiledBytes=0,evaluations=0,jobs=0;runtime.setInterruptHandler(()=>performance.now()>=deadline);runtime.setModuleLoader(()=>{throw Error("TEMPLATE_IMPORT_UNSUPPORTED")});const context=runtime.newContext(),owned=[];const reads=[],readKeys=new Set;const dependencyRows=new Map;const resourceReads=new Map;const chatReads=new Map;const activations=[],activationKeys=new Map;const effects=[];const regexEffects=[];const ordinaryReads=new Set;const messageReads=new Map;let messageReadCount=0;const dependencyCount=()=>ordinaryReads.size+reads.length+messageReadCount;const noteMessageRead=(target,key)=>{const identity=targetKey(target),row=messageReads.get(identity)??{messageTarget:target,keys:new Set,readAll:false};if(row.readAll||key!==null&&row.keys.has(key))return;if(dependencyCount()>=limits.readDependencies)throw Error("TEMPLATE_READ_LIMIT");messageReadCount++;if(key===null)row.readAll=true;else row.keys.add(key);messageReads.set(identity,row)};const messageReadOutput=()=>messageReads.size?{ordinaryMessageReads:[...messageReads.values()].map(row=>({messageTarget:row.messageTarget,keys:[...row.keys],readAll:row.readAll}))}:{};let ordinaryReadAll=false;const ordinaryWrites=[];let proposalBytes=0;const noteOrdinary=key=>{if(!ordinary||ordinaryReads.has(key))return;if(dependencyCount()>=limits.readDependencies)throw Error("TEMPLATE_READ_LIMIT");ordinaryReads.add(key)};const ordinaryHas=key=>overlay.has(key)||ordinary!==void 0&&Object.hasOwn(ordinary.values,key);const ordinaryValue=key=>overlay.has(key)?overlay.get(key):ordinary.values[key];const charge=wire=>{proposalBytes+=Buffer.byteLength(wire,"utf8");if(proposalBytes>limits.cumulativeOutputBytes)throw Error("TEMPLATE_OUTPUT_LIMIT")};const recordFault=(code,sourcePointer=pointer2,line)=>{fault??={code,sourcePointer,...line===void 0?{}:{line}}};const refuseEffect=helper=>{if(!effectConsumer||effectConsumer==="reader-regex-phase-v1"&&helper==="activateRegex")return;fault??={code:"READER_TEMPLATE_EFFECT_UNSUPPORTED",sourcePointer:pointer2,helper};throw Error("READER_TEMPLATE_EFFECT_UNSUPPORTED")};const fromError=error=>{if(error instanceof TavernEjsCompileError)recordFault(error.code,error.sourcePointer);else if(error instanceof TemplateRefusalV1)recordFault(error.diagnostic.code,error.diagnostic.sourcePointer??pointer2);else recordFault(error instanceof Error&&/^TEMPLATE_[A-Z_]+$/.test(error.message)?error.message:"TEMPLATE_EJS_HOST_ERROR")};const checked=result=>{if(result.error){result.error.dispose();throw Error("TEMPLATE_EJS_GUEST_ERROR")}return result.value};const before=()=>{if(fault)return false;if(performance.now()>=deadline){recordFault("TEMPLATE_VM_TIMEOUT");return false}if(++calls>limits.helperCalls){recordFault("TEMPLATE_HELPER_LIMIT");return false}return true};const retainRead=read2=>{const identity=JSON.stringify(["fact",read2.kind,read2.purpose,read2.scope,read2.ownerId,read2.key,read2.present,read2.versionSha256,read2.valueSha256,read2.entryId,read2.sourcePointer]);if(readKeys.has(identity))return;if(dependencyCount()>=limits.readDependencies)throw Error("TEMPLATE_READ_LIMIT");reads.push(read2);readKeys.add(identity)};const noteRead=(kind,key,scope,purpose)=>{if(kind==="variable"&&(scope==="global"&&macros.variableScopes?.global||scope==="initial"&&initialBinding))key=null;const identity=JSON.stringify([kind,scope,key,purpose]);if(readKeys.has(identity))return;if(kind==="variable"&&key!==null&&readKeys.has(JSON.stringify([kind,scope,null,purpose])))return;let row=dependencyRows.get(identity);if(!row){const binding=kind==="variable"&&key===null?scope==="global"?globalBinding():scope==="initial"?initialBinding:snapshot.scopes.find(item=>item.scope===scope):void 0;row=binding?{kind,purpose,scope:binding.scope,ownerId:binding.ownerId,key,present:true,versionSha256:binding.versionSha256,valueSha256:binding.valuesSha256,entryId:null,sourcePointer:null}:templateReadV1(snapshot,kind,key,scope,purpose);dependencyRows.set(identity,row)}retainRead(row);readKeys.add(identity)};const macroFault=(code,token=null,limit=null)=>{fault??={code,sourcePointer:macroPointer,macro:token,limit};throw Error("TEMPLATE_EJS_MACRO_REFUSED")};const macroLimit=(field,observed)=>{if(observed>TAVERN_PROMPT_TRANSFORM_LIMITS_V1[field])macroFault("PROMPT_TRANSFORM_LIMIT",null,{field,observed,maximum:TAVERN_PROMPT_TRANSFORM_LIMITS_V1[field]})};const macroVariable=(scope,key)=>{if(scope==="global"&&globalBinding()){const selected=readVariable(key,{scope:"global"});const value2=selected.present?selected.value:null;return{value:value2==null?"":typeof value2==="object"?JSON.stringify(value2):String(value2)}}if(scope!=="chat"||!ordinary)return void 0;noteOrdinary(key);if(!ordinaryHas(key))return void 0;const value=ordinaryValue(key);if(value===deleted)return{value:""};return{value:value==null?"":typeof value==="object"?JSON.stringify(value):String(value)}};const macroDependencies={issue:macroFault,recordRead:retainRead,variable:macroVariable,budget:{job:()=>macroLimit("jobs",++macroJobs),work:chars=>{macroWorkChars+=chars;macroLimit("workChars",macroWorkChars)},output:chars=>macroLimit("outputChars",chars),match:()=>macroLimit("matches",++macroMatches)}};const projectLoreMacros=row=>{macroPointer=row.sourcePointer;macroProjector??=createTavernPromptMacroProjectorV1(macros,macroDependencies);return macroProjector.project(row.text)};const compileResource=(row,projectMacros=false,ownedContentSha256)=>{if(row.sourceSnapshotSha256!==snapshot.sourceSnapshotSha256&&!privateResources.has(row.id)&&!privateLore.has(row.id))throw Error("TEMPLATE_SOURCE_CHANGED");if(++evaluations>limits.templateEvaluations)throw Error("TEMPLATE_EVALUATION_LIMIT");const text=projectMacros?projectLoreMacros(row):row.text;if(!reader&&text.length>limits.sourceChars)throw Error("TEMPLATE_SOURCE_LIMIT");let byText=compiled.get(row.sourcePointer);if(!byText){byText=new Map;compiled.set(row.sourcePointer,byText)}let item=byText.get(text);if(item===void 0){const inputBytes=Buffer.byteLength(text,"utf8");if(reader&&inputBytes>policy.sourceBytes)throw Error("TEMPLATE_SOURCE_LIMIT");const contentSha256=ownedContentSha256??schemaTextSha256(text);if(text===row.text&&contentSha256!==row.contentSha256)throw Error("TEMPLATE_RESOURCE_CONTENT_CHANGED");const source=compile(text,row.sourcePointer).functionSource;item={source,sourceBytes:inputBytes,compiledBytes:Buffer.byteLength(source,"utf8"),contentSha256};byText.set(text,item)}if(text===row.text&&item.contentSha256!==row.contentSha256)throw Error("TEMPLATE_RESOURCE_CONTENT_CHANGED");sourceBytes+=item.sourceBytes;if(sourceBytes>limits.cumulativeSourceBytes)throw Error("TEMPLATE_SOURCE_LIMIT");compiledBytes+=item.compiledBytes;if(compiledBytes>limits.cumulativeCompiledBytes)throw Error("TEMPLATE_COMPILED_LIMIT");return{sourcePointer:row.sourcePointer,functionSource:item.source,identity:row.sourcePointer}};const native=(name,callback)=>{const handle=context.newFunction(name,(...args)=>{if(!before())return context.undefined;try{return callback(...args)}catch(error){fromError(error);return context.undefined}});owned.push(handle);return handle};const readVariable=(key,options)=>{if(options.noCache)resetCache();const selected=options.scope??"cache";const scope=selected==="local"?"chat":selected==="message"?"cache":selected;let actual;const binding=snapshot.scopes.find(row=>row.scope===scope);const literal=key!==null&&binding!==void 0&&Object.hasOwn(binding.values,key);const noteVariableRead=()=>{if(!options.literalOnly||key===null){noteRead("variable",key,scope,"read");return}if(!literal||options.presenceOnly){noteRead("variable",null,scope,"read");return}try{noteRead("variable",key,scope,"read")}catch(error){if(!(error instanceof TemplateRefusalV1)||error.diagnostic.code!=="TEMPLATE_VARIABLE_PATH_INVALID")throw error;noteRead("variable",null,scope,"read")}};let parts=[];if(key!==null&&ordinary&&(scope==="chat"||scope==="cache")&&!(selected==="message"&&options.withMsg!==void 0)){noteOrdinary(key);if(ordinaryHas(key))parts=[key];else if(!literal&&!options.literalOnly){parts=variablePath(key);if(parts[0]!==void 0)noteOrdinary(parts[0])}}const ordinaryKey=parts[0];const readValues=(values,changes)=>{if(key===null)return{present:true,value:changes?assignOverlay({...values},changes):values};const path=Object.hasOwn(values,key)||changes?.has(key)||options.literalOnly?[key]:variablePath(key);let value2=values;for(const[index,part]of path.entries()){if(index===0&&changes?.has(part)){value2=changes.get(part);if(value2===deleted)return{present:false,value:null};continue}if(value2===null||typeof value2!=="object"||!Object.hasOwn(value2,part))return{present:false,value:null};value2=value2[part]}return{present:true,value:value2}};if(scope==="global"){if(!globalBinding())throw Error("TEMPLATE_SCOPE_UNAVAILABLE");noteVariableRead();actual=readValues(globalBinding().values,globalOverlay)}else if(scope==="initial"){if(!initialBinding)throw Error("TEMPLATE_SCOPE_UNAVAILABLE");noteVariableRead();actual=readValues(initialBinding.values,initialOverlay)}else if(selected==="message"&&options.withMsg!==void 0){const target=selectMessage(options.withMsg,true);if(target.target)noteMessageRead(target.target,key);if(!target.exists)actual={present:false,value:null};else if(key===null)actual={present:true,value:target.values};else{actual=target.literal(key);if(!actual.present&&!options.literalOnly){const path=variablePath(key);actual=target.literal(path[0]);for(const part of path.slice(1)){if(!actual.present||actual.value===null||typeof actual.value!=="object"||!Object.hasOwn(actual.value,part)){actual={present:false,value:null};break}actual={present:true,value:actual.value[part]}}}}}else if(scope==="cache"&&(cacheRebuilt||cacheOverlay.size)){if(key===null){if(ordinary)ordinaryReadAll=true}else if(ordinary&&ordinaryHas(key))noteOrdinary(key);noteVariableRead();if(messageView){const current=messageAt(previousInitializedMessageIndex());if(current.target)noteMessageRead(current.target,key)}actual=readValues(rebuildCache())}else if(ordinaryKey!==void 0&&ordinaryHas(ordinaryKey)){const value2=ordinaryValue(ordinaryKey);actual=value2===deleted?{present:false,value:null}:{present:true,value:value2};for(const part of parts.slice(1)){if(!actual.present||actual.value===null||typeof actual.value!=="object"||!Object.hasOwn(actual.value,part)){actual={present:false,value:null};break}actual={present:true,value:actual.value[part]}}}else if(options.literalOnly&&key!==null){if(!binding)throw Error("TEMPLATE_SCOPE_UNAVAILABLE");actual=literal?{present:true,value:binding.values[key]}:{present:false,value:null};noteVariableRead()}else{noteRead("variable",key,scope,"read");actual=templateVariableValueV1(snapshot,key,scope);if(key===null&&(scope==="chat"||scope==="cache")){const values=Object.assign(Object.create(null),actual.value);if(ordinary){ordinaryReadAll=true;Object.assign(values,ordinary.values)}assignOverlay(values,overlay);actual={present:true,value:values}}}let present=actual.present,value=actual.present?actual.value:null;if(options.index!==void 0){const parsed=JSON.parse(String(value||"{}"));const path=options.indexPath&&(selected==="global"||selected==="local"||selected==="chat"||selected==="message"||selected==="initial");const index=options.indexPath&&!path?"NaN":options.index;if(parsed!==null&&typeof parsed==="object"&&Object.hasOwn(parsed,index)){value=parsed[index];present=true}else if(path){let current=parsed;const parts2=variablePath(index);present=parts2.length>0;for(const part of parts2){if(current===null||typeof current!=="object"||!Object.hasOwn(current,part)){present=false;break}current=current[part]}value=present?current:null}else{present=false;value=null}}return{present,value}};const read=native("captured-variable-read",(keyHandle,optionsHandle)=>{const key=context.typeof(keyHandle)==="string"?context.getString(keyHandle):null,wire=context.getString(optionsHandle);if(Buffer.byteLength(wire,"utf8")>limits.helperArgumentBytes)throw Error("TEMPLATE_HELPER_LIMIT");const options=JSON.parse(wire),result=readVariable(key,options);return context.newString(JSON.stringify(options.presenceOnly?{present:result.present}:result))});const capturedRead=request=>{if(!deps.readCaptured)throw Error("TEMPLATE_CAPTURED_READ_UNAVAILABLE");const parked=deps.parkedMs?.()??0;try{return deps.readCaptured(request)}catch(error){if(error instanceof Error&&/^[A-Z][A-Z0-9_]+$/.test(error.message))recordFault(error.message);throw error}finally{deadline+=(deps.parkedMs?.()??0)-parked}};const readCurrentCharacter=()=>{if(!currentCharacterReference)throw Error("TEMPLATE_CURRENT_CHARACTER_CAPTURE_REQUIRED");if(!currentCharacter){const result=capturedRead({kind:"current-character"});if(result.kind!=="character-data")throw Error("TEMPLATE_CAPTURED_READ_CHANGED");currentCharacter=result.value}return currentCharacter};const availableCharacter=value=>{if(!value)throw Error("TEMPLATE_CURRENT_CHARACTER_CAPTURE_REQUIRED");if("unavailable"in value){recordFault(value.unavailable);throw Error(value.unavailable)}return value};const open=native("captured-template-resource",(kindHandle,keyHandle)=>{const kind=context.getString(kindHandle),key=context.getString(keyHandle);if(Buffer.byteLength(key,"utf8")>limits.helperArgumentBytes)throw Error("TEMPLATE_HELPER_LIMIT");let row,projectMacros=kind==="lore",ownedContentSha256;if(kind==="named-world-info"){let result=namedBooks.get(key);if(!result){result=capturedRead({kind:"named-world-info",name:key});namedBooks.set(key,result);if(result.kind==="found"){for(const entry of result.value.lore){privateLore.set(entry.key,entry);privateResources.set(entry.key,{id:entry.key,loreKey:entry.key,sourcePointer:entry.sourcePointer,sourceSnapshotSha256:entry.sourceSnapshotSha256,contentSha256:entry.contentSha256,text:entry.content})}}}if(result.kind!=="found"&&result.kind!=="not-found")throw Error("TEMPLATE_CAPTURED_READ_CHANGED");return context.newString(JSON.stringify(result.kind==="not-found"?[]:result.value.lore.map(entry=>({key:entry.key,bookId:entry.bookId,lookup:entry.lookup,worldInfo:entry.worldInfo}))))}if(kind==="character-directory"){if(!characterDirectory){const result=capturedRead({kind:"character-directory"});if(result.kind!=="character-directory")throw Error("TEMPLATE_CAPTURED_READ_CHANGED");characterDirectory=result}return context.newString(JSON.stringify(characterDirectory))}if(kind==="character-data"){let value=characters.get(key);if(!value){const result=capturedRead({kind:"character-data",characterId:key});if(result.kind!=="character-data")throw Error("TEMPLATE_CAPTURED_READ_CHANGED");value=result.value;characters.set(key,value)}return context.newString(JSON.stringify(availableCharacter(value).data))}if(kind==="chat-message"){if(!helperMessages)throw Error("TEMPLATE_CHAT_CAPTURE_REQUIRED");const index=Number(key),message=helperMessages.rows.find(item=>item.index===index);if(!message)throw Error("TEMPLATE_CHAT_MESSAGE_UNAVAILABLE");macroPointer=`/messages/${message.index}`;const text=formatTavernPromptTextV1(message.text,helperMessages.rules,captureTavernMessageMacrosV1(macros,message),{channel:"prompt",placement:message.isUser?1:2,depth:message.depth,isEdit:false,characterOverride:message.name},{...macroDependencies,pattern:chars=>macroLimit("patternChars",chars),replacement:chars=>macroLimit("replacementChars",chars)},false,{finalNames:"default",compileRegex:source=>{if(!chatRegexes.has(source))chatRegexes.set(source,compileTavernPromptRegexV1(source));return chatRegexes.get(source)}});chatReads.set(index,{index:message.index,messageId:message.messageId,messageVersionSha256:message.messageVersionSha256,inputSha256:schemaTextSha256(message.text),outputSha256:schemaTextSha256(text)});return context.newString(JSON.stringify(text))}if(kind==="current-character"){return context.newString(JSON.stringify(availableCharacter(readCurrentCharacter()).data))}if(kind==="character-template"){const row2={id:"character-template",sourcePointer:pointer2+"/character-template",sourceSnapshotSha256:snapshot.sourceSnapshotSha256,text:key,contentSha256:schemaTextSha256(key)};return context.newString(JSON.stringify(compileResource(row2,false,row2.contentSha256)))}if(kind==="character-result"){const result=JSON.parse(key),value=result.name,selected=availableCharacter(result.characterId===null?readCurrentCharacter():characters.get(result.characterId));const valueSha256=schemaTextSha256(value),binding={key:"char",value,valueSha256,read:{kind:"variable",purpose:"read",scope:"card",ownerId:result.characterId??snapshot.sessionId,key:"name",present:true,versionSha256:selected.sourceSnapshotSha256,valueSha256:recordSha256(value),entryId:null,sourcePointer:selected.sourcePointer+"/name"}},names={...macros.names,char:binding,group:{...binding,key:"group"},charIfNotGroup:{...binding,key:"charIfNotGroup"},groupNotMuted:{...binding,key:"groupNotMuted"}},characterMacros={...macros,names,card:null,preserveUnknownMacros:true};macroPointer=pointer2;return context.newString(JSON.stringify(createTavernPromptMacroProjectorV1(characterMacros,macroDependencies).project(result.text)))}if(kind==="preset-merge-library"){if(!deps.lodashGuestSource)throw Error("TEMPLATE_PRESET_LIBRARY_UNAVAILABLE");return context.newString(JSON.stringify(deps.lodashGuestSource))}if(kind==="world-info-catalog"){if(!snapshot.worldInfo)throw Error("TEMPLATE_WORLD_INFO_CAPTURE_REQUIRED");noteRead("lore",null,null,"metadata-read");return context.newString(JSON.stringify(snapshot.worldInfo))}if(kind==="world-info-settings"){if(!worldInfoSettings)throw Error("TEMPLATE_WORLD_INFO_SETTINGS_REQUIRED");return context.newString(JSON.stringify(worldInfoSettings))}if(kind==="world-info-macro")return context.newString(JSON.stringify(projectLoreMacros({sourcePointer:pointer2,text:key})));if(kind==="world-info-entry"){if(!privateLore.has(key)||lore.has(key))noteRead("lore",key,null,"metadata-read");const entry=lore.get(key)??privateLore.get(key);if(entry&&!entry.worldInfo)throw Error("TEMPLATE_WORLD_INFO_ENTRY_UNAVAILABLE");const metadata=entry?.worldInfo;return context.newString(JSON.stringify(metadata?.content===null?{...metadata,content:entry.content}:metadata??null))}if(kind==="preset"||kind==="preset-content"||kind==="preset-result"){if(!presetCatalog)throw Error("TEMPLATE_PRESET_CAPTURE_REQUIRED");const result=kind==="preset-result"?JSON.parse(key):void 0,index=result?.index??Number(key),entry=presetCatalog.kind==="available"?presetCatalog.prompts[index]:void 0;if(kind==="preset-result")return context.newString(JSON.stringify(entry&&result?projectLoreMacros({sourcePointer:entry.sourcePointer,text:result.text}):""));if(entry){const previous=presetHashes.get(index);ownedContentSha256=previous?.text===entry.content?previous.sha256:schemaTextSha256(entry.content);if(previous?.text!==entry.content)presetHashes.set(index,{text:entry.content,sha256:ownedContentSha256});row={id:`preset:${index}`,sourcePointer:entry.sourcePointer,sourceSnapshotSha256:snapshot.sourceSnapshotSha256,contentSha256:ownedContentSha256,text:entry.content};resourceReads.set(row.id,{id:row.id,sourcePointer:row.sourcePointer,sourceSnapshotSha256:row.sourceSnapshotSha256,contentSha256:row.contentSha256})}if(kind==="preset-content")return context.newString(JSON.stringify(entry?.content||null))}else if(kind==="missing-named-lore"){return context.newString("null")}else if(kind==="missing-lore"){noteRead("lore","missing-query-"+schemaTextSha256(key),null,"read")}else if(kind==="lore"){if(!privateLore.has(key)||lore.has(key))noteRead("lore",key,null,"read");const entry=lore.get(key)??privateLore.get(key);if(entry?.readDiagnostic){recordFault(entry.readDiagnostic.code,entry.sourcePointer);return context.undefined}if(entry)row={id:entry.key,sourcePointer:entry.sourcePointer,sourceSnapshotSha256:entry.sourceSnapshotSha256,contentSha256:entry.contentSha256,text:entry.content}}else if(kind==="include"){row=resources.get(key)??privateResources.get(key);if(row&&!resourceReads.has(key))resourceReads.set(key,{id:row.id,sourcePointer:row.sourcePointer,sourceSnapshotSha256:row.sourceSnapshotSha256,contentSha256:row.contentSha256});if(row?.loreKey!==void 0){const entry=lore.get(row.loreKey)??privateLore.get(row.loreKey);if(!entry)throw Error("TEMPLATE_INCLUDE_UNAVAILABLE");if(entry.readDiagnostic){recordFault(entry.readDiagnostic.code,entry.sourcePointer);return context.undefined}row={...row,sourcePointer:entry.sourcePointer,sourceSnapshotSha256:entry.sourceSnapshotSha256,contentSha256:entry.contentSha256,text:entry.content};projectMacros=true}}else throw Error("TEMPLATE_RESOURCE_KIND");return context.newString(JSON.stringify(row?compileResource(row,projectMacros,ownedContentSha256):null))});const activate=native("captured-worldbook-activation",(keyHandle,modeHandle)=>{refuseEffect("activateWI");const key=context.getString(keyHandle),mode=modeHandle&&context.typeof(modeHandle)==="string"?context.getString(modeHandle):void 0;if(mode!==void 0&&mode!=="world-info"&&mode!=="force-world-info")throw Error("TEMPLATE_ACTIVATION_MODE_INVALID");if(privateLore.has(key)&&!lore.has(key))throw Error("TEMPLATE_ACTIVATION_NOT_ALLOWED");noteRead("lore",key,null,"activation-proposal");const proposal=templateActivationV1(snapshot,key,mode);if(!proposal){recordFault("TEMPLATE_ACTIVATION_NOT_ALLOWED");return context.false}const previous=activationKeys.get(proposal.entryId);if(previous===void 0){if(activations.length>=limits.activationProposals)throw Error("TEMPLATE_ACTIVATION_LIMIT");activationKeys.set(proposal.entryId,activations.length);activations.push(proposal)}else activations[previous]=proposal;return context.true});const emit=native("staged-template-injection",wireHandle=>{refuseEffect("injectPrompts");const wire=context.getString(wireHandle);if(Buffer.byteLength(wire,"utf8")>limits.helperArgumentBytes)throw Error("TEMPLATE_HELPER_LIMIT");const row=validateTemplateInjectionEffectsV1(JSON.parse("["+wire+"]"))[0];if(effects.length+ordinaryWrites.length+regexEffects.length>=limits.injectionEffects)throw Error("TEMPLATE_EFFECT_LIMIT");charge(wire);if(row.kind==="named-upsert"){const queues=requireNamed(),queue=queues.get(row.key)??new Map;queue.set(row.uid,{uid:row.uid,prompt:row.prompt,order:row.order,sticky:row.sticky});queues.set(row.key,queue)}effects.push(row);return context.undefined});const named=native("captured-named-prompt",(kindHandle,valueHandle)=>{const queues=requireNamed(),kind=context.getString(kindHandle),value=context.getString(valueHandle);if(Buffer.byteLength(value,"utf8")>limits.helperArgumentBytes)throw Error("TEMPLATE_HELPER_LIMIT");if(kind==="uid")return context.newString(createHash4("sha256").update(value).digest("hex"));if(kind!=="get")throw Error("TEMPLATE_HELPER_ARGUMENT");return context.newString([...queues.get(value)?.values()??[]].sort((a,b)=>a.order-b.order).map(row=>row.prompt).join("\n"))});const regex=native("staged-template-regex",(kindHandle,valueHandle)=>{refuseEffect("activateRegex");const kind=context.getString(kindHandle),wire=context.getString(valueHandle);if(Buffer.byteLength(wire,"utf8")>limits.helperArgumentBytes)throw Error("TEMPLATE_HELPER_LIMIT");if(kind==="uid")return context.newString(createHash4("sha256").update(wire).digest("hex"));if(kind!=="upsert")throw Error("TEMPLATE_REGEX_ARGUMENT");if(effects.length+ordinaryWrites.length+regexEffects.length>=limits.injectionEffects)throw Error("TEMPLATE_EFFECT_LIMIT");charge(wire);regexEffects.push(JSON.parse(wire));return context.undefined});const write=native("staged-ordinary-variable",(keyHandle,valueHandle,optionsHandle)=>{refuseEffect("setvar");const key=context.getString(keyHandle),wire=context.getString(valueHandle),optionsWire=context.getString(optionsHandle);if(Buffer.byteLength(wire,"utf8")>limits.helperArgumentBytes||Buffer.byteLength(optionsWire,"utf8")>limits.helperArgumentBytes)throw Error("TEMPLATE_HELPER_LIMIT");const options=JSON.parse(optionsWire);if(!options||typeof options!=="object"||Array.isArray(options)||Object.keys(options).some(name=>!["scope","results","withMsg","noCache","operation","index","indexPath","flags","merge","dryRun"].includes(name))||options.scope!==void 0&&!["local","chat","message","cache","global","initial"].includes(options.scope)||options.results!==void 0&&options.results!=="old"&&options.results!=="new"&&options.results!=="fullcache"){throw Error("TEMPLATE_HELPER_UNSUPPORTED")}if(options.noCache)resetCache();const parts=variablePath(key),top=parts[0];if(top==="stat_data")throw Error("TEMPLATE_NUMERICAL_OWNER_REQUIRED");const cache=rebuildCache(),pathFor=(values,name,parsed)=>Object.hasOwn(values,name)?[name]:parsed,lookup=(values,path)=>{let current=values;for(const part of path){if(current===null||typeof current!=="object"||!Object.hasOwn(current,part))return{present:false,value:null};current=current[part]}return{present:true,value:current}};const cachePath=pathFor(cache,key,parts),parent=lookup(cache,cachePath),indexed=options.index!==void 0,cacheData=indexed?JSON.parse(String(parent.present?parent.value:"{}")):void 0,parsedIndex=options.indexPath?variablePath(options.index):[options.index],indexPath=data=>options.indexPath&&data!==null&&typeof data==="object"?pathFor(data,options.index,parsedIndex):parsedIndex,old=indexed?lookup(cacheData,indexPath(cacheData)):parent;if(options.flags||options.merge||options.results==="old")readVariable(key,{scope:"cache"});if(options.flags==="nx"&&old.present||options.flags==="xx"&&!old.present)return context.newString('{"present":false}');if(options.flags==="nxs"||options.flags==="xxs"){const selected=readVariable(key,{...options,noCache:false});if(options.flags==="nxs"&&selected.present||options.flags==="xxs"&&!selected.present)return context.newString('{"present":false}')}const globalTarget=options.scope==="global",initialTarget=options.scope==="initial",cacheOnly=options.scope==="cache",message=options.scope===void 0||options.scope==="message"?selectMessage(options.withMsg,false):void 0;if(message&&!message.captured)throw Error("TEMPLATE_MESSAGE_TARGET_UNAVAILABLE");if(globalTarget&&!globalBinding())throw Error("TEMPLATE_SCOPE_UNAVAILABLE");if(initialTarget&&!initialBinding)throw Error("TEMPLATE_SCOPE_UNAVAILABLE");if(!globalTarget&&!initialTarget&&!cacheOnly&&!message&&!ordinary)throw Error("TEMPLATE_VARIABLE_NAMESPACE_REQUIRED");let value=options.operation==="delete"?void 0:JSON.parse(wire);if(options.merge){const before2=old.present?old.value:void 0;value=(before2===void 0||Array.isArray(before2))&&Array.isArray(value)?lodash.concat(before2??[],value):lodash.mergeWith(lodash.cloneDeep(before2??{}),value,(_destination,source)=>Array.isArray(source)?source:void 0)}const remove=value===void 0;const mutateIndex=data=>{if(remove)lodash.unset(data,indexPath(data));else lodash.set(data,indexPath(data),value);return JSON.stringify(data)};const cachedValue=indexed?mutateIndex(cacheData):value,replacement=(values,nextValue)=>{const path=pathFor(values,key,parts),rootKey=path[0];if(path.length===1)return{top:rootKey,next:nextValue===void 0?deleted:nextValue};const holder={[rootKey]:lodash.cloneDeep(values[rootKey])};if(nextValue===void 0){const container=lookup(holder,path.slice(0,-1)).value;if(Array.isArray(container)&&Object.hasOwn(container,path.at(-1)))throw Error("TEMPLATE_VARIABLE_VALUE_UNSUPPORTED");lodash.unset(holder,path)}else lodash.set(holder,path,nextValue);return{top:rootKey,next:holder[rootKey]}};let cached=replacement(cache,cachedValue);cacheOverlay.set(cached.top,cached.next);if(!cacheOnly){const targetValues=globalTarget?globalValues():initialTarget?initialValues():message?.values??assignOverlay({...snapshot.scopes.find(row=>row.scope==="chat")?.values,...ordinary.values},overlay),previous=lookup(targetValues,pathFor(targetValues,key,parts)),targetValue=indexed?message&&!options.withMsg?cachedValue:mutateIndex(JSON.parse(String(previous.value||"{}"))):value,next=replacement(targetValues,targetValue);if(next.top==="stat_data")throw Error("TEMPLATE_NUMERICAL_OWNER_REQUIRED");if(message?.target)noteMessageRead(message.target,next.top);else if(globalTarget)noteRead("variable",next.top,"global","read");else if(initialTarget)noteRead("variable",next.top,"initial","read");else noteOrdinary(next.top);if(effects.length+ordinaryWrites.length+regexEffects.length>=limits.injectionEffects)throw Error("TEMPLATE_EFFECT_LIMIT");const effect={ordinal:ordinaryWrites.length,key:next.top,...globalTarget?{scope:"global"}:initialTarget?{scope:"initial"}:{},...message?.target?{messageTarget:message.target}:{},...next.next===deleted?{operation:"delete"}:{...message?{operation:"set"}:{},value:next.next}};charge(JSON.stringify(effect));ordinaryWrites.push(effect);if(message?.target){const identity=targetKey(message.target),changes=messageOverlay.get(identity)??new Map;changes.set(next.top,next.next);messageOverlay.set(identity,changes);previousMessageIndex=void 0;const current=messageView?.current;if(indexed&&current&&message.row?.index===current.message_id&&targetKey(message.target)===targetKey(messageAt(current.message_id,current.swipe_id).target)){cached=replacement(cache,targetValue);cacheOverlay.set(cached.top,cached.next)}}else if(globalTarget)globalOverlay.set(next.top,next.next);else if(initialTarget)initialOverlay.set(next.top,next.next);else overlay.set(next.top,next.next)}cacheValues=void 0;const previousModify=cacheOverlay.has("_modify_id")?cacheOverlay.get("_modify_id"):cache._modify_id;cacheOverlay.set("_modify_id",(previousModify===deleted?NaN:previousModify)+1||1);const result=options.results==="old"?old:options.results==="fullcache"?{present:true,value:rebuildCache()}:{present:!remove,value:remove?null:value};return context.newString(JSON.stringify(result))});const fail2=native("template-helper-failure",(codeHandle,pointerHandle,lineHandle,helperHandle)=>{const code=context.getString(codeHandle);const candidate=pointerHandle&&context.typeof(pointerHandle)==="string"?context.getString(pointerHandle):pointer2;const sourcePointer=candidate===pointer2||[...resources.values()].some(row=>row.sourcePointer===candidate)||snapshot.lore.some(row=>row.sourcePointer===candidate)?candidate:pointer2;const rawLine=lineHandle&&context.typeof(lineHandle)==="number"?context.getNumber(lineHandle):void 0;const line=rawLine!==void 0&&Number.isSafeInteger(rawLine)&&rawLine>0?rawLine:void 0;recordFault(code,sourcePointer,line);if(effectConsumer&&helperHandle&&context.typeof(helperHandle)==="string")fault={...fault,helper:context.getString(helperHandle)};return context.undefined});let dispatcher,run,invoke;const guestCatalog=()=>({snapshot:{worldInfoAvailable:snapshot.worldInfo!==void 0&&(snapshot.worldInfo.books.length>0||snapshot.lore.length===0),lore:snapshot.lore.map(row=>({key:row.key,bookId:row.bookId,lookup:row.lookup,...row.worldInfo?{worldInfo:{uid:row.worldInfo.uid,world:row.worldInfo.world,comment:row.worldInfo.comment,position:row.worldInfo.position,depth:row.worldInfo.depth,order:row.worldInfo.order}}:{}}))},...helperMessages?{chatRows:helperMessages.rows.map(row=>({index:row.index,isUser:row.isUser,isSystem:row.isSystem}))}:{},...capture.generationModel?{generationModel:capture.generationModel}:{},...presetCatalog?{presetCatalog:{kind:presetCatalog.kind,prompts:presetCatalog.kind==="available"?presetCatalog.prompts.map((row,index)=>({index,name:row.name})):[]}}:{}});try{deadline=performance.now()+limits.vmDeadlineMs;let randomOrdinal=0;const random=native("captured-template-random",()=>{if(++randomOrdinal>limits.randomCalls)throw Error("TEMPLATE_RANDOM_LIMIT");const hash=createHash4("sha256").update(JSON.stringify([snapshot.randomSeed,randomOrdinal])).digest("hex");return context.newNumber((Number.parseInt(hash.slice(0,13),16)+.5)/4503599627370496)});const clock=native("captured-template-clock",()=>context.newNumber(snapshot.clockEpochMs));context.setProp(context.global,"__ownedTemplateRandom",random);context.setProp(context.global,"__ownedTemplateClock",clock);const determinism=checked(context.evalCode(`(function(random,clock){
      const D=Date,construct=Reflect.construct,define=Object.defineProperty;
      function FixedDate(...args){const date=construct(D,args.length?args:[clock()]);
        return new.target?date:date.toString()}
      FixedDate.prototype=D.prototype;FixedDate.now=clock;
      FixedDate.parse=D.parse;FixedDate.UTC=D.UTC;
      define(D.prototype,'constructor',{value:FixedDate,writable:false,configurable:false});
      define(globalThis,'Date',{value:FixedDate,writable:false,configurable:false});
      define(Math,'random',{value:random,writable:false,configurable:false});
      delete globalThis.__ownedTemplateRandom;
      delete globalThis.__ownedTemplateClock;
    })(__ownedTemplateRandom,__ownedTemplateClock)`,"owned-ejs-clock.js"));determinism.dispose();const bridge=checked(context.evalCode(TAVERN_EJS_HOST_GUEST,"owned-ejs-host.js"));owned.push(bridge);const wire=context.newString(JSON.stringify({...guestCatalog(),context:capture.context,...reader?{consumer}:{}}));try{dispatcher=checked(context.callFunction(bridge,context.undefined,read,open,activate,emit,write,named,regex,fail2,wire))}finally{wire.dispose()}owned.push(dispatcher);run=context.getProp(dispatcher,"run");invoke=context.getProp(dispatcher,"invoke");owned.push(run,invoke)}catch(error){dispose();throw error}function dispose(){if(disposed)return;disposed=true;for(const value of owned.reverse())value.dispose();context.dispose();runtime.dispose();compiled.clear()}function call(fn,args){const handles=args.map(value=>context.newString(value));let promise;try{promise=checked(context.callFunction(fn,context.undefined,...handles));for(;;){if(fault)throw Error(fault.code);if(performance.now()>=deadline){recordFault("TEMPLATE_VM_TIMEOUT");throw Error()}const state=context.getPromiseState(promise);if(state.type==="rejected"){state.error.dispose();recordFault("TEMPLATE_EJS_GUEST_ERROR");throw Error()}if(state.type==="fulfilled"){if(!state.notAPromise&&!runtime.hasPendingJob())return state.value;state.value.dispose()}if(!runtime.hasPendingJob()){recordFault("TEMPLATE_ASYNC_UNSETTLED");throw Error()}if(++jobs>limits.promiseJobs){recordFault("TEMPLATE_PROMISE_LIMIT");throw Error()}const job=runtime.executePendingJobs(1);if(job.error){job.dispose();recordFault("TEMPLATE_EJS_GUEST_ERROR");throw Error()}job.dispose()}}finally{promise?.dispose();for(const handle of handles)handle.dispose()}}const begin=()=>{if(disposed)throw Error("TEMPLATE_DISPOSED");if(fault)throw Error(fault.code);deadline=performance.now()+limits.vmDeadlineMs};let creation;let rootContentSha256="";const basis=()=>({sourcePointer:pointer2,contentSha256:rootContentSha256,sourceSnapshotSha256:snapshot.sourceSnapshotSha256,snapshotSha256:snapshot.snapshotSha256});const publicPacket=value=>{const wire=JSON.stringify(value);if(Buffer.byteLength(wire,"utf8")>limits.outputBytes)throw Error("TEMPLATE_OUTPUT_LIMIT");return JSON.parse(wire)};return{render(resource){if(disposed)return{kind:"refused",diagnostic:{code:"TEMPLATE_DISPOSED",sourcePointer:resource.sourcePointer}};if(creation){if(creation.pointer===resource.sourcePointer&&creation.text===resource.text)return structuredClone(creation.result);return{kind:"refused",diagnostic:{code:"TEMPLATE_PREPARATION_SOURCE_CHANGED",sourcePointer:resource.sourcePointer}}}pointer2=resource.sourcePointer;rootContentSha256=resource.contentSha256;let result;let returned;try{begin();const descriptor=compileResource(resource);const value=call(run,[descriptor.sourcePointer,descriptor.functionSource]);let text;try{if(context.typeof(value)!=="string")throw Error("TEMPLATE_EJS_RETURN_TYPE");text=context.getString(value)}finally{value.dispose()}if(!reader&&text.length>limits.outputChars||Buffer.byteLength(text,"utf8")+proposalBytes>limits.cumulativeOutputBytes){recordFault("TEMPLATE_OUTPUT_LIMIT");throw Error()}const output={basis:basis(),renderedText:text,reads:[...reads],resourceReads:[...resourceReads.values()],...chatReads.size?{chatReads:[...chatReads.values()]}:{},...reader?{consumerPolicy:consumerPolicy()}:{},activations:[...activations],injections:[...effects],...regexEffects.length?{regexEffects:[...regexEffects]}:{},...ordinary?{ordinaryRoot:ordinary.root}:{},ordinaryReads:[...ordinaryReads],ordinaryReadAll,...messageReadOutput(),ordinaryWrites:[...ordinaryWrites]};result={kind:"rendered",output};returned=publicPacket(result)}catch(error){fromError(error);result={kind:"refused",diagnostic:fault}}creation={pointer:resource.sourcePointer,text:resource.text,result};return returned??structuredClone(result)},invoke(action,nextCapture){const previousConsumer=effectConsumer;effectConsumer=consumer==="reader-render-v1"?consumer:action.kind==="regex"?action.consumer??consumer:consumer;const start2=effects.length;const writeStart=ordinaryWrites.length,activationStart=activations.length,regexStart=regexEffects.length;try{begin();if(!creation||creation.result.kind!=="rendered")throw Error("TEMPLATE_CREATION_REQUIRED");reads.length=0;readKeys.clear();resourceReads.clear();ordinaryReads.clear();ordinaryReadAll=false;activationKeys.clear();chatReads.clear();messageReads.clear();messageReadCount=0;if(nextCapture){const next=validateTemplateSnapshotV1(nextCapture.snapshot);if(next.sessionId!==sourceBasis.sessionId||next.branchId!==sourceBasis.branchId||next.packageSha256!==sourceBasis.packageSha256)throw Error("TEMPLATE_SOURCE_CHANGED");snapshot=next;dependencyRows.clear();resources=new Map(nextCapture.resources.map(row=>[row.id,{...row}]));lore=new Map(snapshot.lore.map(row=>[row.key,row]));privateLore.clear();privateResources.clear();namedBooks.clear();characters.clear();characterDirectory=void 0;worldInfoSettings=nextCapture.worldInfoSettings;ordinary=nextCapture.ordinaryNamespace?structuredClone(nextCapture.ordinaryNamespace):void 0;messageView=nextCapture.ordinaryMessageView?structuredClone(nextCapture.ordinaryMessageView):void 0;initialBinding=nextCapture.initialBinding??snapshot.scopes.find(row=>row.scope==="initial");stagedInitial=nextCapture.initialBinding!==void 0;indexMessages();messageOverlay.clear();cacheOverlay.clear();initialOverlay.clear();cacheRebuilt=stagedInitial&&initialBinding?.valuesSha256!==snapshot.scopes.find(row=>row.scope==="initial")?.valuesSha256;cacheValues=void 0;namedQueues=namedCapture(nextCapture.namedPromptQueues);presetCatalog=nextCapture.presetCatalog;helperMessages=nextCapture.helperMessages;currentCharacterReference=nextCapture.currentCharacterReference;currentCharacter=void 0;macros=nextCapture.macros;macroProjector=void 0;overlay.clear();globalOverlay.clear()}const value=call(invoke,[JSON.stringify(action),JSON.stringify(nextCapture?guestCatalog():null)]);let result;try{result=JSON.parse(context.getString(value))}finally{value.dispose()}return publicPacket({kind:"evaluated",accepted:result.accepted,output:{...effectConsumer?{consumerPolicy:consumerPolicy()}:{},basis:basis(),reads:[...reads],resourceReads:[...resourceReads.values()],...chatReads.size?{chatReads:[...chatReads.values()]}:{},activations:activations.slice(activationStart),injections:effects.slice(start2),...regexEffects.length>regexStart?{regexEffects:regexEffects.slice(regexStart)}:{},...result.regexResults===void 0?{}:{regexResults:result.regexResults},...ordinary?{ordinaryRoot:ordinary.root}:{},ordinaryReads:[...ordinaryReads],ordinaryReadAll,...messageReadOutput(),ordinaryWrites:ordinaryWrites.slice(writeStart)}})}catch(error){fromError(error);return{kind:"refused",diagnostic:{...fault}}}finally{effectConsumer=previousConsumer}},dispose}}var bytes=text=>Buffer.byteLength(text,"utf8");var encode=value=>stableJson(value);var limited=(text,maximum)=>{if(bytes(text)>maximum)throw Error("TEMPLATE_INJECTION_RESTORE_LIMIT");return text};var phaseCapture=input=>({snapshot:input.snapshot,resources:input.resources,macros:input.macros,...input.helperMessages===void 0?{}:{helperMessages:input.helperMessages},...input.currentCharacterReference===void 0?{}:{currentCharacterReference:input.currentCharacterReference},...input.initialBinding===void 0?{}:{initialBinding:input.initialBinding},...input.ordinaryNamespace===void 0?{}:{ordinaryNamespace:input.ordinaryNamespace},...input.ordinaryMessageView===void 0?{}:{ordinaryMessageView:input.ordinaryMessageView},...input.namedPromptQueues===void 0?{}:{namedPromptQueues:input.namedPromptQueues},...input.presetCatalog===void 0?{}:{presetCatalog:input.presetCatalog},...input.worldInfoSettings===void 0?{}:{worldInfoSettings:input.worldInfoSettings}});var actionWire=(operationId,actionText,resultText,reads)=>`{"operationId":${JSON.stringify(operationId)},"action":${actionText},"result":${resultText}`+(reads?.length?`,"reads":${encode(reads)}`:"")+"}";var phaseWire=captureText=>`{"capture":${captureText},"actions":[]}`;var skeleton=(engine,capture,resource,creation,consumer,creationReads)=>({schemaVersion:1,encoding:"ejs-host-full-replay-v1",...consumer?{consumer}:{},engine,capture,resource,creation,...creationReads?.length?{creationReads}:{},phases:[]});function replayBaseBytes(engine,capture,resource,consumer,workerBytes){const size=workerBytes??bytes(encode(capture));if(workerBytes===void 0&&size>TEMPLATE_LIMITS_V1.workerInputBytes)throw Error("TEMPLATE_INJECTION_RESTORE_LIMIT");const base=bytes(encode(skeleton(engine,null,resource,null,consumer)))-8+size;if(base+4>TEMPLATE_LIMITS_V1.injectionInputBytes)throw Error("TEMPLATE_INJECTION_RESTORE_LIMIT");return base}var creationReadBytes=rows=>rows?.length?bytes(',"creationReads":'+encode(rows)):0;function startTavernEjsWorkerProgram(deps,engine,command){if(command.kind==="restore")return restoreReplayableTavernEjsHost(deps,engine,command.record);const{capture,resource,consumer}=command.input;const base=replayBaseBytes(engine,capture,resource,consumer,command.captureBytes);return openReplaySession(deps,engine,capture,resource,consumer,base)}function openReplaySession(deps,engine,capture,root2,consumer,recordBytes){const resource={...root2},identity={...engine};let reads=[],expected,readIndex=0;let readFailure;const beginReads=replay=>{reads=[];expected=replay;readIndex=0;readFailure=void 0};const finishReads=()=>{if(readFailure)throw readFailure;if(expected&&readIndex!==expected.length)throw Error("TEMPLATE_REPLAY_READ_CHANGED");expected=void 0;return reads};const host=createTavernEjsHost({...deps,readCaptured(request){let result;if(expected){const row=expected[readIndex++];if(!row||row.schemaVersion!==1||row.encoding!=="ejs-captured-read-v1"||encode(row.request)!==encode(request)){readFailure=Error("TEMPLATE_REPLAY_READ_CHANGED");throw readFailure}result=row.result}else{try{if(!deps.readCaptured)throw Error("TEMPLATE_CAPTURED_READ_UNAVAILABLE");result=deps.readCaptured(request)}catch(error){readFailure=error;throw error}}const owned=structuredClone(result);reads.push({schemaVersion:1,encoding:"ejs-captured-read-v1",request:structuredClone(request),result:owned});return owned}},capture,consumer);let creationReads=[];let creation,closed=false;const phases=[];const operations=new Map;const refusal=code=>({kind:"refused",diagnostic:{code,sourcePointer:resource.sourcePointer}});const close=()=>{closed=true;host.dispose()};const admitBytes=amount=>{if(recordBytes+amount>TEMPLATE_LIMITS_V1.injectionInputBytes)throw Error("TEMPLATE_INJECTION_RESTORE_LIMIT")};return{prepare(replayReads){if(closed)return refusal("TEMPLATE_DISPOSED");if(creation)return structuredClone(creation);try{beginReads(replayReads);const result=host.render(resource),capturedReads=finishReads(),size=bytes(encode(result)),readBytes=creationReadBytes(capturedReads);admitBytes(size+readBytes);creationReads=capturedReads;creation=result;recordBytes+=size+readBytes;return structuredClone(creation)}catch{close();if(readFailure)throw readFailure;return refusal("TEMPLATE_INJECTION_RESTORE_LIMIT")}},invoke(operationId,action,nextCapture,replayReads){if(closed)return refusal("TEMPLATE_DISPOSED");if(!creation||creation.kind!=="rendered")return refusal("TEMPLATE_CREATION_REQUIRED");try{const projected=nextCapture?phaseCapture(nextCapture):null;const captureText=projected?limited(encode(projected),TEMPLATE_LIMITS_V1.workerInputBytes):"null";const actionText=encode(action);const signature=schemaTextSha256(`{"action":${actionText},"capture":${captureText}}`);const previous=operations.get(operationId);if(previous)return previous.signature===signature?structuredClone(previous.result):refusal("TEMPLATE_INJECTION_OPERATION_CHANGED");const newPhase=projected!==null||!phases.length;const previousPhase=newPhase?void 0:phases[phases.length-1];if(previousPhase&&previousPhase.actions.length>=TEMPLATE_LIMITS_V1.injectionScheduleActions)return refusal("TEMPLATE_INJECTION_RESTORE_LIMIT");const phaseBytes=newPhase?bytes(phaseWire(captureText))+(phases.length?1:0):0;const comma=previousPhase?.actions.length?1:0;admitBytes(phaseBytes+comma+bytes(actionWire(operationId,actionText,"null")));const frame=projected?structuredClone(projected):null,savedAction=structuredClone(action);beginReads(replayReads);const result=host.invoke(savedAction,frame??void 0),capturedReads=finishReads();const resultText=encode(result),rowBytes=bytes(actionWire(operationId,actionText,resultText,capturedReads));admitBytes(phaseBytes+comma+rowBytes);const savedResult=result;const phase=previousPhase??{capture:frame,actions:[]};phase.actions.push({operationId,action:savedAction,result:savedResult,...capturedReads.length?{reads:capturedReads}:{}});if(newPhase)phases.push(phase);recordBytes+=phaseBytes+comma+rowBytes;operations.set(operationId,{signature,result:savedResult,phase:phases.length-1,index:phase.actions.length-1});return structuredClone(savedResult)}catch{close();if(readFailure)throw readFailure;return refusal("TEMPLATE_INJECTION_RESTORE_LIMIT")}},delta(operationId){const location=operations.get(operationId);if(!location)return void 0;const phase=phases[location.phase];return structuredClone({phase:location.phase,index:location.index,capture:location.index===0?phase.capture:null,action:phase.actions[location.index]})},creationReads:()=>structuredClone(creationReads),record(){if(!creation)throw Error("TEMPLATE_CREATION_REQUIRED");return structuredClone({...skeleton(identity,capture,resource,creation,consumer,creationReads),phases})},dispose:close}}function restoreReplayableTavernEjsHost(deps,engine,record){const deadline=performance.now()+TEMPLATE_LIMITS_V1.parentDeadlineMs;const checkpoint=()=>{if(performance.now()>=deadline)throw Error("TEMPLATE_REPLAY_TIMEOUT")};if(record.schemaVersion!==1||record.encoding!=="ejs-host-full-replay-v1"||recordSha256(record.engine)!==recordSha256(engine))throw Error("TEMPLATE_REPLAY_ENGINE_CHANGED");const base=replayBaseBytes(record.engine,record.capture,record.resource,record.consumer);const creationText=encode(record.creation);let total=base+bytes(creationText)+creationReadBytes(record.creationReads);const admitted=[];for(const phase of record.phases){checkpoint();if(phase.actions.length>TEMPLATE_LIMITS_V1.injectionScheduleActions)throw Error("TEMPLATE_INJECTION_RESTORE_LIMIT");const capture=phase.capture?phaseCapture(phase.capture):null;const captureText=capture?encode(capture):"null";total+=bytes(phaseWire(captureText))+(admitted.length?1:0);const hashes=[];for(let index=0;index<phase.actions.length;index++){const row=phase.actions[index],resultText=encode(row.result);total+=bytes(actionWire(row.operationId,encode(row.action),resultText,row.reads))+(index?1:0);if(total>TEMPLATE_LIMITS_V1.injectionInputBytes)throw Error("TEMPLATE_INJECTION_RESTORE_LIMIT");hashes.push(schemaTextSha256(resultText));checkpoint()}admitted.push({capture,actions:phase.actions,hashes})}if(total>TEMPLATE_LIMITS_V1.injectionInputBytes)throw Error("TEMPLATE_INJECTION_RESTORE_LIMIT");const creationHash=schemaTextSha256(creationText);checkpoint();const session=openReplaySession(deps,engine,structuredClone(record.capture),record.resource,record.consumer,base);try{checkpoint();if(recordSha256(session.prepare(record.creationReads??[]))!==creationHash)throw Error("TEMPLATE_REPLAY_CREATION_CHANGED");checkpoint();for(const phase of admitted){for(let index=0;index<phase.actions.length;index++){checkpoint();const row=phase.actions[index];const actual=session.invoke(row.operationId,row.action,index===0?phase.capture??void 0:void 0,row.reads??[]);if(recordSha256(actual)!==phase.hashes[index])throw Error("TEMPLATE_REPLAY_ACTION_CHANGED");checkpoint()}}return session}catch(error){session.dispose();throw error}}import{posix}from"node:path";function withProfileRealm(quickjs2,input,evaluate,modules){const runtime=quickjs2.newRuntime();runtime.setMemoryLimit(TEMPLATE_LIMITS_V1.vmMemoryBytes);runtime.setMaxStackSize(TEMPLATE_LIMITS_V1.vmStackBytes);const deadline=performance.now()+TEMPLATE_LIMITS_V1.vmDeadlineMs;runtime.setInterruptHandler(()=>performance.now()>=deadline);if(modules)runtime.setModuleLoader(name=>{const source=Object.hasOwn(modules,name)?modules[name]:void 0;if(source===void 0)throw Error("COMMUNITY_PROFILE_IMPORT_UNAVAILABLE");return source},(base,name)=>name.startsWith(".")?posix.normalize(posix.join(posix.dirname(base),name)):name);const context=runtime.newContext();const checked=result=>{if(result.error){const error=context.dump(result.error);result.error.dispose();throw Error("COMMUNITY_PROFILE_MODULE_FAILED",{cause:error})}return result.value};let jobs=0;const settle=handle=>{while(runtime.hasPendingJob()){if(++jobs>TEMPLATE_LIMITS_V1.promiseJobs)throw Error("COMMUNITY_PROFILE_MODULE_JOB_LIMIT");const job=runtime.executePendingJobs(1);if(job.error){job.dispose();throw Error("COMMUNITY_PROFILE_MODULE_FAILED")}job.dispose()}if(performance.now()>=deadline)throw Error("TEMPLATE_VM_TIMEOUT");const state=context.getPromiseState(handle);if(state.type==="pending")throw Error("COMMUNITY_PROFILE_MODULE_UNSETTLED");if(state.type==="rejected"){const error=context.dump(state.error);state.error.dispose();throw Error("COMMUNITY_PROFILE_MODULE_FAILED",{cause:error})}try{if(context.eq(state.value,context.true))return true;if(context.eq(state.value,context.false))return false}finally{if(!state.notAPromise)state.value.dispose()}};try{const setup=checked(context.evalCode(`(() => {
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
    })();`,"profile-basis.js"));setup.dispose();return evaluate({context,checked,settle})}finally{context.dispose();runtime.dispose()}}function evaluateCommunityProfileModuleV1(quickjs2,input){return withProfileRealm(quickjs2,input,({context,checked,settle})=>{const execution=checked(context.evalCode(`import configuration from ${JSON.stringify(input.entry)};
      const predicates=[];
      const answers=JSON.parse(${JSON.stringify(JSON.stringify(input.answers??null))});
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
    `,"nexttavern-profile-evaluation.mjs",{type:"module"}));try{settle(execution)}finally{execution.dispose()}const result=context.getProp(context.global,"__profileResult");try{return JSON.parse(context.getString(result))}finally{result.dispose()}},input.modules)}var conditionRunner=String.raw`(() => {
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
})()`;function evaluateCommunityPresetConditionsV1(quickjs2,input,readChat){return withProfileRealm(quickjs2,input,({context,checked,settle})=>{const decisions=Object.create(null),errors=[];const run=checked(context.evalCode(conditionRunner,"preset-conditions.js"));const provider=context.newString(JSON.stringify(input.provider));const chat=context.newFunction("readPresetChat",()=>context.newString(readChat()));const type=context.newString(input.type||"normal");try{for(const entry of input.entries){const id=String(entry.identifier),wire=context.newString(JSON.stringify(entry));try{const promise=checked(context.callFunction(run,context.undefined,wire,provider,chat,type));try{const decision=settle(promise);if(decision===void 0)errors.push(id);decisions[id]=decision===true}finally{promise.dispose()}}finally{wire.dispose()}}return{decisions,errors}}finally{type.dispose();chat.dispose();provider.dispose();run.dispose()}})}var root=new URL("../",import.meta.url);var require2=createRequire(new URL("package.json",root));var compiler=require2("./node_modules/ejs");var core=await import(new URL("node_modules/quickjs-emscripten-core/dist/index.mjs",root).href);var variant=await import(new URL("node_modules/@jitl/quickjs-wasmfile-release-sync/dist/index.mjs",root).href);var quickjs=await core.newQuickJSWASMModuleFromVariant(variant.default);var currentRead;var parkedMs=0;var start=workerData;var dependencies={quickjs,compiler,readCaptured:request=>{if(!currentRead)throw Error("TEMPLATE_CAPTURED_READ_UNAVAILABLE");return currentRead(request)},parkedMs:()=>parkedMs,lodashGuestSource:readFileSync(require2.resolve("nexttavern-mvu-lodash/lodash.min.js"),"utf8")};var programs=new Map;var post=reply=>start.completionPort.postMessage({completedAt:performance.now(),reply});parentPort.on("message",command=>{let ordinal=0;parkedMs=0;function read(request){const sequence=++ordinal,control=new Int32Array(command.readControl);command.readPort.postMessage({ordinal:sequence,request});const started=performance.now();for(let completed=Atomics.load(control,0);completed!==sequence;completed=Atomics.load(control,0))Atomics.wait(control,0,completed);parkedMs+=performance.now()-started;const response2=receiveMessageOnPort(command.readPort)?.message;if(!response2||response2.ordinal!==sequence)throw Error("TEMPLATE_CAPTURED_READ_PROTOCOL");if(response2.kind==="failed")throw Error(response2.code);return response2.result}currentRead=read;let session=programs.get(command.programId);const response={id:command.id,programId:command.programId};try{if(command.kind==="profile-configuration"){post({...response,kind:"profile-configuration",output:evaluateCommunityProfileModuleV1(quickjs,command.input)})}else if(command.kind==="preset-conditions"){post({...response,kind:"preset-conditions",output:evaluateCommunityPresetConditionsV1(quickjs,command.input,()=>read({kind:"preset-chat"}))})}else if(command.kind==="prepare"||command.kind==="restore"){session=startTavernEjsWorkerProgram(dependencies,start.identity,command);programs.set(command.programId,session);post({...response,kind:"created",creation:session.prepare(),creationReads:session.creationReads()})}else if(command.kind==="dispose"){session?.dispose();programs.delete(command.programId);post({...response,kind:"disposed"})}else{if(!session)throw Error("TEMPLATE_EJS_PROGRAM_RETIRED");if(command.kind==="checkpoint")post({...response,kind:"checkpoint",record:session.record()});else{const result=session.invoke(command.operationId,command.action,command.capture);post({...response,kind:"invoked",output:{result,delta:session.delta(command.operationId)}})}}}catch(error){session?.dispose();programs.delete(command.programId);post({...response,kind:"failed",code:error instanceof Error?error.message:"TEMPLATE_EJS_WORKER_FAILED"})}finally{currentRead=void 0;command.readPort.close()}});parentPort.on("close",()=>{for(const session of programs.values())session.dispose();programs.clear()});post({id:0,kind:"ready"});
