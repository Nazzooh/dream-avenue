const pendingTokens = new Map<string, string>();

export function getBookingRequestToken(
  fingerprint: string,
  suppliedToken?: string,
  createToken: () => string = () => crypto.randomUUID(),
): string {
  if (suppliedToken) return suppliedToken;
  const existingToken = pendingTokens.get(fingerprint);
  if (existingToken) return existingToken;

  const token = createToken();
  pendingTokens.set(fingerprint, token);
  if (pendingTokens.size > 50) pendingTokens.delete(pendingTokens.keys().next().value!);
  return token;
}

export function releaseBookingRequestToken(fingerprint: string): void {
  pendingTokens.delete(fingerprint);
}
