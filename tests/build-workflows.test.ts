import { expect, test } from 'bun:test'
import { readAction, readWorkflow } from './workflow-file'

type Step = { uses?:string, if?:string, run?:string, with?:Record<string,string>, env?:Record<string,string> }

test('Android の Gradle キャッシュを Rust のロックファイルから独立して保存・復元する', () => {
  const action = readAction('android-cache') as {runs:{steps:Step[]}}
  const gradle = action.runs.steps.find(step=>step.with?.key.startsWith('gradle-android-'))
  expect(gradle?.uses).toBe('actions/cache@v6')
  expect(gradle?.with?.path).toContain('~/.gradle/caches/modules-2')
  expect(gradle?.with?.key).not.toContain('Cargo.lock')
  expect(gradle?.with?.['restore-keys']).toBe('gradle-android-v1-')
  for (const name of ['beta','release','check-android']) {
    const workflow = readWorkflow(name) as {jobs:Record<string,{steps?:Step[]}>}
    expect(Object.values(workflow.jobs).flatMap(job=>job.steps??[]).map(step=>step.uses))
      .toContain('./.github/actions/android-cache')
  }
})

test('通常版とベータ版で署名専用ステップを配布ファイルのアップロード前に実行する',()=>{
  for(const name of ['release','beta']){
    const workflow = readWorkflow(name) as {
      jobs:Record<string,{steps:Step[]}>
    }
    const steps=(workflow.jobs.android ?? workflow.jobs.build).steps
    const sign=steps.findIndex(s=>s.run?.includes('scripts/sign-android.sh'))
    expect(sign).toBeGreaterThan(steps.findIndex(s=>s.run?.includes('bun run build:android')))
    expect(sign).toBeLessThan(steps.findIndex(s=>s.uses?.startsWith('actions/upload-artifact')))
    if(name==='release')expect(steps[sign].if).toBe("matrix.platform == 'android'")
    else expect(workflow.jobs.android).toBeDefined()
    expect(steps[sign].env?.ANDROID_SIGNING_BUNDLE).toContain('secrets.ANDROID_SIGNING_BUNDLE')
  }
})

test('macOS は版番号の書き換え前にホストと両 CPU の依存物を保存・復元する', () => {
  const action = readAction('macos-cache') as {runs:{steps:Step[]}}
  const cache = action.runs.steps.find(step=>step.uses==='actions/cache@v6')?.with
  for(const dir of ['release','aarch64-apple-darwin/release','x86_64-apple-darwin/release']) {
    expect(cache?.path.split('\n')).toContain('src-tauri/target/'+dir)
  }
  expect(cache?.path).not.toContain('universal-apple-darwin')
  expect(cache?.key).toContain('Cargo.lock')
  expect(cache?.key).toContain('steps.toolchain.outputs.rust')
  for(const name of ['beta','release','check-macos']) {
    const workflow = readWorkflow(name) as {jobs:Record<string,{steps:Step[]}>, on:{push?:unknown}}
    const steps = (workflow.jobs.build ?? workflow.jobs.macos).steps
    const index = steps.findIndex(step=>step.uses==='./.github/actions/macos-cache')
    expect(index).toBeGreaterThanOrEqual(0)
    expect(index).toBeLessThan(steps.findIndex(step=>step.run?.includes('bun run build:macos')))
    const mac = steps.find(step=>step.run?.includes('bun run build:macos'))
    expect(mac?.env?.CARGO_PROFILE_RELEASE_LTO).toBe(name==='beta'?'off':undefined)
    expect(steps[index].with?.profile).toBe(name==='beta'?'beta-no-lto-v1':undefined)
    if(name==='check-macos') {
      expect(workflow.on.push).toBeUndefined()
      continue
    }
    expect(index).toBeLessThan(steps.findIndex(step=>step.run?.includes('scripts/version.mjs')))
    if(name==='beta'){
      expect(workflow.jobs.macos).toBeDefined()
      expect(steps.some(s=>s.uses?.startsWith('actions/cache'))).toBe(false)
      continue
    }
    expect(steps[index].if).toBe("matrix.platform == 'macos-universal'")
    expect(steps.find(step=>step.uses?.startsWith('actions/cache'))?.if).toContain("matrix.platform != 'macos-universal'")
  }
})
