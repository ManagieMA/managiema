import { createApp } from './app'

const app = createApp()

export default {
  fetch(request: Request, env: import('./auth').Env, ctx: ExecutionContext): Promise<Response> {
    void ctx
    return Promise.resolve(app.fetch(request, env))
  },
}
