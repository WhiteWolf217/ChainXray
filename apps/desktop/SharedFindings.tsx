import React,{useEffect,useState} from 'react';
import {ArkivSettings} from './ArkivSettings';

const pretty=(value:any)=>JSON.stringify(value,null,2);
const text=(value:any)=>String(value?.value??value??'');

export function SharedFindings({rows,api,onRefresh,onExport}:any){
 const [id,setId]=useState(''),[preview,setPreview]=useState<any>(null),[owner,setOwner]=useState('');
 const [publication,setPublication]=useState<any>(null),[query,setQuery]=useState<any>(null),[queriedOwner,setQueriedOwner]=useState('');
 const [busy,setBusy]=useState(''),[publishError,setPublishError]=useState(''),[queryError,setQueryError]=useState(''),[configured,setConfigured]=useState(false);
 const saved=publication??rows.find((row:any)=>row.kind==='arkiv_publish');
 const receipt=saved?.output;
 useEffect(()=>{let active=true;api('arkiv_status').then((status:any)=>{if(active){setConfigured(status.configured);setOwner(current=>current||receipt?.publisher||status.publisher||'');}}).catch(()=>{});return()=>{active=false;};},[]);
 const read=async(address:string)=>{
  setQueryError('');setQuery(null);setQueriedOwner(address);
  try{const result=await api('arkiv_query',{owner:address});setQuery(result);}
  catch(e){setQueryError(e instanceof Error?e.message:String(e));}
 };
 const loadPreview=async()=>{setBusy('preview');setPublishError('');try{setPreview(await api('public_preview',{id}));}catch(e){setPublishError(e instanceof Error?e.message:String(e));}finally{setBusy('');}};
 const publish=async()=>{
  setBusy('publish');setPublishError('');
  try{
   const record=await api('arkiv_publish',{id,confirmation:JSON.stringify(preview)});
   setPublication(record);
   const address=record.output.publisher;
   if(address){setOwner(address);await read(address);}
   try{await onRefresh();}catch{setPublishError('Publication was confirmed, but the workspace list could not refresh. Keep the transaction details below.');}
  }catch(e){setPublishError(e instanceof Error?e.message:String(e));}
  finally{setBusy('');}
 };
 const observations=query?.entities??[];
 return <>
  <section>
   <h2>1. Preview and publish an observation</h2>
   <p>Preview the public fields, then publish to Rabdi. Exporting JSON saves a local file; it does not upload to Arkiv. Raw captures remain local.</p>
   <label className="form-label">Evidence to share<select value={id} onChange={e=>{setId(e.target.value);setPreview(null);setPublishError('');}}><option value="">Select swap or lifecycle evidence</option>{rows.filter((row:any)=>row.output?.uniswap||['wallet_outcome','receipt_read','trace_read'].includes(row.kind)).map((row:any)=><option key={row.id} value={row.id}>{row.id.slice(0,12)} · {row.output.functionName||row.kind}</option>)}</select></label>
   <button disabled={Boolean(busy)||!id} onClick={loadPreview}>{busy==='preview'?'Loading preview…':'Preview public fields'}</button>
   {preview&&<div className="arkiv-preview"><pre>{pretty(preview)}</pre><p>Publishing pays fees from the configured publisher account. The observation is public and expires after seven days; copies may remain elsewhere.</p><button disabled={Boolean(busy)||!configured} onClick={publish}>{busy==='publish'?'Publishing and checking Rabdi…':'Publish preview to Rabdi testnet'}</button><button disabled={Boolean(busy)} onClick={()=>onExport('public-observation.json',pretty(preview))}>Export sanitized JSON offline</button>{!configured&&<p>Configure a funded publisher account in Arkiv connection below before publishing.</p>}</div>}
   {busy==='publish'&&<p role="status">Waiting for publication confirmation and querying the publishing account. Avoid clicking Publish again while this runs.</p>}
   {publishError&&<p role="alert" className="failure-detail">{publishError}</p>}
   {receipt&&<div className="arkiv-published"><h3>Publication confirmed on Rabdi</h3><p>Saved publication{saved.time?' · '+new Date(saved.time).toLocaleString():''}. Querying does not replace these confirmation details.</p><dl><dt>Publisher</dt><dd><code>{receipt.publisher||'Not recorded by this older build; check the transaction sender.'}</code></dd><dt>Transaction hash</dt><dd><code>{receipt.txHash}</code></dd><dt>Entity key</dt><dd><code>{receipt.entityKey}</code></dd><dt>Expires at block</dt><dd>{text(receipt.expiresAt)}</dd></dl><details><summary>Publication receipt</summary><pre>{pretty(receipt)}</pre></details></div>}
  </section>
  <section>
   <h2>2. Find published observations</h2><p>Use the publishing account shown in the confirmation, which may differ from the wallet connected to your dapp.</p>
   <label className="form-label">Publisher wallet address<input aria-label="Publisher wallet" placeholder="0x…" value={owner} onChange={e=>{setOwner(e.target.value);setQuery(null);setQueryError('');}}/></label>
   <button disabled={Boolean(busy)||!owner.trim()} onClick={async()=>{setBusy('query');try{await read(owner.trim());}finally{setBusy('');}}}>{busy==='query'?'Querying Rabdi…':'Query Arkiv'}</button>
   {queryError&&<p role="alert" className="failure-detail">{queryError}</p>}
   {query&&<div className="arkiv-observations"><p><strong>{observations.length} published observation{observations.length===1?'':'s'} found</strong> · Rabdi block {text(query.blockNumber)}</p><p className="arkiv-query-owner">Publisher queried: <code>{queriedOwner}</code></p>
    {!observations.length&&<p role="status">No matching active observations were found. A query is not an upload confirmation. Publish a preview first, check the publisher address, or retry shortly after a confirmed publication while the query index catches up.</p>}
    {observations.map((entity:any)=><article className="arkiv-observation" key={text(entity.$key)}><h3>{text(entity.protocol)} · {text(entity.category)}</h3><p>{text(entity.summary)}</p><small>Entity: <code>{text(entity.$key)}</code></small></article>)}
    {query.skipped>0&&<p className="status-warning">{query.skipped} records were skipped because they do not match this observation schema.</p>}
    <details><summary>Raw Arkiv query response</summary><pre>{pretty(query)}</pre></details>
   </div>}
  </section>
  <section><ArkivSettings api={api} onChange={(status:any)=>{setConfigured(status.configured);setOwner(status.publisher||'');setQuery(null);}}/></section>
 </>;
}
