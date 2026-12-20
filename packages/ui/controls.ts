import './controls.css'

// Only static labels and class names from the templates belong here.
export const button = (key: string, label: string) =>
  `<button class="${key}"><span>${label}</span></button>`

export function textBox(key:string, label:string, kind:'decimal'|'url'='decimal', initial=0) {
  const attrs=kind==='url'
    ? 'type="url" placeholder="https://…" spellcheck="false"'
    : `type="text" inputmode="decimal" value="${initial}"`
  return `<label>${label}<span class="vertical-control text-box ${kind}"><input class="${key}" ${attrs}></span></label>`
}

export function slider(key:string, label:string, min:number, max:number, step:number, value:number) {
  return `<span class="vertical-control slider"><input type="range" class="${key}" aria-label="${label}"
    aria-orientation="vertical" min="${min}" max="${max}" step="${step}" value="${value}"></span>`
}
