function hasStatus(response) {
  return response && 'status' in response && typeof response.status === 'number'
}
