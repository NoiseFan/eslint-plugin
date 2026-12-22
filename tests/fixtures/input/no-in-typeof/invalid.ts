function getStatus(response) {
  if ('status' in response && typeof response.status === 'number')
    return response.status

  if ('name' in response && typeof response.name === 'string')
    return response.name
}
