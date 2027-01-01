// A typed class extending a standard error: the message, the cause and the name reach the base's
// own slots, through a direct read and through a parameter declared as the base.
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
    this.name = 'HttpError';
  }
}
class NotFound extends HttpError {
  path: string;
  constructor(path: string) {
    super(404, `no ${path}`);
    this.path = path;
  }
}
class Plain extends RangeError {}
class Labelled extends Error {
  code: number = 2;
}

function show(e: Error): string {
  return `${e.name}|${e.message}|${String(e)}|${String(e.cause)}`;
}

console.log(show(new HttpError(500, 'broken')));
console.log(show(new HttpError(500, 'broken', { cause: 'disk' })));
console.log(show(new NotFound('/a')));
console.log(show(new Plain('far')), show(new Plain()));
console.log(show(new Labelled('l', { cause: 9 })));

const missing = new NotFound('/b');
console.log(missing.status, missing.path, missing.name, missing.message);
console.log(missing instanceof HttpError, missing instanceof Error, new Labelled('l').code);

try {
  throw new NotFound('/c');
} catch (error) {
  if (error instanceof HttpError) {
    console.log(error.status, error.message);
  }
}
