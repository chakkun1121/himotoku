import { readFileSync } from 'node:fs'

export function workflowSource(name:string) {
  return readFileSync('.github/workflows/'+name+'.yml','utf8')
}

export function readWorkflow(name:string) {
  return Bun.YAML.parse(workflowSource(name))
}

export function readAction(name:string) {
  return Bun.YAML.parse(readFileSync('.github/actions/'+name+'/action.yml','utf8'))
}
