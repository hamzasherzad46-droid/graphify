import { hash, verify } from '@node-rs/argon2';

// Argon2id (the library default) with the OWASP-recommended minimum: 19 MiB, 2 passes, 1 lane.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;
/**
 * Verifies against a throwaway hash so a login for an unknown email takes as long as one for a
 * real account, which stops attackers telling the two apart by timing.
 */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hash('undo-timing-equaliser-not-a-real-password', OPTIONS);
  await verifyPassword(await dummyHash, password);
}
