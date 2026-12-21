import { betaLabel } from "../scripts/build-label"
import { devVersion } from '../scripts/dev-version.mjs'
import { betaVersion, nextBeta } from '../scripts/beta.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from 'bun:test'
import { nextVersion, parseVersion } from '../scripts/release-version.mjs'

test('修正だけをパッチに限定し、機能追加と混在したらマイナーを上げる', () => {
  expect(nextVersion('0.2.0', ['fix: 起動時の例外を修正', 'fix(ui): 文字切れを修正'])).toBe('0.2.1')
  for (const subjects of [['feat: 設定を追加'], ['fix: 修正', '機能追加'], ['fix!: 仕様変更'], ['未分類']])
    expect(nextVersion('0.1.19', subjects)).toBe('0.2.0')
  expect(nextVersion('0.9.99', ['機能追加'])).toBe('0.10.0')
  expect(nextVersion('1.0.0', ['fix: 修正'])).toBe('1.0.1')
  expect(() => parseVersion('0.2.0-beta.1')).toThrow()
})

test('ベータ版は変更種別に合う正式版に連番を付ける', () => {
  const tags = ['v0.1.19', 'v0.2.0-beta.2', 'v0.2.0-beta.10', 'v0.1.20-beta.1']
  expect(nextBeta(tags, nextVersion('0.1.19', ['feat: 設定']))).toBe('v0.2.0-beta.11')
  expect(nextBeta(tags, nextVersion('0.1.19', ['fix: 修正']))).toBe('v0.1.20-beta.2')
  expect(nextBeta(tags, '0.3.0')).toBe('v0.3.0-beta.1')
  expect(betaVersion('v0.1.20-beta.1')).toBe('0.1.20-beta.1')
  for (const tag of ['v0.1.20', 'v0.1.20-beta.0', 'v0.1.20-beta.01', 'v0.1.20-beta.1/extra'])
    expect(() => betaVersion(tag)).toThrow()
})

test('正式版とベータ版で表示、アプリID、UA、Rust の版を一致させる', () => {
  // Use the unstamped base even when CI has already stamped its checkout.
  const dir = mkdtempSync(join(tmpdir(), 'himotoku-version-'))
  try {
    for (const path of ['public', 'src-tauri']) mkdirSync(join(dir,path))
    for (const [args, version, channel] of [
      [['--stable', '0.2.0'], '0.2.0', 'stable'],
      [['--beta', 'v0.1.20-beta.1'], '0.1.20-beta.1', 'beta']
    ] as const) {
      const read = (path: string) => readFileSync(join(dir, path), 'utf8')
      const write = (path: string, text: string) => writeFileSync(join(dir, path), text)
      write('package.json', '{"version": "0.1.7"}')
      const ua = '{"userAgent": "X11; Linux x86_64 himotoku/0.1.7"}'
      const app = '{"windows": [' + ua + ']}'
      write('src-tauri/tauri.conf.json',
        '{"version": "0.1.7", "identifier": "com.chakkun1121.himotoku", "app":' + app + '}')
      write('src-tauri/tauri.android.conf.json', '{"bundle":{"android":{}},"app":' + app + '}')
      for (const file of ['Cargo.toml', 'Cargo.lock'])
        write('src-tauri/' + file, 'name = "himotoku"\r\nversion = "0.1.7"')
      execFileSync('node', [resolve('scripts/version.mjs'), ...args], { cwd:dir, env:{...process.env,GITHUB_RUN_NUMBER:'43'} })
      expect(JSON.parse(read('src-tauri/tauri.android.conf.json')).bundle.android.versionCode).toBe(1000043)
      expect(JSON.parse(read('public/version.json'))).toEqual({version,channel})
      expect(JSON.parse(read('package.json')).version).toBe(version)
      const config = JSON.parse(read('src-tauri/tauri.conf.json'))
      expect(config.version).toBe(version)
      if (channel==='beta') {
        expect(config.productName).toBe('himotoku-beta')
        expect(config.app.windows[0].title).toBe('himotoku-beta')
        expect(JSON.parse(read('src-tauri/tauri.android.conf.json')).app.windows[0].title).toBe('himotoku-beta')
      }
      expect(config.identifier).toBe('com.chakkun1121.himotoku' + (channel==='beta' ? 'beta' : ''))
      expect(JSON.parse(read('src-tauri/tauri.android.conf.json')).app.windows[0].userAgent)
        .toEndWith('himotoku/' + version)
      for (const file of ['Cargo.toml', 'Cargo.lock'])
        expect(read('src-tauri/' + file)).toContain('name = "himotoku"\nversion = "' + version + '"')
    }
  } finally { rmSync(dir, { recursive:true, force:true }) }
})

test('開発版は次の正式版に紐づき、配布用コミットで修正の規模を変えない', () => {
  expect(devVersion(nextVersion('0.3.0',['feat: 連結']),79)).toBe('0.4.0~dev.79')
  expect(devVersion(nextVersion('0.3.0',['fix: 補正','chore: publish apt-dev']),80)).toBe('0.3.1~dev.80')
  expect(() => devVersion('0.3.1',0)).toThrow()
  expect(() => devVersion('0.3.1-beta.1',1)).toThrow()
})

test('dev の連続 push と共用 APT 公開で待機中の版を置き換えない', () => {
  const workflow = (name: string) => Bun.YAML.parse(readFileSync('.github/workflows/'+name+'.yml','utf8')) as {on:{push:unknown},concurrency:unknown,jobs:Record<string,{concurrency?:unknown}>}
  const beta = workflow('beta')
  expect(beta.on.push).toEqual({branches:['dev']})
  expect(beta.concurrency).toEqual({group:'himotoku-beta',queue:'max'})
  for (const config of [beta,workflow('release')]) {
    expect(Object.values(config.jobs).map(job => job.concurrency))
      .toContainEqual({group:'himotoku-apt-publish',queue:'max'})
  }
})

test('Android の Gradle キャッシュを Rust のロックファイルから独立して保存・復元する', () => {
  const yaml = (path:string) => Bun.YAML.parse(readFileSync('.github/'+path+'.yml','utf8'))
  type Step = { uses?:string, with?:Record<string,string> }
  const action = yaml('actions/android-cache/action') as {runs:{steps:Step[]}}
  const gradle = action.runs.steps.find(step=>step.with?.key.startsWith('gradle-android-'))
  expect(gradle?.uses).toBe('actions/cache@v6')
  expect(gradle?.with?.path).toContain('~/.gradle/caches/modules-2')
  expect(gradle?.with?.key).not.toContain('Cargo.lock')
  expect(gradle?.with?.['restore-keys']).toBe('gradle-android-v1-')
  for (const name of ['beta','release','check-android']) {
    const workflow = yaml('workflows/'+name) as {jobs:Record<string,{steps?:Step[]}>}
    expect(Object.values(workflow.jobs).flatMap(job=>job.steps??[]).map(step=>step.uses))
      .toContain('./.github/actions/android-cache')
  }
})

test('ベータ版は SHA-1 と SHA-256 のいずれでもコミットの先頭7桁を表示する', () => {
  for (const length of [40, 64]) {
    expect(betaLabel('0.5.0-beta.1', '926ab84'.padEnd(length, 'a')))
      .toBe('ベータ版 v0.5.0~beta.1 · 926ab84')
  }
  expect(betaLabel('0.5.0-beta.1')).toBe('ベータ版 v0.5.0~beta.1')
})

test('正式版タグが先に付いても同じコミットのベータ版は同じ版番号を使う',()=>{
  const cwd=mkdtempSync(join(tmpdir(),'himotoku-beta-sync-'))
  try {
    const git=(...args:string[])=>execFileSync('git',args,{cwd})
    git('init','-q')
    writeFileSync(join(cwd,'package.json'),'{"version":"0.2.0"}')
    git('add','package.json')
    git('-c','user.name=test','-c','user.email=test@example.invalid','commit','-qm','feat: TIFF')
    git('tag','v0.5.0')
    const tag=()=>execFileSync('node',[resolve('scripts/beta.mjs')],{cwd,encoding:'utf8'}).trim()
    expect(tag()).toBe('v0.5.0-beta.1')
    git('tag','v0.5.0-beta.1')
    expect(tag()).toBe('v0.5.0-beta.1')
  } finally {rmSync(cwd,{recursive:true,force:true})}
})

test('通常版とベータ版で署名専用ステップを配布ファイルのアップロード前に実行する',()=>{
  for(const name of ['release','beta']){
    const workflow = Bun.YAML.parse(readFileSync('.github/workflows/'+name+'.yml','utf8')) as {
      jobs:Record<string,{steps:{run?:string,uses?:string,if?:string,env?:Record<string,string>}[]}>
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
  type Step = { uses?:string, if?:string, run?:string, with?:Record<string,string>, env?:Record<string,string> }
  const yaml = (path:string) => Bun.YAML.parse(readFileSync('.github/'+path+'.yml','utf8'))
  const action = yaml('actions/macos-cache/action') as {runs:{steps:Step[]}}
  const cache = action.runs.steps.find(step=>step.uses==='actions/cache@v6')?.with
  for(const dir of ['release','aarch64-apple-darwin/release','x86_64-apple-darwin/release']) {
    expect(cache?.path.split('\n')).toContain('src-tauri/target/'+dir)
  }
  expect(cache?.path).not.toContain('universal-apple-darwin')
  expect(cache?.key).toContain('Cargo.lock')
  expect(cache?.key).toContain('steps.toolchain.outputs.rust')
  for(const name of ['beta','release','check-macos']) {
    const workflow = yaml('workflows/'+name) as {jobs:Record<string,{steps:Step[]}>, on:{push?:unknown}}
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

test('WinGet 公式カタログへの提出は正式版のみ自動、ベータ版は手動に限定し、鍵とトークンを別ステップに分ける', () => {
  const read = (name:string) => readFileSync('.github/workflows/'+name+'.yml','utf8')
  const release = Bun.YAML.parse(read('release')) as {jobs:Record<string,{needs:string[],uses:string}>}
  const submit = release.jobs['submit-winget']
  expect(submit.needs).toContain('release')
  expect(submit.uses).toBe('./.github/workflows/winget-submit.yml')
  const beta = Bun.YAML.parse(read('beta')) as typeof release
  expect(beta.jobs['submit-winget']).toBeUndefined()
  expect(read('beta')).not.toMatch(/winget-submit[.](yml|sh)|WINGET_DEPLOY_KEY|WINGET_PR_TOKEN/)
  expect(beta.jobs.winget).toBeDefined()
  const manual = Bun.YAML.parse(read('winget-test'))
  expect(Object.keys(manual.on)).toEqual(['workflow_dispatch'])
  expect(manual.on.workflow_dispatch.inputs.submit_beta.default).toBe('')
  expect(manual.jobs['submit-beta'].uses).toBe(submit.uses)
  expect(manual.jobs['submit-beta'].if).toContain("github.ref == 'refs/heads/dev' && contains(inputs.submit_beta, '-beta.')")
  const config = Bun.YAML.parse(read('winget-submit')) as { jobs:{submit:{if:string, steps:{env?:Record<string,string>,run?:string}[]}} }
  const job = config.jobs.submit
  expect(job.if).toContain("github.ref == 'refs/heads/main'")
  expect(job.if).toContain("github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/dev' && contains(inputs.version, '-beta.')")
  for (const [secret, stage] of [['WINGET_DEPLOY_KEY','push'], ['WINGET_PR_TOKEN','submit']]) {
    expect(job.steps.filter(step=>JSON.stringify(step.env??{}).includes(secret)).map(step=>step.run))
      .toEqual(['scripts/winget-submit.sh '+stage])
  }
})

test('WinGet は Windows 両 CPU のみを待ち、ベータ版は OS ごとに配布する',()=>{
  const jobs=(name:string)=>Bun.YAML.parse(readFileSync('.github/workflows/'+name+'.yml','utf8')).jobs
  const beta=jobs('beta'),stable=jobs('release')
  for(const [workflow,start] of [[stable,'tag'],[beta,'version']] as const){
    expect(workflow.windows.uses).toBe('./.github/workflows/windows.yml')
    expect(workflow.winget.needs.sort()).toEqual([start,'windows'])
  }
  expect(jobs('windows').setup.strategy.matrix.include.map((m:{arch:string})=>m.arch).sort()).toEqual(['arm64','x64'])
  for(const os of ['android','macos','linux','ios','windows']){
    const job=beta['publish-'+os]
    expect(job.needs).toEqual(['version','check',os==='windows'?'winget':os])
    expect(job.with.platform).toBe(os)
    expect(job.uses).toBe('./.github/workflows/beta-assets.yml')
  }
  expect(beta.apt.needs).toEqual(['version','publish-linux'])
  expect(stable.release.needs.sort()).toEqual(['build','ios','signing','tag','web','winget'])
})
