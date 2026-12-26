import { expect, test } from 'bun:test'
import { workflowSource, readWorkflow } from './workflow-file'

test('dev の連続 push と共用 APT 公開で待機中の版を置き換えない', () => {
  const workflow = (name:string) => readWorkflow(name) as {on:{push:unknown},concurrency:unknown,jobs:Record<string,{concurrency?:unknown}>}
  const beta = workflow('beta')
  expect(beta.on.push).toEqual({branches:['dev']})
  expect(beta.concurrency).toEqual({group:'himotoku-beta',queue:'max'})
  for (const config of [beta,workflow('release')]) {
    expect(Object.values(config.jobs).map(job => job.concurrency))
      .toContainEqual({group:'himotoku-apt-publish',queue:'max'})
  }
})

test('WinGet 公式カタログへの提出は正式版のみ自動、ベータ版は手動に限定し、鍵とトークンを別ステップに分ける', () => {
  const release = readWorkflow('release') as {jobs:Record<string,{needs:string[],uses:string}>}
  const submit = release.jobs['submit-winget']
  expect(submit.needs).toContain('release')
  expect(submit.uses).toBe('./.github/workflows/winget-submit.yml')
  const beta = readWorkflow('beta') as typeof release
  expect(beta.jobs['submit-winget']).toBeUndefined()
  expect(workflowSource('beta')).not.toMatch(/winget-submit[.](yml|sh)|WINGET_DEPLOY_KEY|WINGET_PR_TOKEN/)
  expect(beta.jobs.winget).toBeDefined()
  const manual = readWorkflow('winget-test')
  expect(Object.keys(manual.on)).toEqual(['workflow_dispatch'])
  expect(manual.on.workflow_dispatch.inputs.submit_beta.default).toBe('')
  expect(manual.jobs['submit-beta'].uses).toBe(submit.uses)
  expect(manual.jobs['submit-beta'].if).toContain("github.ref == 'refs/heads/dev' && contains(inputs.submit_beta, '-beta.')")
  const config = readWorkflow('winget-submit') as { jobs:{submit:{if:string, steps:{env?:Record<string,string>,run?:string}[]}} }
  const job = config.jobs.submit
  expect(job.if).toContain("github.ref == 'refs/heads/main'")
  expect(job.if).toContain("github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/dev' && contains(inputs.version, '-beta.')")
  for (const [secret, stage] of [['WINGET_DEPLOY_KEY','push'], ['WINGET_PR_TOKEN','submit']]) {
    expect(job.steps.filter(step=>JSON.stringify(step.env??{}).includes(secret)).map(step=>step.run))
      .toEqual(['scripts/winget-submit.sh '+stage])
  }
})

test('WinGet は Windows 両 CPU のみを待ち、ベータ版は OS ごとに配布する',()=>{
  const jobs=(name:string)=>readWorkflow(name).jobs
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
