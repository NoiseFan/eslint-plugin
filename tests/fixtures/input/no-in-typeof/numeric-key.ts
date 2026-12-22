function hasFirstItem(rows: unknown[]) {
  return 0 in rows && typeof rows[0] === 'number'
}
