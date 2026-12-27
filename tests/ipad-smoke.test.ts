import { expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const simulator = `#!/bin/bash
cd "$RUNNER_TEMP"
case "$2" in
  get_app_container) pwd ;;
  launch)
    if [[ ! -f first ]]; then
      echo "$6" > first
      if [[ "$MODE" == immediate ]]; then printf ok > "tmp/$6"; fi
    elif [[ "$MODE" == retry ]]; then
      printf ok > "tmp/$6"
    else
      printf ok > "tmp/$(cat first)"
    fi ;;
  io) touch "$5" ;;
  spawn) echo diagnostics ;;
  terminate) touch terminated ;;
esac
`

for (const mode of ['immediate', 'retry', 'stale']) {
  test(`iPad smoke result: ${mode}`, () => {
    const root = mkdtempSync(join(tmpdir(), 'ipad-'))
    try {
      mkdirSync(join(root, 'tmp'))
      writeFileSync(join(root, 'xcrun'), simulator, { mode: 0o755 })
      writeFileSync(join(root, 'sleep'), '#!/bin/bash\nexit 0\n', { mode: 0o755 })
      const result = spawnSync('bash', ['scripts/ipad-smoke.sh', 'device', 'id'], {
        env: { ...process.env, RUNNER_TEMP: root, MODE: mode, PATH: root + ':' + process.env.PATH },
        encoding: 'utf8'
      })
      expect(result.status).toBe(mode === 'stale' ? 1 : 0)
      expect(existsSync(join(root, 'terminated'))).toBe(mode !== 'immediate')
      expect(existsSync(join(root, 'ipad-diagnostics/attempt-1.png'))).toBe(mode !== 'immediate')
      expect(existsSync(join(root, 'ipad-diagnostics/attempt-2.log'))).toBe(mode === 'stale')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
}
