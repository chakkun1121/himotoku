type Values=Record<string,string>
type Save=(values:Values,migrate:boolean)=>Promise<Values>
let desktop:Values|undefined
let save:Save|undefined
let pending=Promise.resolve()

// Desktop editions already have separate directories, so a file can also
// be carried from beta to stable without bringing a cached release across.
function settingKey(key:string){
  return key.startsWith('updates:')?'check-for-updates':key
}

export async function loadPreferences(channel:string,store:Save) {
  const legacy:Values={}
  for(const key of ['himotoku:minimap','himotoku:scrollbar','himotoku:threshold',
    'himotoku:progress','himotoku.print.correction','updates:'+channel]){
    const value=localStorage.getItem(key)
    if(value!==null)legacy[key]=value
  }
  // Remove the old entries only after an atomic write has succeeded.
  desktop=await store(Object.fromEntries(Object.entries(legacy).map(([k,v])=>[settingKey(k),v])),true)
  save=store
  for(const key of Object.keys(legacy))localStorage.removeItem(key)
}

export const preferences={
  get desktop(){return !!desktop},
  getItem(key:string){
    return desktop ? desktop[settingKey(key)]??null : localStorage.getItem(key)
  },
  setItem(key:string,value:string){
    if(!desktop||!save)return localStorage.setItem(key,value)
    key=settingKey(key)
    desktop[key]=value
    const write=save
    pending=pending.then(async()=>{await write({[key]:value},false)})
      .catch(error=>console.error('設定を保存できませんでした',error))
  }
}
