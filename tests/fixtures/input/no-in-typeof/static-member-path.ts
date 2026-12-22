function hasUserName(data) {
  return 'name' in data.user && typeof data['user'].name === 'string'
}
