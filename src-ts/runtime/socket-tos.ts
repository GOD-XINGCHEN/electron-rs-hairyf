import net from 'node:net'

type TypeOfService = (this: net.Socket, tos: number) => net.Socket
type TypeOfServiceTarget = { setTypeOfService: TypeOfService }

const guarded = new WeakSet<TypeOfService>()

/**
 * Electron 44.7.0 内置 Node 24.21.0 / undici 7.29.1 在连接重置时从 connect 回调同步抛出
 * setTypeOfService EINVAL，逃逸 fetch Promise 变成主进程未捕获异常（#1837）。
 * 上游 undici 已改为忽略该 best-effort 调用失败；这里只吞 setsockopt 的 EINVAL，
 * 参数校验与其它 errno 继续抛出。
 */
export function guardSocketTypeOfService(target?: TypeOfServiceTarget): void {
  const socket = target ?? (net as { Socket?: { prototype?: TypeOfServiceTarget } }).Socket?.prototype
  if (!socket) return
  const original = socket.setTypeOfService
  if (typeof original !== 'function' || guarded.has(original)) return
  const wrapper: TypeOfService = function (this: net.Socket, tos: number) {
    try {
      return original.call(this, tos)
    } catch (error) {
      if ((error as NodeJS.ErrnoException | null)?.code !== 'EINVAL') throw error
      return this
    }
  }
  guarded.add(wrapper)
  socket.setTypeOfService = wrapper
}
