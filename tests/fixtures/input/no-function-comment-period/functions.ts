/**
 * 为已模拟的 fetch 按顺序设置后续 Worker 状态回调的结果。
 * @param responses HTTP 状态码或需要抛出的请求异常，依次对应下一次及后续请求。
 */
export function mockWorkerStatusResponses(...responses) {
  return responses
}

/** Start the worker. */
export const start = () => true

class WorkerClient {
  /**
   * 先检查状态。再返回结果。
   * @returns The current status.
   */
  status() {
    return 200
  }
}

const handlers = {
  /** Stop the worker. */
  stop() {},
}
