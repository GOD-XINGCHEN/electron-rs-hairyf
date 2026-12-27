import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { Socket } from 'node:net'
import vm from 'node:vm'
import { runtimeModules } from '../fixtures/runtime-modules.mjs'

const require = createRequire(import.meta.url)
const context = vm.createContext({ console })
const load = runtimeModules(context, name => require(name))
const { guardSocketTypeOfService } = load('./runtime/socket-tos.cjs')

const calls = []
const target = {
  setTypeOfService(tos) {
    calls.push({ receiver: this, tos })
    if (tos === 0) return this
    const error = new Error('setTypeOfService ' + (tos === 1 ? 'EINVAL' : tos === 2 ? 'EPERM' : 'ERR_INVALID_ARG_TYPE'))
    error.code = tos === 1 ? 'EINVAL' : tos === 2 ? 'EPERM' : 'ERR_INVALID_ARG_TYPE'
    throw error
  },
}
const original = target.setTypeOfService
guardSocketTypeOfService(target)
assert.notEqual(target.setTypeOfService, original)
const wrapped = target.setTypeOfService
guardSocketTypeOfService(target)
assert.equal(target.setTypeOfService, wrapped)

const receiver = {}
assert.equal(target.setTypeOfService.call(receiver, 0), receiver)
assert.equal(calls.at(-1).receiver, receiver)
assert.equal(calls.at(-1).tos, 0)
assert.equal(target.setTypeOfService.call(receiver, 1), receiver)
assert.equal(calls.at(-1).tos, 1)
assert.throws(() => target.setTypeOfService.call(receiver, 2), error => error.code === 'EPERM' && error.message === 'setTypeOfService EPERM')
assert.throws(() => target.setTypeOfService.call(receiver, 3), error => error.code === 'ERR_INVALID_ARG_TYPE')
assert.equal(target.setTypeOfService.call(receiver, 0), receiver)

const prototype = Socket.prototype
const native = prototype.setTypeOfService
guardSocketTypeOfService()
assert.notEqual(prototype.setTypeOfService, native)
const guarded = prototype.setTypeOfService
guardSocketTypeOfService()
assert.equal(prototype.setTypeOfService, guarded)
const socket = new Socket()
assert.equal(socket.setTypeOfService(0), socket)
socket.destroy()
console.log('socket-tos: PASS')
