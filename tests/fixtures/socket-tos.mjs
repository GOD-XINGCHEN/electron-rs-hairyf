import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { app } = require('electron')
const net = require('node:net')
const originalSetTypeOfService = net.Socket.prototype.setTypeOfService
let mode = 'EINVAL'

net.Socket.prototype.setTypeOfService = function (tos) {
  if (mode === 'pass') return originalSetTypeOfService.call(this, tos)
  if (!this._handle) return this
  const error = new Error('setTypeOfService ' + mode)
  error.code = mode
  error.errno = -22
  error.syscall = 'setTypeOfService'
  throw error
}

const deadline = setTimeout(() => { console.error('native socket-tos timeout'); app.exit(1) }, 15000)

async function main() {
  await app.whenReady()
  const uncaught = []
  const onUncaught = (error) => uncaught.push(error)
  process.on('uncaughtException', onUncaught)
  const { Protocols } = require('../../assets/runtime/protocol.cjs')
  const protocols = new Protocols({ policies: { install() {} }, transport: { send() { assert.fail('stream crossed Rust') } } })
  const hosts = protocols.authenticatedHosts

  const reset = net.createServer((socket) => socket.resetAndDestroy())
  reset.listen(0, '127.0.0.1')
  await once(reset, 'listening')
  const origin = 'http://127.0.0.1:' + reset.address().port
  const settled = await Promise.allSettled(Array.from({ length: 64 }, () => hosts.authenticate(origin + '/?token=owned')))
  await new Promise(resolve => setImmediate(resolve))
  process.removeListener('uncaughtException', onUncaught)
  await new Promise(resolve => reset.close(resolve))

  assert.equal(uncaught.length, 0, 'reset must not surface an uncaught setTypeOfService exception: ' + uncaught.map(error => error.stack).join('\n'))
  assert.ok(settled.length === 64 && settled.every(result => result.status === 'rejected'), 'every reset request must reject as a normal fetch failure')
  assert.ok(settled.every(result => /fetch failed/.test(String(result.reason?.message))), 'requests must fail through fetch, not the socket patch')

  const socket = { _handle: {} }
  assert.equal(net.Socket.prototype.setTypeOfService.call(socket, 0), socket)
  mode = 'EPERM'
  assert.throws(() => net.Socket.prototype.setTypeOfService.call(socket, 0), error => error.code === 'EPERM' && error.message === 'setTypeOfService EPERM')
  mode = 'pass'

  const healthy = createServer((request, response) => {
    if (request.url === '/?token=owned') {
      response.writeHead(303, { 'set-cookie': 'auth=fresh; HttpOnly', location: '/' })
      response.end()
    } else response.end('ok')
  })
  healthy.listen(0, '127.0.0.1')
  await once(healthy, 'listening')
  const healthyOrigin = 'http://127.0.0.1:' + healthy.address().port
  const host = await hosts.authenticate(healthyOrigin + '/?token=owned')
  assert.equal(host.backendOrigin, healthyOrigin)
  assert.equal(host.documentUrl, healthyOrigin + '/')
  assert.equal(hosts.cookieHeader(host.id), 'auth=fresh')
  healthy.closeAllConnections()
  await new Promise(resolve => healthy.close(resolve))

  assert.throws(() => new net.Socket().setTypeOfService(999), error => error.code === 'ERR_OUT_OF_RANGE')
  console.error('native socket-tos: PASS')
  clearTimeout(deadline)
  app.quit()
}

void main().catch(error => { console.error(error); app.exit(1) })
