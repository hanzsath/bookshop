import { app } from './app.js';
import { env } from './config/env.js';

app.listen(env.PORT, env.BIND_HOST, () => {
  console.log(`🚀 API listening on http://${env.BIND_HOST}:${env.PORT}`);
});
