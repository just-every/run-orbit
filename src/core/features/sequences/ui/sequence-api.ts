export async function sequenceRequest<T>(path = '', method = 'GET', data?: unknown): Promise<T> {
  const response = await fetch('/api/v1/sequences' + path, {
    method,
    ...(data === undefined ? {} : {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    }),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(failure?.error ?? 'Orbit could not open or save this sequence.');
  }
  return response.json() as Promise<T>;
}
