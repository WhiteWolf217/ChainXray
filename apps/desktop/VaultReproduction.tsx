import React, {useState} from 'react';

export function VaultReproduction({api,rows,onRefresh}:any) {
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<any>(null);
 const record=result??rows.find((row:any)=>row.kind==='reproduce');
 const run=async()=>{
  setBusy(true);setError('');
  try {
   const next=await api('reproduce');setResult(next);
   try{await onRefresh();}catch{setError('Reproduction completed, but the workspace list could not refresh. Reopen Findings to reload it.');}
  } catch(e){setError(e instanceof Error?e.message:String(e));}
  finally{setBusy(false);}
 };
 return <section className="vault-reproduction" aria-busy={busy}>
  <small className="vault-label">OFFLINE DEMO · BUNDLED CONTRACT</small>
  <h2>Vault reproduction</h2>
  <p>Run a Forge test against the intentionally vulnerable bundled vault. The test deploys a fresh vault and proves that an unauthorized attacker can change its owner.</p>
  <p className="vault-help">No previous simulation, running chain or wallet connection is required. This tests the demo contract, not your captured live transactions.</p>
  <button disabled={busy} onClick={run}>{busy?'Running Forge…':'Run vault reproduction'}</button>
  {busy&&<p role="status">Compiling the fixture and running the takeover test locally. This can take up to 30 seconds.</p>}
  {error&&<p role="alert" className="failure-detail">{error}</p>}
  {!busy&&record&&<div className="vault-result">
   <div className="transaction-status succeeded" role="status"><strong>Vault reproduction passed</strong><p>The bundled test confirmed an unauthorized owner change. The result is saved in this workspace.</p></div>
   <p><strong>Test:</strong> <code>testUnauthorizedTakeover</code> · <strong>Scope:</strong> isolated Forge fixture</p>
   <details open><summary>Forge test output</summary><pre>{record.output.output}</pre></details>
   <details><summary>Reproduction test source</summary><pre>{record.output.test}</pre></details>
  </div>}
 </section>;
}
