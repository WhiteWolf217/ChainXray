import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeEventTopics,encodeAbiParameters,parseAbiParameters,stringToHex} from 'viem';
import {ENTITY_EVENTS_ABI} from '@arkiv-network/sdk';
import {publicFinding,queryFindings,configureArkiv,arkivStatus,arkivQueryError,checkArkivConnection,publishFinding} from '../engine/public-findings.ts';
test('desktop Arkiv settings return status and address without exposing credentials',()=>{
 const key='0x'+'01'.repeat(32);
 const state=configureArkiv({testKey:key,accessKey:'private-access-token'});
 assert.equal(state.configured,true);
 assert.match(state.publisher!,/^0x[0-9a-f]{40}$/i);
 assert.ok(!JSON.stringify(state).includes(key));
 assert.ok(!JSON.stringify(arkivStatus()).includes('private-access-token'));
 assert.throws(()=>configureArkiv({testKey:'invalid',accessKey:''}),/valid dedicated/);
 assert.equal(arkivStatus().publisher,state.publisher);
 configureArkiv({clear:true});
});
test('public preview excludes private evidence even when nested values contain secrets',()=>{
 const result=publicFinding({input:{origin:'https://private.example',signature:'SECRET',params:[{from:'PRIVATE'}]},output:{uniswap:{parameters:{recipient:'PRIVATE'},warnings:['SECRET']}}});
 assert.deepEqual(Object.keys(result),['protocol','category','summary']);
 assert.ok(!JSON.stringify(result).includes('SECRET'));
 assert.ok(!JSON.stringify(result).includes('PRIVATE'));
 assert.throws(()=>publicFinding({output:{}}));
});
test('invalid publisher is rejected before any network call',async()=>{await assert.rejects(queryFindings('invalid'),/publisher wallet/);});
test('Arkiv read errors expose a diagnosis without leaking credential-bearing URLs',()=>{
 const inner={status:401,message:'https://private.example/SECRET'};
 assert.match(arkivQueryError({cause:inner}).message,/rejected access/);
 assert.ok(!arkivQueryError({cause:inner}).message.includes('SECRET'));
 assert.match(arkivQueryError({status:429}).message,/rate limit/);
 assert.match(arkivQueryError({name:'TimeoutError'}).message,/timed out/);
});

test('MetaMask key format is normalized and partial updates preserve the other credential',()=>{
 try{
  const state=configureArkiv({testKey:'  '+'01'.repeat(32)+'  ',accessKey:'first-token'});
  assert.equal(state.configured,true);
  assert.equal(configureArkiv({testKey:'',accessKey:'second-token'}).publisher,state.publisher);
  assert.equal(configureArkiv({testKey:'02'.repeat(32),accessKey:''}).accessKeyConfigured,true);
  for(const accessKey of ['ark_live_abc…xyz','ark_live_abc...xyz','https://rpc.example/key','curl --json secret']){
   assert.throws(()=>configureArkiv({testKey:'',accessKey}),/full Arkiv access key/);
  }
  assert.equal(arkivStatus().configured,true);
 }finally{configureArkiv({clear:true});}
});

test('read connection checks Rabdi query and publisher balance without signing',async()=>{
 configureArkiv({testKey:'01'.repeat(32),accessKey:'test-access-token'});
 const calls:string[]=[];
 const fetchFn=async(url:any,options:any)=>{
  assert.ok(String(url).endsWith('/test-access-token'));
  const body=JSON.parse(options.body);calls.push(body.method);
  assert.ok(!body.method.includes('send'));
  const result=body.method==='eth_chainId'?'0x76edaf':body.method==='eth_getBalance'?'0x8ac7230489e80000':{data:[],blockNumber:'0x1'};
  return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result}));
 };
 try{
  const result=await checkArkivConnection(fetchFn);
  assert.equal(result.chainId,7794095);
  assert.equal(result.balance,'10');
  assert.equal(result.readable,true);
  assert.equal(calls.length,3);
  assert.ok(!JSON.stringify(result).includes('test-access-token'));
 }finally{configureArkiv({clear:true});}
});

test('publisher preflight rejects empty accounts before signing and errors remain safe',async()=>{
 configureArkiv({testKey:'01'.repeat(32),accessKey:'test-token'});
 const calls:string[]=[];
 try{
  await assert.rejects(publishFinding({protocol:'ethereum',category:'debug-lifecycle',summary:'Test'},async(_url,options)=>{
   const body=JSON.parse(options!.body as string);calls.push(body.method);
   return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:body.method==='eth_chainId'?'0x76edaf':'0x0'}));
  }),/needs test GLM/);
  assert.deepEqual(calls,['eth_chainId','eth_getBalance']);
  assert.match(arkivQueryError({cause:{name:'InsufficientFundsError',message:'SECRET'}},'publish').message,/needs test GLM/);
  assert.match(arkivQueryError({name:'TimeoutError'},'publish').message,/before retrying/);
  assert.ok(!arkivQueryError({cause:{message:'SECRET'}},'publish').message.includes('SECRET'));
 }finally{configureArkiv({clear:true});}
});

test('Arkiv query trims public addresses and maps rejected access without leaking keys',async()=>{
 configureArkiv({testKey:'',accessKey:'test-query-token'});
 try{
  const page=await queryFindings('  0x1111111111111111111111111111111111111111  ',async(_url,options)=>{
   const body=JSON.parse(options!.body as string);
   assert.equal(body.method,'arkiv_query');
   return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:{data:[],blockNumber:'0x10'}}));
  });
  assert.equal(page.entities.length,0);
  assert.equal(page.blockNumber,16n);
  await assert.rejects(queryFindings('0x1111111111111111111111111111111111111111',async()=>new Response('SECRET',{status:403})),error=>{
   assert.match((error as Error).message,/rejected access/);
   assert.ok(!(error as Error).message.includes('SECRET'));
   assert.ok(!(error as Error).message.includes('test-query-token'));
   return true;
  });
 }finally{configureArkiv({clear:true});}
});

test('confirmed publication includes its actual publisher and entity receipt (fully mocked RPC)',async()=>{
 const key='01'.repeat(32),access='publication-test-token';
 const publisher=configureArkiv({testKey:key,accessKey:access}).publisher!;
 const hash=('0x'+'a'.repeat(64)) as `0x${string}`,entityKey=('0x'+'b'.repeat(64)) as `0x${string}`;
 const calls:string[]=[];
 try{
  // Use the real failing lifecycle preview, not a short placeholder that hides SDK limits.
  const preview=publicFinding({kind:'trace_read',output:{status:'traced',hook:'metamask-sdk'}});
  assert.ok(Buffer.byteLength(preview.summary,'utf8')>128);
  const result=await publishFinding(preview,async(url,options)=>{
   assert.ok(String(url).endsWith('/'+access));
   const body=JSON.parse(options!.body as string);calls.push(body.method);
   let value:any;
   if(body.method==='eth_fillTransaction')return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,error:{code:-32601,message:'Method not found'}}));
   switch(body.method){
    case 'eth_chainId':value='0x76edaf';break;
    case 'eth_getBalance':value='0x8ac7230489e80000';break;
    case 'eth_blockNumber':value='0x100';break;
    case 'eth_estimateGas':assert.ok(body.params[0].data.includes(stringToHex(preview.summary).slice(2)));value='0x50000';break;
    case 'eth_getTransactionCount':value='0x0';break;
    case 'eth_gasPrice':case 'eth_maxPriorityFeePerGas':value='0x1';break;
    case 'eth_getBlockByNumber':value={number:'0x100',hash,type:'0x2',baseFeePerGas:'0x1',gasLimit:'0x1000000',gasUsed:'0x0',timestamp:'0x1',transactions:[]};break;
    case 'eth_sendRawTransaction':value=hash;break;
    case 'eth_getTransactionReceipt':value={transactionHash:hash,transactionIndex:'0x0',blockHash:hash,blockNumber:'0x100',from:publisher,to:'0x4400000000000000000000000000000000000044',cumulativeGasUsed:'0x50000',gasUsed:'0x50000',effectiveGasPrice:'0x1',status:'0x1',type:'0x2',logsBloom:'0x'+'0'.repeat(512),logs:[{address:'0x4400000000000000000000000000000000000044',topics:encodeEventTopics({abi:ENTITY_EVENTS_ABI,eventName:'EntityCreated',args:{entityKey,owner:publisher as `0x${string}`}}),data:encodeAbiParameters(parseAbiParameters('uint64,uint8'),[123456n,0]),blockNumber:'0x100',transactionHash:hash,transactionIndex:'0x0',blockHash:hash,logIndex:'0x0',removed:false}]};break;
    default:throw Error('Unexpected mock RPC method: '+body.method);
   }
   return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:value}));
  });
  assert.equal(result.publisher,publisher);
  assert.equal(result.txHash,hash);
  assert.equal(result.entityKey,entityKey);
  assert.equal(result.chainId,7794095);
  assert.equal(result.schema,'chainxray.findings.v2');
  assert.equal(result.expiresAt,123456n);
  assert.ok(calls.includes('eth_sendRawTransaction'));
  assert.ok(!JSON.stringify(result,(_k,v)=>typeof v==='bigint'?String(v):v).includes(key));
 }finally{configureArkiv({clear:true});}
});

test('queries decode full lifecycle summaries and retain legacy v1 observations',async()=>{
 const summary=publicFinding({kind:'trace_read',output:{status:'traced',hook:'metamask-sdk'}}).summary;
 const owner='0x37B85b59CD670212c7D1e07cD8DfC05C1cf8B211';
 const calls:string[]=[];
 const page=await queryFindings('  '+owner+'  ',async(_url,options)=>{
  const body=JSON.parse(options!.body as string);
  assert.equal(body.method,'arkiv_query');
  const request=JSON.stringify(body.params);calls.push(request);
  assert.match(request,/37b85b59cd670212c7d1e07cd8dfc05c1cf8b211/i);
  const legacy=request.includes('chainxray.findings.v1');
  const schema=legacy?'chainxray.findings.v1':'chainxray.findings.v2';
  const data=[{key:'0x'+(legacy?'b':'a').repeat(64),owner:owner.toLowerCase(),expiresAt:'0x100000',attributes:[
   {name:'arkiv.schema',type:'str',value:schema},
   {name:'protocol',type:'str',value:'ethereum'},
   {name:'category',type:'str',value:'debug-lifecycle'},
   {name:'summary',type:legacy?'str':'bytes',value:legacy?'Legacy observation':stringToHex(summary)}
  ]}];
  return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:{data,blockNumber:legacy?'0x11':'0x10'}}));
 });
 assert.equal(calls.length,2);
 assert.equal(page.entities.length,2);
 assert.equal(page.entities[0].summary.value,summary);
 assert.equal(page.entities[1].summary.value,'Legacy observation');
 assert.equal(page.skipped,0);
 assert.equal(page.blockNumber,16n);
});
