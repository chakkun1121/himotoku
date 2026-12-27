import {expect, test} from 'bun:test'
import {readFileSync} from 'node:fs'

const source=readFileSync('windows-setup/setup.rc','utf8')
for(const [id,action] of [[100,'導入'],[102,'削除']] as const){
  test('Windows の'+action+'画面は題字から説明、操作の順に右から左へ進む',()=>{
    const body=source.split(id+' DIALOGEX')[1].split('BEGIN')[1].split('END')[0]
    const rows=body.trim().split('\n')
    function left(row:string){
      const coords=row.match(/,\s*(\d+),\d+,\d+,\d+(?:,|$)/)
      if(!coords)throw Error(row)
      return Number(coords[1])
    }
    const title=left(rows.find(row=>row.includes('SS_BITMAP'))!)
    const labels=rows.filter(row=>row.includes('CTEXT')).map(left)
    const buttons=rows.filter(row=>row.includes('PUSHBUTTON')).map(left)
    expect(labels).toHaveLength(3)
    expect(buttons).toHaveLength(2)
    expect(title).toBeGreaterThan(labels[0])
    expect(labels[0]).toBeGreaterThan(labels[1])
    expect(labels[1]).toBeGreaterThan(labels[2])
    expect(labels[2]).toBeGreaterThan(Math.max(...buttons))
    if(id===100){
      const checks=rows.filter(row=>row.includes('BS_AUTOCHECKBOX')).map(left)
      expect(checks[0]).toBeGreaterThan(checks[1])
    }else{
      expect(rows.find(row=>row.includes('DEFPUSHBUTTON'))).toContain('IDCANCEL')
    }
  })
}
