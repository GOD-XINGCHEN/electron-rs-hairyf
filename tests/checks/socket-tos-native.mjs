import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const binary = process.env.ELECTRON_RS_BINARY ?? require('electron')
const fixture = fileURLToPath(new URL('../fixtures/socket-tos.mjs', import.meta.url))

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const result = await new Promise((resolve, reject) => {
  const child = spawn(binary, [fixture], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  let stdout = '', stderr = ''
  const timer = setTimeout(() => { child.kill(); reject(Error('native socket-tos exceeded 25s')) }, 25000)
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  child.once('error', error => { clearTimeout(timer); reject(error) })
  child.once('exit', code => { clearTimeout(timer); resolve({ code, stdout, stderr }) })
})

assert.equal(result.code, 0, result.stderr || result.stdout)
assert.match(result.stderr, /native socket-tos: PASS/)
assert.doesNotMatch(result.stderr, /Uncaught Exception|UnhandledPromiseRejection|setTypeOfService EINVAL/)
console.log('native socket-tos: PASS')
