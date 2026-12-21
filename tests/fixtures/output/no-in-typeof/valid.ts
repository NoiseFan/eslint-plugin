function isValid(response, fallback) {
  if (typeof response.status === 'number')
    return response.status

  if ('status' in response && typeof fallback.status === 'number')
    return fallback.status

  if ('status' in response || typeof response.status === 'number')
    return response.status
}
