function hasName(user: { name?: string } | null) {
  return 'name' in user! && typeof user!.name === 'string'
}

function hasStatus(value: unknown) {
  return 'status' in (value as Record<string, unknown>) && typeof (value as Record<string, unknown>).status === 'number'
}
