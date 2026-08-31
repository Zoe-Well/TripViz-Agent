/**
 * 串行限流器。
 *
 * 为什么不能只记一个 lastRequestTime：调用方一旦用 Promise.all 并发，
 * 所有请求会读到同一个时间戳、算出同样的等待、然后同时发出去 —— 限流形同虚设，
 * 还可能因违反使用政策被封 IP。这里用 Promise 链把调用排成真正的队列，
 * 无论上层怎么并发，落到网络上都是串行且带最小间隔的。
 */
export function createLimiter(minIntervalMs: number) {
  let queue: Promise<unknown> = Promise.resolve();
  let lastRequestAt = 0;

  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(async () => {
      const wait = minIntervalMs - (Date.now() - lastRequestAt);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastRequestAt = Date.now();
      return task();
    });
    // 队列自身不能因为某次失败而断链，所以这里吞掉异常，只把它留给调用方
    queue = run.catch(() => {});
    return run;
  };
}
