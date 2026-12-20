// Local server for the manual password-manager check in README.md. Run `pnpm run build` first.
// POST bodies are discarded unread: nothing is stored or logged.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'

const files = {
  '/': [new URL('./index.html', import.meta.url), 'text/html; charset=utf-8'],
  '/dist/index.mjs': [new URL('../../../dist/index.mjs', import.meta.url), 'text/javascript'],
}

const server = createServer(async (request, response) => {
  if (request.method === 'POST' && request.url === '/signup') {
    request.resume()
    response.writeHead(303, { location: '/done' }).end()
  } else if (request.url === '/done') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end('<!doctype html><title>Account created</title><h1>Account created</h1>')
  } else if (Object.hasOwn(files, request.url)) {
    const [file, type] = files[request.url]
    response.writeHead(200, { 'content-type': type }).end(await readFile(file))
  } else {
    response.writeHead(404).end()
  }
})

server.listen(Number(process.env.PORT ?? 4180), '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${server.address().port}/`)
})
