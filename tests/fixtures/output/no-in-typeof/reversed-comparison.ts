function hasName(response) {
  return 'name' in response && 'string' === typeof response.name
}
