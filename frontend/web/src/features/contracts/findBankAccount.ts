export function findBankAccount<T extends { id: string }>(
  lists: readonly (readonly T[])[],
  id: string,
): T | undefined {
  if (!id.trim()) return undefined;

  for (const accounts of lists) {
    const account = accounts.find((item) => item.id === id);
    if (account) return account;
  }
  return undefined;
}
