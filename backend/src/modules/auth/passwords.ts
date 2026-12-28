import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(argon2);

// OWASP's recommended minimum for Argon2id. Memory is in KiB.
const settings = { memory: 19_456, passes: 2, parallelism: 1 };
const KEY_BYTES = 32;

const derive = (password: string, salt: Buffer, { memory, passes, parallelism }: typeof settings) =>
  deriveKey('argon2id', {
    message: Buffer.from(password.normalize('NFKC')),
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: KEY_BYTES,
  });

/** Stores the settings with the hash, so they can be raised later without breaking old ones. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, settings);
  const { memory, passes, parallelism } = settings;
  return [
    '',
    'argon2id',
    'v=19',
    `m=${memory},t=${passes},p=${parallelism}`,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const match = stored.match(/^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w-]+)\$([\w-]+)$/);
  if (!match) return false;
  const [memory, passes, parallelism] = match.slice(1, 4).map(Number) as [number, number, number];
  const expected = Buffer.from(match[5]!, 'base64url');
  const actual = await derive(password, Buffer.from(match[4]!, 'base64url'), {
    memory,
    passes,
    parallelism,
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
