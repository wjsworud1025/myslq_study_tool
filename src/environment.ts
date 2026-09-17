declare global {
  interface Window {
    astaraEnvironment?: {
      load: () => Record<string,string>;
      save: (values: Record<string,string>) => {ok?:boolean;error?:string};
      remember: (profile:any) => Promise<any>;
      status: () => Promise<{enabled:boolean}>;
      forget: () => Promise<any>;
      context: (value:any) => Promise<void>;
      restore: (id?:string) => Promise<{session:any;profile:any}|null>;
      manual: () => Promise<void>;
    };
  }
}
export function saveEnvironment() {
  if (!window.astaraEnvironment) return;
  const values=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('astara-')).map(k=>[k,localStorage.getItem(k)!]));
  const result=window.astaraEnvironment.save(values);
  if(result.error) throw Error(result.error);
}
export function hydrateEnvironment() {
  const values=window.astaraEnvironment?.load();
  if(values) for(const [key,value] of Object.entries(values)) localStorage.setItem(key,value);
}
