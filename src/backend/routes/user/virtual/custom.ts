import { db } from '@db';
import { FastifyInstance } from 'fastify';
import createError from 'http-errors';

// Creates a user-defined contest from arbitrary problems and starts it right away.
// Custom contests are stored as regular contests with source 'custom' and an owner,
// so the existing virtual contest flow (timer, end, submit, history) applies unchanged.
export async function custom(app: FastifyInstance) {
  const schema = {
    body: {
      type: 'object',
      required: ['token', 'name', 'duration', 'problemIds'],
      properties: {
        token: { type: 'string' },
        name: { type: 'string', minLength: 1, maxLength: 80 },
        duration: { type: 'integer', minimum: 1, maximum: 7 * 24 * 60 },
        problemIds: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: { type: 'integer' }
        }
      }
    }
  };
  app.post<{ Body: { token: string, name: string, duration: number, problemIds: number[] } }>('/custom', { schema }, async (req) => {
    const { token, duration, problemIds } = req.body;
    const name = req.body.name.trim();
    const session = await db.session.findUnique({ where: { id: token } });
    if (!session) {
      throw createError.Unauthorized('Invalid token');
    }
    const userId = session.userId;
    if (!name) {
      throw createError.BadRequest('Contest name must not be empty');
    }
    if (new Set(problemIds).size != problemIds.length) {
      throw createError.BadRequest('The same problem was added more than once');
    }
    if (await db.activeVirtualContest.findUnique({ where: { userId } })) {
      throw createError.BadRequest('You already have an active virtual contest');
    }
    if (await db.contest.findUnique({ where: { name_stage: { name, stage: '' } } })) {
      throw createError.BadRequest('A contest with this name already exists, please pick another name');
    }
    const problems = await db.problem.findMany({ where: { id: { in: problemIds } }, select: { id: true } });
    if (problems.length != problemIds.length) {
      throw createError.BadRequest('One of the selected problems does not exist');
    }
    const now = new Date();
    const contest = await db.contest.create({
      data: {
        name,
        stage: '',
        source: 'custom',
        year: now.getFullYear(),
        date: now,
        duration,
        ownerId: userId,
        problems: {
          create: problemIds.map((problemId, problemIndex) => ({ problemId, problemIndex }))
        }
      }
    });
    await db.activeVirtualContest.create({
      data: { userId, contestId: contest.id, startedAt: now, autosynced: false }
    });
    return { success: true, contestId: contest.id };
  });
}
