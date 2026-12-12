// Servidor local (desenvolvimento ou qualquer VPS). Na Vercel, api/index.js usa o mesmo handler.
import http from 'node:http';
import { handler } from './src/app.js';

const port = Number(process.env.PORT || 3000);
http.createServer(handler).listen(port, () => console.log(`Console em http://localhost:${port}`));
