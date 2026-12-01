export function requireFecApiKey(): string {
  const key = process.env.FEC_API_KEY;
  if (!key) {
    throw new Error('FEC_API_KEY is not set. Add it to your .env file.');
  }
  return key;
}
