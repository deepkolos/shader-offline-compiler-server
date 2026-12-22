export class ServiceError extends Error {
  constructor(public code: string, message: string, public status = 500) {
    super(message);
    this.name = 'ServiceError';
  }
}

export function validateShaders(vertex: unknown, fragment: unknown): void {
  for (const [name, code] of [['vertexCode', vertex], ['fragmentCode', fragment]]) {
    if (typeof code !== 'string' || !code.trim()) {
      throw new ServiceError('INVALID_REQUEST', `${name} 必须是非空字符串`, 400);
    }
  }
}
