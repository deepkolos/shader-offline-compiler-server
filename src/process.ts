import { config } from './config.ts';
import { ServiceError } from './errors.ts';

async function readOutput(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value: chunk } = await reader.read();
    if (done) break;
    length += chunk.length;
    if (length > config.maxOutputBytes) {
      throw new ServiceError('OUTPUT_TOO_LARGE', '编译器输出超过限制', 502);
    }
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(bytes);
}

export async function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string; timeoutMs?: number; env?: Record<string, string> } = {},
) {
  let child: Deno.ChildProcess;
  try {
    child = new Deno.Command(command, {
      args,
      cwd: options.cwd,
      env: options.env,
      stdin: 'null',
      stdout: 'piped',
      stderr: 'piped',
    }).spawn();
  } catch {
    throw new ServiceError(
      'COMPILER_UNAVAILABLE',
      '编译器无法启动，请检查可执行文件、平台和运行依赖',
      503,
    );
  }
  const kill = () => {
    try {
      child.kill('SIGKILL');
    } catch { /* Process already exited. */ }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outReader = child.stdout.getReader();
  const errReader = child.stderr.getReader();
  const stdout = readOutput(outReader);
  const stderr = readOutput(errReader);
  const output = Promise.all([child.status, stdout, stderr]);
  try {
    const [status, out, err] = await Promise.race([
      output,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          kill();
          reject(new ServiceError('COMPILE_TIMEOUT', '编译器执行超时', 504));
        }, options.timeoutMs ?? config.timeoutMs);
      }),
    ]);
    return { code: status.code, stdout: out, stderr: err };
  } catch (error) {
    kill();
    // Wine descendants may inherit the pipe descriptors. Close them on failure.
    await Promise.allSettled([outReader.cancel(), errReader.cancel(), output]);
    throw error;
  } finally {
    clearTimeout(timer);
    await child.status;
    outReader.releaseLock();
    errReader.releaseLock();
  }
}
