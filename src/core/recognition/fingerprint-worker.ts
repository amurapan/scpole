import {fingerprint} from './fingerprint';
self.onmessage=(event:MessageEvent<ArrayBuffer>)=>{try{self.postMessage({result:fingerprint(new Int16Array(event.data))});}catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)});}};
