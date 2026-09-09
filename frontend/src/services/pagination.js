// Follow Django pagination through the configured API, never through an upstream hostname.
export function paginationPath(value, collection) {
  const url = new URL(value, 'http://pagination.local')
  const pathname = url.pathname.replace(/^\/api(?=\/)/, '')
  if (pathname !== collection) throw new Error('Invalid pagination URL')
  return `${pathname}${url.search}`
}
