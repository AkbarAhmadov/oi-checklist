import { FastifyInstance } from 'fastify';
import { start } from './start';
import { end } from './end';
import { confirm } from './confirm';
import { submit } from './submit';
import { context } from './context';
import { custom } from './custom';
import { score } from './score';

export async function virtual(app: FastifyInstance) {
  app.register(start);
  app.register(end);
  app.register(confirm);
  app.register(submit);
  app.register(context);
  app.register(custom);
  app.register(score);
}